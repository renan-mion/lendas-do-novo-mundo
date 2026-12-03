import Phaser from 'phaser';
import { CHAVES_CENAS } from '../../core/SceneManager.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { TILES_OCEANO } from '../../world/tiles/OceanTileCatalog.js';
import { ChunkManager } from '../../world/regions/ChunkManager.js';
import { MaritimeTextureFactory } from '../../rendering/assets/MaritimeTextureFactory.js';
import { CameraController } from '../../rendering/camera/CameraController.js';
import { RouteAndPoseSystem } from '../../systems/navigation/RouteAndPoseSystem.js';
import { MaritimeEventManager } from '../../systems/navigation/MaritimeEventManager.js';
import { ShipController } from '../../entities/ship/ShipController.js';
import { ESTADOS_DESCOBERTA_ILHA } from '../../systems/navigation/IslandDiscoveryManager.js';

/**
 * Cena Phaser dedicada à Navegação Marítima no Grande Oceano (210x130+ tiles):
 * - Streaming por chunks 16x16 ao redor da embarcação (sem carregar 27.300 sprites de uma vez)
 * - Oculta completamente ilhas desconhecidas, mostra silhueta "?" para detectadas
 *   e revela nome + ilha real somente após descoberta/visita
 * - Limites de zoom apropriados para preservar sensação de escala e horizonte aberto.
 */
export class NavigationScene extends Phaser.Scene {
  constructor() {
    super({ key: CHAVES_CENAS.NAVIGATION });
  }

  init(dados) {
    this.posicaoForcada = dados?.posicaoNavio || null;
  }

  create() {
    const bus = this.registry.get('eventBus');
    const dataLoader = this.registry.get('dataLoader');
    const playerService = this.registry.get('playerService');
    const shipService = this.registry.get('shipService');
    const mapaOceano = this.registry.get('mapaOceano');
    const discoveryManager = this.registry.get('islandDiscoveryManager');
    const instrumentSystem = this.registry.get('navigationInstrumentSystem');
    const uniqueEventTracker = this.registry.get('uniqueEventTracker');

    this.mapaOceano = mapaOceano;
    this.discoveryManager = discoveryManager;
    this.instrumentSystem = instrumentSystem;
    this.uniqueEventTracker = uniqueEventTracker;
    this.chunkManager = new ChunkManager(16);
    this.spritesPorChunk = new Map();
    this.tileSpritePorCoord = new Map();
    this.rotuloIlhaPorCoord = new Map();

    const shipManager = this.registry.get('shipManager');
    if (shipManager) {
      shipManager.stateManager.aplicarNoShipService(shipService);
    }

    const estadoJogador = playerService.obterEstado();
    if (this.posicaoForcada) {
      shipService.atualizarPosicao(this.posicaoForcada.x, this.posicaoForcada.y);
    } else {
      const mundo = dataLoader?.cache?.mundo;
      const posAtual = shipService.obterEstado()?.posicao;
      const pareceLegada = !posAtual || (posAtual.x === 37 && posAtual.y === 4);
      if (pareceLegada && mundo) {
        const ilhaAtual = (mundo.ilhas || []).find((i) => i.id === estadoJogador.ilhaAtualId);
        const marInicial = mundo.mares?.[estadoJogador.marOrigem || 'east_blue'];
        const coordCerta =
          ilhaAtual && typeof ilhaAtual.x === 'number' && typeof ilhaAtual.y === 'number'
            ? { x: ilhaAtual.x, y: ilhaAtual.y }
            : marInicial?.porto_saida || { x: 185, y: 22 };
        shipService.atualizarPosicao(coordCerta.x, coordCerta.y);
      }
    }
    shipService.sincronizarComJogador(estadoJogador);
    if (shipManager?.stateManager) {
      const posFinal = shipService.obterEstado().posicao;
      shipManager.stateManager.navioJogador.posicao = { ...posFinal };
    }

    this.textureFactory = new MaritimeTextureFactory(this);
    this.chaveTileset = this.textureFactory.gerarTilesetOceano();

    this.routeSystem = new RouteAndPoseSystem(
      dataLoader?.cache?.mundo || { ilhas: [] },
      this.instrumentSystem
    );
    this.eventManager = new MaritimeEventManager(playerService, shipService, this.routeSystem, bus, {
      shipManager,
      patrolManager: this.registry.get('navalPatrolManager'),
      detectionManager: this.registry.get('shipDetectionManager'),
      encounterManager: this.registry.get('navalEncounterManager'),
      navalCombatManager: this.registry.get('navalCombatManager'),
      bountyManager: this.registry.get('bountyManager'),
      discoveryManager: this.discoveryManager,
      instrumentSystem: this.instrumentSystem,
      uniqueEventTracker: this.uniqueEventTracker
    });

    const posIni = shipService.obterEstado().posicao;
    this.discoveryManager?.atualizarPercepcao(this.mapaOceano, posIni.x, posIni.y);
    this.sincronizarChunksOceano(posIni.x, posIni.y);

    this.shipController = new ShipController(this, {
      mapaOceano: this.mapaOceano,
      shipService,
      playerService,
      routeSystem: this.routeSystem,
      eventManager: this.eventManager,
      discoveryManager: this.discoveryManager,
      instrumentSystem: this.instrumentSystem,
      textureFactory: this.textureFactory,
      bus
    });

    const perfilResp = this.registry.get('responsiveLayout')?.obterPerfilAtual?.();
    this.cameraController = new CameraController(this.cameras.main, this.mapaOceano, {
      zoom: perfilResp?.zoomNavegacao || 1.5,
      suavizacao: 0.18
    });
    this.cameraController.configurar(this.shipController.sprite);

    this.onScaleResize = () => {
      const p = this.registry.get('responsiveLayout')?.obterPerfilAtual?.();
      this.cameraController?.adaptarAoViewport?.(p, { modo: 'navegacao' });
    };
    this.scale?.on?.('resize', this.onScaleResize);

    this.registrarOuvintes(bus);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.limparCena());
  }

  resolverFrameVisivelTile(x, y, tipoOriginal) {
    if (tipoOriginal !== TILES_OCEANO.ILHA_OCEANO) {
      // Se um evento único de naufrágio/redemoinho já foi concluído, mostra mar aberto
      if (
        this.uniqueEventTracker &&
        (tipoOriginal === TILES_OCEANO.NAUFRAGIO ||
          tipoOriginal === TILES_OCEANO.REDEMOINHO ||
          tipoOriginal === TILES_OCEANO.NAVIO_MERCANTE ||
          tipoOriginal === TILES_OCEANO.CRIATURA_MARITIMA ||
          tipoOriginal === TILES_OCEANO.NAVIO_INIMIGO)
      ) {
        const localId = `oceano_${x}_${y}`;
        if (
          this.uniqueEventTracker.estaConcluido(localId, 'recuperar_suprimentos') &&
          this.uniqueEventTracker.estaConcluido(localId, 'investigar_destrocos')
        ) {
          return TILES_OCEANO.MAR_ABERTO;
        }
      }
      return tipoOriginal;
    }

    const ilha = this.mapaOceano.ilhasPorCoord?.[`${x},${y}`];
    if (!ilha || !this.discoveryManager) return TILES_OCEANO.MAR_ABERTO;

    const estado = this.discoveryManager.obterEstado(ilha.id);
    if (estado === ESTADOS_DESCOBERTA_ILHA.DESCONHECIDA) {
      return TILES_OCEANO.MAR_ABERTO;
    }
    if (estado === ESTADOS_DESCOBERTA_ILHA.DETECTADA) {
      return TILES_OCEANO.ILHA_SILHUETA;
    }
    return TILES_OCEANO.ILHA_OCEANO;
  }

  sincronizarChunksOceano(focoX, focoY, raioChunks = 2) {
    const delta = this.chunkManager.atualizarJanelaAtiva(
      focoX,
      focoY,
      this.mapaOceano.largura,
      this.mapaOceano.altura,
      raioChunks
    );

    for (const chaveDescarregar of delta.descarregadosAgora) {
      this.descarregarChunk(chaveDescarregar);
    }

    for (const limites of delta.carregadosAgora) {
      this.carregarChunk(limites);
    }
  }

  carregarChunk(limites) {
    const chave = this.chunkManager.chaveChunk(limites.cx, limites.cy);
    if (this.spritesPorChunk.has(chave)) return;

    const tam = this.mapaOceano.tamanhoTile;
    const objetosChunk = [];

    for (let y = limites.inicioY; y <= limites.fimY; y++) {
      for (let x = limites.inicioX; x <= limites.fimX; x++) {
        const tipoOriginal = this.mapaOceano.matriz[y][x];
        const frameVisivel = this.resolverFrameVisivelTile(x, y, tipoOriginal);
        const px = x * tam + tam / 2;
        const py = y * tam + tam / 2;

        const img = this.add.image(px, py, this.chaveTileset, frameVisivel).setDepth(0);
        const coordKey = `${x},${y}`;
        this.tileSpritePorCoord.set(coordKey, img);
        objetosChunk.push({ coordKey, obj: img });

        if (tipoOriginal === TILES_OCEANO.ILHA_OCEANO) {
          this.atualizarVisualIlhaNaCoord(x, y);
        }
      }
    }

    this.spritesPorChunk.set(chave, objetosChunk);
  }

  descarregarChunk(chaveChunk) {
    const lista = this.spritesPorChunk.get(chaveChunk);
    if (!lista) return;
    for (const item of lista) {
      this.tileSpritePorCoord.delete(item.coordKey);
      const rotulo = this.rotuloIlhaPorCoord.get(item.coordKey);
      if (rotulo) {
        rotulo.destroy?.();
        this.rotuloIlhaPorCoord.delete(item.coordKey);
      }
      item.obj?.destroy?.();
    }
    this.spritesPorChunk.delete(chaveChunk);
  }

  atualizarVisualIlhaNaCoord(x, y) {
    const coordKey = `${x},${y}`;
    const ilha = this.mapaOceano.ilhasPorCoord?.[coordKey];
    const spr = this.tileSpritePorCoord.get(coordKey);
    if (!ilha || !spr) return;

    const estado = this.discoveryManager?.obterEstado(ilha.id) || ESTADOS_DESCOBERTA_ILHA.DESCONHECIDA;
    const frameVisivel = this.resolverFrameVisivelTile(x, y, TILES_OCEANO.ILHA_OCEANO);
    spr.setFrame?.(frameVisivel);

    const rotuloAntigo = this.rotuloIlhaPorCoord.get(coordKey);
    if (rotuloAntigo) {
      rotuloAntigo.destroy?.();
      this.rotuloIlhaPorCoord.delete(coordKey);
    }

    if (estado === ESTADOS_DESCOBERTA_ILHA.DESCONHECIDA) return;

    const tam = this.mapaOceano.tamanhoTile;
    const px = x * tam + tam / 2;
    const py = y * tam + tam / 2;
    const texto =
      estado === ESTADOS_DESCOBERTA_ILHA.DETECTADA
        ? 'Terra Desconhecida (?)'
        : `${estado === ESTADOS_DESCOBERTA_ILHA.VISITADA ? '⚓ ' : ''}${ilha.nome.split('(')[0].trim()}`;

    const lbl = this.add
      .text(px, py - 16, texto, {
        fontFamily: 'Georgia, serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: estado === ESTADOS_DESCOBERTA_ILHA.DETECTADA ? '#cbd5e1' : '#fef3c7',
        stroke: '#090d16',
        strokeThickness: 4,
        backgroundColor: 'rgba(11, 18, 32, 0.85)',
        padding: { x: 6, y: 2 }
      })
      .setOrigin(0.5, 1)
      .setScale(0.5)
      .setResolution(3)
      .setDepth(14);

    this.rotuloIlhaPorCoord.set(coordKey, lbl);
  }

  limparTileOceano(x, y) {
    if (!this.mapaOceano.matriz[y]) return;
    this.mapaOceano.matriz[y][x] = TILES_OCEANO.MAR_ABERTO;
    this.tileSpritePorCoord.get(`${x},${y}`)?.setFrame?.(TILES_OCEANO.MAR_ABERTO);
  }

  registrarOuvintes(bus) {
    if (!bus) return;
    this.unsubs = [
      bus.on(EVENTOS_JOGO.DIALOGO_ABERTO, () => {
        this.shipController?.definirBloqueioEvento(true);
      }),
      bus.on(EVENTOS_JOGO.DIALOGO_FECHADO, () => {
        this.shipController?.definirBloqueioEvento(false);
      }),
      bus.on(EVENTOS_JOGO.TELEPORTE_NAVIO_SOLICITADO, ({ x, y }) => {
        this.shipController?.teleportarPara(x, y);
        this.sincronizarChunksOceano(x, y);
      }),
      bus.on(EVENTOS_JOGO.NAVIO_MOVEU, ({ x, y }) => {
        this.sincronizarChunksOceano(x, y);
      }),
      bus.on('navegacao:ilha_estado_alterado', ({ registro }) => {
        if (registro) {
          this.atualizarVisualIlhaNaCoord(registro.x, registro.y);
        }
      }),
      bus.on('ui:layout_atualizado', (perfil) => {
        this.cameraController?.adaptarAoViewport?.(perfil, { modo: 'navegacao' });
      }),
      bus.on(EVENTOS_JOGO.CONFIGURACOES_ATUALIZADAS, (cfg) => {
        if (cfg.escalaZoom) {
          const clamped = Math.max(1.2, Math.min(2.2, cfg.escalaZoom));
          this.cameraController?.definirZoom(clamped);
        }
      })
    ];
  }

  update() {
    this.shipController?.atualizar();
  }

  limparCena() {
    if (this.onScaleResize) this.scale?.off?.('resize', this.onScaleResize);
    this.unsubs?.forEach((fn) => fn());
    for (const chave of [...this.spritesPorChunk.keys()]) {
      this.descarregarChunk(chave);
    }
    this.chunkManager.limpar();
    this.shipController?.destruir();
  }
}
