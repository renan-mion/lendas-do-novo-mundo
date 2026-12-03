import { describe, it, expect, vi } from 'vitest';
import { MapManager } from '../src/world/maps/MapManager.js';
import { ChunkManager } from '../src/world/regions/ChunkManager.js';
import { RegionLoader } from '../src/world/regions/RegionLoader.js';
import { MapRenderer } from '../src/world/maps/MapRenderer.js';
import { InteractionManager } from '../src/world/interactions/InteractionManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';

function criarScenePhaserMock() {
  let criados = 0;
  let destruidos = 0;
  return {
    obterContadores: () => ({ criados, destruidos, ativos: criados - destruidos }),
    textures: {
      exists: () => true,
      addCanvas: () => ({ add: vi.fn() })
    },
    add: {
      image: (x, y) => {
        criados += 1;
        return {
          x,
          y,
          visible: true,
          setDepth() { return this; },
          setAlpha() { return this; },
          setDisplaySize() { return this; },
          setVisible(v) { this.visible = v; return this; },
          destroy() { destruidos += 1; }
        };
      },
      text: () => ({
        setOrigin() { return this; },
        setDepth() { return this; },
        destroy: vi.fn()
      })
    }
  };
}

describe('Expansão do Sistema de Mundo — Mapas de Grande Escala, Interiores e Transições', () => {
  it('deve construir mapa externo de grande escala (150x150 e 400x400) e carregar apenas chunks ativos via RegionLoader', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });

    // Registra uma ilha grande de 150x150 tiles (22.500 tiles totais)
    mapManager.registrarDefinicaoMapa('ilha_teste_grande', {
      id: 'ilha_teste_grande',
      nome: 'Arquipélago Central (Grande Escala)',
      bioma: 'tropical',
      largura: 150,
      altura: 150,
      pontosInteresse: [
        { id: 'poi_taverna_g', tipo: 'taverna', nome: 'Taverna do Porto Grande', x: 72, y: 74 },
        { id: 'poi_loja_g', tipo: 'loja', nome: 'Empório Naval', x: 78, y: 74 },
        { id: 'poi_casa_g', tipo: 'casa', nome: 'Casa do Pescador', x: 72, y: 78 },
        { id: 'poi_caverna_g', tipo: 'caverna', nome: 'Caverna dos Ecoantes', x: 82, y: 70 }
      ]
    });

    const t0 = performance.now();
    const mapaGrande = mapManager.carregarMapa('ilha_teste_grande');
    const tempoConstrucaoMs = performance.now() - t0;

    expect(mapaGrande.largura).toBe(150);
    expect(mapaGrande.altura).toBe(150);
    expect(tempoConstrucaoMs).toBeLessThan(1500);

    // Verifica que apenas os chunks no raio (5x5 chunks = 80x80 tiles = 6.400 tiles) são instanciados,
    // em vez de todos os 22.500 tiles do mapa inteiro
    const sceneMock = criarScenePhaserMock();
    const renderer = new MapRenderer(sceneMock, { gerarTilesetBioma: () => 'ts' });
    const chunkMgr = new ChunkManager(16);
    const regionLoader = new RegionLoader(chunkMgr, renderer);

    regionLoader.sincronizarRegiao(mapaGrande, 75, 75, 2);
    const ativosInicial = regionLoader.obterTotalSpritesAtivos();
    expect(ativosInicial).toBeGreaterThan(0);
    expect(ativosInicial).toBeLessThan(10000);

    // Ao caminhar para longe (tile 10, 10), chunks antigos são descarregados da memória visual
    const delta = regionLoader.sincronizarRegiao(mapaGrande, 10, 10, 2);
    expect(delta.descarregadosAgora.length).toBeGreaterThan(0);
    expect(sceneMock.obterContadores().destruidos).toBeGreaterThan(0);

    // Valida também suporte a região especial 400x400 tiles sem limitação artificial
    const mapa400 = mapManager.carregarMapa({
      id: 'regiao_400',
      nome: 'Continente Extenso',
      largura: 400,
      altura: 400
    });
    expect(mapa400.largura).toBe(400);
    expect(mapa400.altura).toBe(400);
  });

  it('deve entrar e sair de Taverna, Loja, Casa e Caverna preservando posição exterior e estado interno', () => {
    const bus = new EventBus();
    const transicoesEmitidas = [];
    bus.on(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, (e) => transicoesEmitidas.push(e));

    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });

    mapManager.registrarDefinicaoMapa('ilha_teste_interiores', {
      id: 'ilha_teste_interiores',
      nome: 'Ilha de Teste Completa',
      bioma: 'tropical',
      largura: 100,
      altura: 100,
      pontosInteresse: [
        { id: 'taverna_t', tipo: 'taverna', nome: 'Taverna Maré Alta', x: 46, y: 48 },
        { id: 'loja_t', tipo: 'loja', nome: 'Loja do Cais', x: 54, y: 48 },
        { id: 'casa_t', tipo: 'casa', nome: 'Casa da Colina', x: 46, y: 52 },
        { id: 'caverna_t', tipo: 'caverna', nome: 'Caverna Subterrânea', x: 56, y: 44 }
      ]
    });

    const mapaExt = mapManager.carregarMapa('ilha_teste_interiores');
    const npcVazio = { obterNpcEm: () => null };
    const interactionExt = new InteractionManager(mapaExt, npcVazio, playerService, bus, {
      entranceManager: mapManager.entranceManager,
      transitionManager: mapManager.transitionManager,
      worldState: mapManager.worldState
    });

    // 1. Entra na TAVERNA em (46, 48)
    interactionExt.atualizarAlvoProximo(46, 48, 'cima');
    const resEntradaTaverna = mapManager.transitionManager.executarEntrada(
      interactionExt.alvoAtual.entradaAssociada,
      mapaExt
    );
    expect(resEntradaTaverna.ok).toBe(true);
    expect(resEntradaTaverna.payload.tipoInterior).toBe('taverna');

    // Carrega o interior da Taverna e coleta o baú interno
    const intTaverna = mapManager.carregarMapa(resEntradaTaverna.payload.mapaDestinoId, {
      tipoInterior: 'taverna'
    });
    expect(intTaverna.ehInterior).toBe(true);

    const bauPoi = intTaverna.pontosInteresse.find((p) => p.tipo === 'bau_tesouro');
    expect(bauPoi).toBeDefined();

    const interactionInt = new InteractionManager(intTaverna, npcVazio, playerService, bus, {
      entranceManager: mapManager.entranceManager,
      transitionManager: mapManager.transitionManager,
      worldState: mapManager.worldState
    });

    const berriesAntes = playerService.obterEstado().berries;
    interactionInt.atualizarAlvoProximo(bauPoi.x, bauPoi.y, 'cima');
    const dialogoBau = interactionInt.interagir();
    dialogoBau.opcoes[0].executar();
    expect(playerService.obterEstado().berries).toBe(berriesAntes + 450);

    // Sai da Taverna pela porta de saída e verifica retorno exato a (46, 48) no exterior
    interactionInt.atualizarAlvoProximo(intTaverna.portaSaida.x, intTaverna.portaSaida.y, 'baixo');
    expect(interactionInt.alvoAtual.tipo).toBe('saida_interior');
    const resSaida = mapManager.transitionManager.sairDeInterior(intTaverna);
    expect(resSaida.payload.mapaDestinoId).toBe('ilha_teste_interiores');
    expect(resSaida.payload.destinoCoord).toEqual({ x: 46, y: 48 });

    // Reentra na mesma Taverna e comprova que o baú continua coletado (estado preservado)
    const intTavernaReentrada = mapManager.carregarMapa(resEntradaTaverna.payload.mapaDestinoId, {
      tipoInterior: 'taverna'
    });
    const bauReentrada = intTavernaReentrada.pontosInteresse.find((p) => p.tipo === 'bau_tesouro');
    expect(bauReentrada.coletado).toBe(true);

    // 2. Verifica também carregamento independente de LOJA, CASA e CAVERNA
    const intLoja = mapManager.carregarMapa('teste_int_loja', { tipoInterior: 'loja' });
    const intCasa = mapManager.carregarMapa('teste_int_casa', { tipoInterior: 'casa' });
    const intCaverna = mapManager.carregarMapa('teste_int_caverna', { tipoInterior: 'caverna' });

    expect(intLoja.tipoInterior).toBe('loja');
    expect(intCasa.tipoInterior).toBe('casa');
    expect(intCaverna.tipoInterior).toBe('caverna');
  });

  it('deve validar condições opcionais de entrada (ex: nível mínimo) e serializar/restaurar WorldStateManager', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });

    const entradaRestrita = mapManager.entranceManager.registrarEntrada({
      id: 'ent_caverna_secreta',
      mapaOrigem: 'foosha_village',
      coordOrigem: { x: 22, y: 10 },
      mapaDestino: 'caverna_secreta',
      tipoInterior: 'caverna',
      coordDestino: { x: 8, y: 11 },
      condicao: { nivelMinimo: 3 },
      efeitoTransicao: 'fade'
    });

    const mapaFoosha = mapManager.carregarMapa('foosha_village');
    // Jogador Nível 1 deve ser bloqueado pela condição
    const tentativa1 = mapManager.transitionManager.executarEntrada(entradaRestrita, mapaFoosha);
    expect(tentativa1.ok).toBe(false);
    expect(tentativa1.motivo).toContain('Nível 3');

    // Após subir para Nível 3, entrada é permitida
    playerService.obterEstado().nivel = 3;
    const tentativa2 = mapManager.transitionManager.executarEntrada(entradaRestrita, mapaFoosha);
    expect(tentativa2.ok).toBe(true);

    // Testa serialização e restauração do estado persistente do mundo
    mapManager.worldState.marcarObjetoColetado('foosha_int_taverna', 'foosha_int_taverna:obj_bau_taverna');
    mapManager.worldState.registrarPosicaoNpc('foosha_int_taverna', 'foosha_int_taverna:npc_makino_int', 6, 2, 'esquerda');

    const snapshot = mapManager.worldState.serializar();
    const novoMapManager = new MapManager({ bus, playerService });
    novoMapManager.worldState.restaurar(snapshot);

    expect(
      novoMapManager.worldState.foiObjetoColetado('foosha_int_taverna', 'foosha_int_taverna:obj_bau_taverna')
    ).toBe(true);
    expect(
      novoMapManager.worldState.obterEstadoMapa('foosha_int_taverna').npcsPosicoes['foosha_int_taverna:npc_makino_int']
    ).toEqual({ x: 6, y: 2, direcao: 'esquerda' });
  });
});
