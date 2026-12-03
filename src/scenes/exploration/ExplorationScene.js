import Phaser from 'phaser';
import { CHAVES_CENAS } from '../../core/SceneManager.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { MapRenderer } from '../../world/maps/MapRenderer.js';
import { MapVisualProfileResolver } from '../../world/maps/MapVisualProfileResolver.js';
import { CollisionManager } from '../../world/maps/CollisionManager.js';
import { SpawnValidator } from '../../world/maps/SpawnValidator.js';
import { InteractionManager } from '../../world/interactions/InteractionManager.js';
import { ChunkManager } from '../../world/regions/ChunkManager.js';
import { RegionLoader } from '../../world/regions/RegionLoader.js';
import { NPCManager } from '../../entities/npc/NPCManager.js';
import { CharacterPhysicalAnchorService } from '../../entities/character/CharacterPhysicalAnchorService.js';
import { ModularCharacterSheetBaker } from '../../rendering/animation/ModularCharacterSheetBaker.js';
import { CharacterEquipmentVisualSync } from '../../rendering/animation/CharacterEquipmentVisualSync.js';
import { RacialCharacterSpritesheetComposer } from '../../rendering/animation/RacialCharacterSpritesheetComposer.js';
import { PlayerController } from '../../entities/player/PlayerController.js';
import { ProceduralTextureFactory } from '../../rendering/assets/ProceduralTextureFactory.js';
import { CameraController } from '../../rendering/camera/CameraController.js';
import { EnvironmentalEffectsManager } from '../../rendering/effects/EnvironmentalEffectsManager.js';
import { AmbushEntranceAnimator } from '../../rendering/effects/AmbushEntranceAnimator.js';
import { WorldCombatController } from './WorldCombatController.js';

const LIMIAR_MAPA_GRANDE_CHUNKS = 64;

/**
 * Cena especializada para exploração terrestre top-down (exteriores e interiores).
 * Valida obrigatoriamente qualquer coordenada de entrada/spawn contra geografia e colisões
 * antes de sincronizar chunks, posicionar o protagonista e centralizar a câmera.
 */
export class ExplorationScene extends Phaser.Scene {
  constructor() {
    super({ key: CHAVES_CENAS.EXPLORATION });
  }

  init(dados) {
    this.ilhaConfig = dados?.ilhaConfig || { id: 'foosha_village' };
    this.tipoInterior = dados?.tipoInterior || null;
    this.nomeDestino = dados?.nomeDestino || null;
    this.pontoEntrada = dados?.pontoEntrada || null;
    this.efeitoTransicao = dados?.efeitoTransicao || null;
  }

  create() {
    const bus = this.registry.get('eventBus');
    const dataLoader = this.registry.get('dataLoader');
    const playerService = this.registry.get('playerService');
    const mapManager = this.registry.get('mapManager');
    const crewSystem = this.registry.get('crewSystem');
    const inventorySystem = this.registry.get('inventorySystem');
    const hakiSystem = this.registry.get('hakiSystem');
    const hakiManager = this.registry.get('hakiManager');
    const fishingManager = this.registry.get('fishingManager');
    const huntingManager = this.registry.get('huntingManager');
    const supplyManager = this.registry.get('supplyManager');
    const reputationSystem = this.registry.get('reputationSystem');
    const bossManager = this.registry.get('bossManager');
    const territoryManager = this.registry.get('territoryManager');
    const islandStateManager = this.registry.get('islandStateManager');
    const worldNpcManager = this.registry.get('worldNpcManager');
    const worldEventManager = this.registry.get('worldEventManager');
    const bountyManager = this.registry.get('bountyManager');
    const shipManager = this.registry.get('shipManager');
    const shipShopService = this.registry.get('shipShopService');
    const enemyFinisherManager = this.registry.get('enemyFinisherManager');
    const enemyLootManager = this.registry.get('enemyLootManager');
    const poiRegistry = this.registry.get('poiRegistry');
    const catalogos = dataLoader?.cache;

    this.playerService = playerService;
    this.territoryManager = territoryManager;
    this.islandStateManager = islandStateManager;
    this.worldEventManager = worldEventManager;
    this.bountyManager = bountyManager;
    this.mapManager = mapManager;
    this.spawnValidator = new SpawnValidator();

    this.mapaAtual = mapManager.carregarMapa(this.ilhaConfig, {
      tipoInterior: this.tipoInterior,
      nome: this.nomeDestino
    });

    this.cenaEncerrada = false;
    const assetManager = this.registry.get('assetManager') || null;
    assetManager?.vincularCena?.(this);
    if (assetManager && catalogos?.assetManifest && assetManager.registry.listarTodos().length === 0) {
      assetManager.registrarManifesto(catalogos.assetManifest);
    }

    this.visualProfileResolver = new MapVisualProfileResolver(
      assetManager?.registry || null,
      catalogos?.visualThemes || {}
    );
    const assetIdsTemaMapa = this.visualProfileResolver.listarAssetIdsParaMapa(this.mapaAtual);
    const precisaSincronizarAssets =
      Boolean(assetManager) &&
      !this.mapaAtual.ehInterior &&
      assetIdsTemaMapa.some((id) => !this.textures?.exists?.(id));

    const appearanceManager = this.registry.get('appearanceManager') || playerService?.appearanceManager;
    this.textureFactory = new ProceduralTextureFactory(this, catalogos?.sprites || {}, appearanceManager);
    this.characterSheetBaker =
      this.registry.get('characterSheetBaker') ||
      new ModularCharacterSheetBaker({
        scene: this,
        bus,
        assetManager,
        appearanceManager,
        proceduralFactory: this.textureFactory
      });
    this.characterSheetBaker.vincularCena(this);
    this.characterSheetBaker.vincularProceduralFactory(this.textureFactory);
    this.textureFactory.vincularBakerModular(this.characterSheetBaker);
    assetManager?.vincularCharacterSheetBaker?.(this.characterSheetBaker);
    this.registry.set?.('characterSheetBaker', this.characterSheetBaker);
    this.racialSpritesheetComposer =
      this.registry.get('racialSpritesheetComposer') ||
      new RacialCharacterSpritesheetComposer({
        scene: this,
        rigResolver: appearanceManager?.rigResolver,
        cache: this.characterSheetBaker.cache
      });
    this.racialSpritesheetComposer.vincularCena(this);
    this.registry.set?.('racialSpritesheetComposer', this.racialSpritesheetComposer);
    this.mapRenderer = new MapRenderer(this, this.textureFactory, {
      assetRegistry: assetManager?.registry || null,
      assetManager,
      visualProfileResolver: this.visualProfileResolver
    });

    this.carregandoAssetsMapa = Boolean(precisaSincronizarAssets);
    this.timerOcultarCortina = null;
    if (this.carregandoAssetsMapa) {
      this.exibirCortinaCarregamento(this.mapaAtual.nome, 6, 'Carregando biblioteca pixel art HD...');
    }

    this.promessaAssetsMapa = assetManager
      ? assetManager
          .carregarParaMapa(this.mapaAtual, {
            assetIdsExtras: assetIdsTemaMapa,
            visualProfileResolver: this.visualProfileResolver,
            onProgress: (prog) => {
              if (!this.cenaEncerrada && this.carregandoAssetsMapa) {
                const pct = Math.max(6, Math.min(88, Math.round(6 + prog * 82)));
                this.atualizarCortinaCarregamento(
                  pct,
                  `Carregando cenários em pixel art HD (${pct}%)...`
                );
              }
            }
          })
          .then(() => {
            if (this.cenaEncerrada) return;
            if (this.carregandoAssetsMapa) {
              this.atualizarCortinaCarregamento(94, 'Compondo terrenos orgânicos e vegetação...');
              this.carregandoAssetsMapa = false;
              this.recarregarCamadaVisualAposAssets();
              this.playerController?.definirBloqueioCarregamento?.(false);
              this.atualizarCortinaCarregamento(100, 'Cenário pronto!');
              this.ocultarCortinaCarregamento(true);
            }
          })
          .catch(() => {
            if (!this.cenaEncerrada && this.carregandoAssetsMapa) {
              this.carregandoAssetsMapa = false;
              this.recarregarCamadaVisualAposAssets();
              this.playerController?.definirBloqueioCarregamento?.(false);
              this.ocultarCortinaCarregamento(false);
            }
          })
      : Promise.resolve();

    // 1. Inicializa serviço compartilhado de âncoras físicas, colisão e NPCs
    poiRegistry?.registrarMapa(this.mapaAtual);
    this.collisionManager = new CollisionManager(this.mapaAtual);
    this.characterAnchorService = new CharacterPhysicalAnchorService({
      tamanhoTile: this.mapaAtual.tamanhoTile || 32
    });
    this.npcManager = new NPCManager(this, this.textureFactory, this.collisionManager, {
      anchorService: this.characterAnchorService,
      characterRegistryService: this.registry.get('characterRegistryService') || null,
      tamanhoTile: this.mapaAtual.tamanhoTile || 32
    });

    const estadoJogador = playerService.obterEstado();
    const ilhaEstadoAtual = islandStateManager?.obterEstado(this.mapaAtual.id);
    const npcsResolvidos =
      !this.mapaAtual.ehInterior && worldNpcManager
        ? worldNpcManager.resolverNpcsParaMapa(this.mapaAtual, {
            ilhaConquistada: Boolean(ilhaEstadoAtual?.conquistada),
            nivelJogador: estadoJogador.nivel,
            faccaoJogador: estadoJogador.faccao
          })
        : this.mapaAtual.npcs;
    this.npcManager.criarNpcsDoMapa(npcsResolvidos, this.mapaAtual.tamanhoTile);

    // 2. Validação obrigatória da coordenada de entrada (novo jogo, save antigo, retorno ou teleporte)
    const coordCandidata =
      this.pontoEntrada ||
      (!this.mapaAtual.ehInterior &&
      estadoJogador.ilhaAtualId === this.mapaAtual.id &&
      estadoJogador.posicaoIlha
        ? estadoJogador.posicaoIlha
        : this.mapaAtual.pontosEntrada.padrao);

    const spawnResolvido = this.spawnValidator.resolverSpawnSeguro(this.mapaAtual, coordCandidata, {
      collisionManager: this.collisionManager,
      ignorarEntidadeId: 'jogador'
    });
    const posInicial = { x: spawnResolvido.x, y: spawnResolvido.y };

    if (spawnResolvido.ajustado) {
      bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
        mensagem: `🧭 Spawn validado em terreno seguro (${posInicial.x}, ${posInicial.y}).`
      });
    }

    // 3. Renderização por chunks (mapas grandes >= 64x64) ou renderização integral (interiores)
    this.usaStreamingChunks =
      this.mapaAtual.largura >= LIMIAR_MAPA_GRANDE_CHUNKS ||
      this.mapaAtual.altura >= LIMIAR_MAPA_GRANDE_CHUNKS;

    this.raioChunksAtivo = assetManager?.perfilDesempenho?.raioChunksExploracao ?? 2;
    this.rotulosPoiRenderizados = false;
    if (this.usaStreamingChunks) {
      this.chunkManager = new ChunkManager(16);
      this.regionLoader = new RegionLoader(this.chunkManager, this.mapRenderer);
      // Quando os PNGs do tema ainda estão baixando, aguarda conclusão sob a cortina de carga
      // para que o jogador NUNCA veja as texturas antigas / placeholders.
      if (!this.carregandoAssetsMapa) {
        this.regionLoader.sincronizarRegiao(this.mapaAtual, posInicial.x, posInicial.y, this.raioChunksAtivo);
        this.mapRenderer.renderizarConstrucoesMultitile(this.mapaAtual);
        this.mapRenderer.renderizarDecoracoesIndividuais(this.mapaAtual);
        this.mapRenderer.renderizarIndicadoresPontosInteresse(this.mapaAtual);
        this.rotulosPoiRenderizados = true;
      }
    } else if (!this.carregandoAssetsMapa) {
      this.mapRenderer.renderizar(this.mapaAtual);
      this.rotulosPoiRenderizados = true;
    }

    this.envEffects = new EnvironmentalEffectsManager(this);
    this.ambushAnimator = new AmbushEntranceAnimator(this, this.textureFactory);
    this.debugOverlaysObjetos = [];
    if (!this.mapaAtual.ehInterior) {
      this.envEffects.aplicarAmbienteBioma(
        this.mapaAtual.bioma,
        this.mapaAtual.largura * this.mapaAtual.tamanhoTile,
        this.mapaAtual.altura * this.mapaAtual.tamanhoTile,
        this.mapaAtual
      );
    }

    this.interactionManager = new InteractionManager(
      this.mapaAtual,
      this.npcManager,
      playerService,
      bus,
      {
        crewSystem,
        inventorySystem,
        hakiSystem,
        hakiManager,
        fishingManager,
        huntingManager,
        supplyManager,
        reputationSystem,
        entranceManager: mapManager.entranceManager,
        transitionManager: mapManager.transitionManager,
        worldState: mapManager.worldState,
        bossManager,
        territoryManager,
        islandStateManager,
        worldNpcManager,
        shipManager,
        shipShopService,
      dataLoader,
        enemyLootManager
      }
    );

    this.playerController = new PlayerController(this, {
      mapa: this.mapaAtual,
      posicaoInicial: posInicial,
      textureFactory: this.textureFactory,
      collisionManager: this.collisionManager,
      interactionManager: this.interactionManager,
      anchorService: this.characterAnchorService,
      playerService,
      bus
    });
    if (this.carregandoAssetsMapa) {
      this.playerController.definirBloqueioCarregamento(true);
    }

    const perfilResp = this.registry.get('responsiveLayout')?.obterPerfilAtual?.();
    const zoomInicial = this.mapaAtual.ehInterior
      ? perfilResp?.zoomInterior || 1.65
      : perfilResp?.zoomExploracao || 1.5;

    this.cameraController = new CameraController(this.cameras.main, this.mapaAtual, {
      zoom: zoomInicial,
      suavizacao: 0.2
    });
    this.cameraController.configurar(this.playerController.sprite);

    this.onScaleResize = () => {
      const p = this.registry.get('responsiveLayout')?.obterPerfilAtual?.();
      this.cameraController?.adaptarAoViewport?.(p, {
        modo: this.mapaAtual?.ehInterior ? 'interior' : 'exploracao'
      });
      this.mapRenderer?.atualizarRotulosTela?.(this.cameras.main);
    };
    this.scale?.on?.('resize', this.onScaleResize);

    this.worldCombat = new WorldCombatController(this, {
      bus,
      playerService,
      hakiManager,
      worldEventManager,
      enemyFinisherManager,
      enemyLootManager
    });
    this.worldCombat.renderizarCorposSalvosDoMapa(this.mapaAtual.id);

    this.equipmentVisualSync = new CharacterEquipmentVisualSync({
      bus,
      playerService,
      playerController: this.playerController,
      npcManager: this.npcManager,
      baker: this.characterSheetBaker,
      racialComposer: this.racialSpritesheetComposer,
      textureFactory: this.textureFactory,
      appearanceManager,
      itensCatalogo: catalogos?.itens,
      emCombateFn: () => Boolean(this.worldCombat?.estaAtivo?.())
    });
    this.equipmentVisualSync.iniciar();
    // Sincroniza visual racial real (ou equipamentos já equipados ao carregar save) sem recriar o sprite
    const estadoAtualJog = playerService?.obterEstado?.() || {};
    const eqAtuais = estadoAtualJog.equipamentos;
    const racaJog = estadoAtualJog.raca?.id || estadoAtualJog.aparencia?.anatomia?.racaId || estadoAtualJog.aparencia?.racaId || 'humano';
    const temEquipamentoInicial = Boolean(eqAtuais && Object.values(eqAtuais).some(Boolean));
    if (temEquipamentoInicial || this.racialSpritesheetComposer?.suportaRaca?.(racaJog)) {
      this.equipmentVisualSync.agendarSincronizacao('jogador', {
        tipoEntidade: 'jogador',
        equipamentos: eqAtuais || {},
        somenteRacial: !temEquipamentoInicial,
        motivo: 'inicializacao_cena'
      });
    }

    if (this.efeitoTransicao === 'fade' && this.cameras?.main?.fadeIn) {
      this.cameras.main.fadeIn(220, 11, 17, 32);
    }

    this.registrarOuvintesExternos(bus);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.limparCena());
  }

  registrarOuvintesExternos(bus) {
    if (!bus) return;
    this.unsubs = [
      bus.on(EVENTOS_JOGO.DIALOGO_ABERTO, () => {
        this.playerController?.definirBloqueioDialogo(true);
      }),
      bus.on(EVENTOS_JOGO.DIALOGO_FECHADO, () => {
        if (!this.worldCombat?.estaAtivo()) {
          this.worldCombat?.dispensarGrupoEmboscada?.();
          this.playerController?.definirBloqueioDialogo(false);
        }
      }),
      bus.on(EVENTOS_JOGO.JOGADOR_MOVEU, ({ x, y }) => {
        let regInfo = null;
        if (!this.mapaAtual.ehInterior && this.territoryManager) {
          regInfo = this.territoryManager.obterRegiaoPorCoordenada(this.mapaAtual.id, x, y);
          if (regInfo && this.regiaoAtualId !== regInfo.definicao.id) {
            this.regiaoAtualId = regInfo.definicao.id;
            bus.emit('territorio:regiao_entrada', {
              ilhaId: this.mapaAtual.id,
              regiao: regInfo.definicao,
              estado: regInfo.estado
            });
          }
        }
        if (this.usaStreamingChunks && this.regionLoader) {
          this.regionLoader.sincronizarRegiao(this.mapaAtual, x, y, this.raioChunksAtivo ?? 2);
        }
        if (this.worldEventManager && this.playerService) {
          const jogadorAtual = this.playerService.obterEstado();
          const ilhaEst = this.islandStateManager?.obterEstado(this.mapaAtual.id);
          this.worldEventManager.avaliarPassoExploracao({
            ilhaId: this.mapaAtual.id,
            ehInterior: Boolean(this.mapaAtual.ehInterior),
            emDialogo: Boolean(this.playerController?.bloqueadoPorDialogo),
            emCombate: false,
            mapaDados: this.mapaAtual,
            jogadorX: x,
            jogadorY: y,
            regiaoDef: regInfo?.definicao || null,
            regiaoEstado: regInfo?.estado || null,
            ilhaEstado: ilhaEst || null,
            faccaoJogador: jogadorAtual.faccao,
            recompensaCapitao: this.bountyManager?.obterRecompensaCapitao?.() ?? 0,
            procurado: Boolean(this.bountyManager?.estaProcurado?.())
          });
        }
      }),
      bus.on('mundo:emboscada_iniciada', ({ encontro }) => {
        if (!encontro || !this.playerController || !this.worldCombat) return;
        // Posiciona e mantém TODOS os integrantes da emboscada visíveis ao redor do jogador imediatamente
        this.worldCombat.apresentarGrupoEmboscada(encontro);
      }),
      bus.on('saque:atualizado', ({ mapaId, corpo }) => {
        if (mapaId === this.mapaAtual?.id && corpo) {
          this.worldCombat?.overlay?.atualizarIndicadorCorpoSaqueado?.(corpo.uid, Boolean(corpo.saqueado));
          this.playerController?.sincronizarEstadoEAlvo?.();
        }
      }),
      bus.on('dev:overlays_atualizados', (overlays) => {
        this.renderizarOverlaysDebug(overlays);
      }),
      bus.on('ui:layout_atualizado', (perfil) => {
        this.cameraController?.adaptarAoViewport?.(perfil, {
          modo: this.mapaAtual?.ehInterior ? 'interior' : 'exploracao'
        });
        this.mapRenderer?.atualizarRotulosTela?.(this.cameras.main);
      }),
      bus.on(EVENTOS_JOGO.CONFIGURACOES_ATUALIZADAS, (cfg) => {
        if (cfg.escalaZoom) this.cameraController?.definirZoom(cfg.escalaZoom);
      })
    ];
  }

  update(_time, delta) {
    if (!this.worldCombat?.estaAtivo()) {
      this.playerController?.atualizar();
    }
    this.mapRenderer?.atualizarRotulosTela?.(this.cameras.main);
    const posJog = this.playerController
      ? { x: this.playerController.tileX, y: this.playerController.tileY }
      : null;
    this.npcManager?.atualizarComportamentos(delta || 16, posJog);
    if (!this.usaStreamingChunks && !this.mapaAtual?.ehInterior) {
      this.mapRenderer?.atualizarCullingCamera(this.cameras.main);
    }
  }

  renderizarOverlaysDebug(overlays = {}) {
    for (const o of this.debugOverlaysObjetos) {
      o.destroy?.();
    }
    this.debugOverlaysObjetos = [];
    if (!this.mapaAtual || !this.add) return;

    const tam = this.mapaAtual.tamanhoTile || 32;
    if (overlays.colisoes) {
      const col = this.mapaAtual.camadas?.colisao || [];
      for (let y = 0; y < this.mapaAtual.altura; y += 2) {
        for (let x = 0; x < this.mapaAtual.largura; x += 2) {
          if (col[y]?.[x] === 1) {
            const rect = this.add
              .rectangle(x * tam + tam / 2, y * tam + tam / 2, tam - 4, tam - 4, 0xef4444, 0.25)
              .setDepth(24);
            this.debugOverlaysObjetos.push(rect);
          }
        }
      }
    }

    if (overlays.interacoes || overlays.identificadores) {
      for (const poi of this.mapaAtual.pontosInteresse || []) {
        const px = poi.x * tam + tam / 2;
        const py = poi.y * tam + tam / 2;
        if (overlays.interacoes) {
          const z = this.add.rectangle(px, py, tam * 2, tam * 2, 0x38bdf8, 0.18).setDepth(24);
          this.debugOverlaysObjetos.push(z);
        }
        if (overlays.identificadores) {
          const t = this.add
            .text(px, py + 14, `${poi.id} (${poi.x},${poi.y})`, {
              fontSize: '8px',
              color: '#38bdf8',
              backgroundColor: 'rgba(0,0,0,0.75)'
            })
            .setOrigin(0.5, 0)
            .setDepth(26);
          this.debugOverlaysObjetos.push(t);
        }
      }
    }
  }

  /**
   * Re-renderiza a camada visual (chunks ativos + construções + decorações) assim que
   * os PNGs do tema visual terminam de carregar assincronamente, sem reiniciar player,
   * NPCs, colisões, câmera ou rótulos DOM.
   */
  exibirCortinaCarregamento(nomeMapa = 'Ilha', pct = 0, status = 'Carregando recursos gráficos HD...') {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('overlay-carregamento-mapa');
    if (!el) return;
    if (this.timerOcultarCortina) {
      clearTimeout(this.timerOcultarCortina);
      this.timerOcultarCortina = null;
    }
    el.classList.remove('oculto', 'saindo');
    const titulo = document.getElementById('titulo-carregamento-mapa');
    if (titulo) titulo.textContent = `Navegando até ${nomeMapa}...`;
    this.atualizarCortinaCarregamento(pct, status);
  }

  atualizarCortinaCarregamento(pct = 0, status = null) {
    if (typeof document === 'undefined') return;
    const valor = Math.max(0, Math.min(100, Math.round(pct)));
    const barra = document.getElementById('barra-carregamento-mapa');
    const lblPct = document.getElementById('pct-carregamento-mapa');
    const lblStatus = document.getElementById('status-carregamento-mapa');
    if (barra) barra.style.width = `${valor}%`;
    if (lblPct) lblPct.textContent = `${valor}%`;
    if (status && lblStatus) lblStatus.textContent = status;
  }

  ocultarCortinaCarregamento(comFade = true) {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('overlay-carregamento-mapa');
    if (!el) return;
    if (this.timerOcultarCortina) {
      clearTimeout(this.timerOcultarCortina);
      this.timerOcultarCortina = null;
    }
    if (!comFade) {
      el.classList.remove('saindo');
      el.classList.add('oculto');
      return;
    }
    el.classList.add('saindo');
    this.timerOcultarCortina = setTimeout(() => {
      el.classList.add('oculto');
      el.classList.remove('saindo');
      this.timerOcultarCortina = null;
    }, 220);
  }

  recarregarCamadaVisualAposAssets() {
    if (this.cenaEncerrada || !this.mapaAtual || !this.mapRenderer) return;
    this.mapRenderer.seamlessTerrain?.invalidar?.();
    const focoX = this.playerController?.tileX ?? this.mapaAtual.pontosEntrada?.padrao?.x ?? 60;
    const focoY = this.playerController?.tileY ?? this.mapaAtual.pontosEntrada?.padrao?.y ?? 60;

    if (this.usaStreamingChunks && this.regionLoader) {
      this.regionLoader.limpar();
      this.mapRenderer.limparObjetosGlobaisSemRotulos();
      this.regionLoader.sincronizarRegiao(
        this.mapaAtual,
        focoX,
        focoY,
        this.raioChunksAtivo ?? 2
      );
      this.mapRenderer.renderizarConstrucoesMultitile(this.mapaAtual);
      this.mapRenderer.renderizarDecoracoesIndividuais(this.mapaAtual);
    } else {
      this.mapRenderer.limparObjetosGlobaisSemRotulos();
      const criados = this.mapRenderer.renderizarSubRegiao(
        this.mapaAtual,
        0,
        0,
        this.mapaAtual.largura - 1,
        this.mapaAtual.altura - 1
      );
      this.mapRenderer.objetosRenderizados.push(...criados);
      this.mapRenderer.renderizarConstrucoesMultitile(this.mapaAtual);
      this.mapRenderer.renderizarDecoracoesIndividuais(this.mapaAtual);
    }

    if (!this.rotulosPoiRenderizados && (this.mapRenderer.rotulosPoi?.length || 0) === 0) {
      this.mapRenderer.renderizarIndicadoresPontosInteresse(this.mapaAtual);
      this.rotulosPoiRenderizados = true;
    }
  }

  limparCena() {
    this.cenaEncerrada = true;
    this.ocultarCortinaCarregamento(false);
    if (this.onScaleResize) this.scale?.off?.('resize', this.onScaleResize);
    this.debugOverlaysObjetos?.forEach((o) => o.destroy?.());
    this.debugOverlaysObjetos = [];
    if (Array.isArray(this.unsubs)) {
      this.unsubs.forEach((fn) => fn());
    }
    this.regionLoader?.limpar();
    this.equipmentVisualSync?.limpar?.();
    this.envEffects?.limpar();
    this.worldCombat?.destruir();
    this.playerController?.destruir();
    this.npcManager?.limpar();
    this.mapRenderer?.limpar();
  }
}
