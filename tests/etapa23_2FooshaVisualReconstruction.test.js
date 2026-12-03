import { describe, it, expect, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import assetManifest from '../src/data/assets/asset_manifest.json';
import { AssetPathResolver } from '../src/rendering/assets/AssetPathResolver.js';
import { AssetRegistry } from '../src/rendering/assets/AssetRegistry.js';
import { AssetManager } from '../src/rendering/assets/AssetManager.js';
import { resolverPerfilDesempenho } from '../src/rendering/assets/PerformanceBudgetProfile.js';
import { MapVisualProfileResolver } from '../src/world/maps/MapVisualProfileResolver.js';
import { MapRenderer, CAMADAS_PROFUNDIDADE } from '../src/world/maps/MapRenderer.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { DepthSortResolver } from '../src/world/maps/DepthSortResolver.js';
import { ChunkManager } from '../src/world/regions/ChunkManager.js';
import { RegionLoader } from '../src/world/regions/RegionLoader.js';
import { AmbushSpotResolver } from '../src/systems/world-events/AmbushSpotResolver.js';
import { ExplorationScene } from '../src/scenes/exploration/ExplorationScene.js';
import { TIPOS_TILE } from '../src/world/tiles/TileCatalog.js';
import { EventBus } from '../src/core/EventBus.js';

function criarSceneRenderMock(chavesTexturasDisponiveis = new Set()) {
  const texturas = new Set(chavesTexturasDisponiveis);
  const criados = [];
  const listeners = { loaderror: [], complete: [] };
  const fila = [];

  const criarObj = (tipo, x, y, key, frame) => {
    const obj = {
      tipo,
      x,
      y,
      key,
      frame,
      depth: 0,
      alpha: 1,
      originX: 0.5,
      originY: 0.5,
      scaleX: 1,
      scaleY: 1,
      crop: null,
      flipX: false,
      flipY: false,
      displayWidth: 32,
      displayHeight: 32,
      visible: true,
      destruido: false,
      setDepth(d) { this.depth = d; return this; },
      setAlpha(a) { this.alpha = a; return this; },
      setOrigin(ox, oy) { this.originX = ox; this.originY = oy; return this; },
      setScale(sx, sy = sx) { this.scaleX = sx; this.scaleY = sy; return this; },
      setCrop(cx, cy, cw, ch) { this.crop = { cx, cy, cw, ch }; return this; },
      setDisplaySize(w, h) { this.displayWidth = w; this.displayHeight = h; return this; },
      setFlipX(v) { this.flipX = v; return this; },
      setFlipY(v) { this.flipY = v; return this; },
      setVisible(v) { this.visible = v; return this; },
      destroy() { this.destruido = true; }
    };
    criados.push(obj);
    return obj;
  };

  return {
    criados,
    texturas,
    textures: {
      exists: (k) => texturas.has(k),
      remove: (k) => texturas.delete(k),
      addCanvas: (k) => { texturas.add(k); return { add: vi.fn() }; }
    },
    anims: { exists: () => false, create: () => {} },
    add: {
      image: (x, y, key, frame) => criarObj('image', x, y, key, frame),
      sprite: (x, y, key, frame) => criarObj('sprite', x, y, key, frame),
      text: (x, y, texto) => criarObj('text', x, y, texto, 0)
    },
    load: {
      image: vi.fn((key, path) => fila.push({ key, path })),
      spritesheet: vi.fn((key, path) => fila.push({ key, path })),
      on: (ev, fn) => listeners[ev]?.push(fn),
      once: (ev, fn) => listeners[ev]?.push(fn),
      off: (ev, fn) => {
        if (listeners[ev]) listeners[ev] = listeners[ev].filter((f) => f !== fn);
      },
      start: () => {
        for (const item of fila.splice(0, fila.length)) {
          texturas.add(item.key);
        }
        for (const fn of listeners.complete.splice(0, listeners.complete.length)) {
          fn();
        }
      }
    }
  };
}

describe('Etapa 23.2 — Reconstrução Visual Completa da Vila Foosha', () => {
  const pathResolver = new AssetPathResolver();
  const registry = new AssetRegistry(pathResolver);
  registry.carregarManifesto(assetManifest);
  const profileResolver = new MapVisualProfileResolver(registry);
  const todosIdsBiblioteca = new Set(
    registry.listarPorBiblioteca('lendas-assets-v1').map((r) => r.id)
  );

  it('1. Tema tropical_foosha está ativo no mapa canônico foosha_village com 91 elementos curados válidos e sem conflito de portas/NPCs/spawn', () => {
    const mapManager = new MapManager({ bus: new EventBus() });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });

    expect(foosha.visualThemeId).toBe('tropical_foosha');
    expect(foosha.composicaoVisual).toBeDefined();
    expect(foosha.composicaoVisual.elementos).toHaveLength(91);

    // Todos os IDs referenciados em composicaoVisual existem como PNGs definitivos no disco
    const idsMapa = profileResolver.listarAssetIdsParaMapa(foosha);
    expect(idsMapa.length).toBe(121);
    for (const aid of idsMapa) {
      const reg = registry.obter(aid);
      expect(reg).not.toBeNull();
      expect(reg.statusArte).toBe('definitivo');
      expect(existsSync(resolve(process.cwd(), pathResolver.resolverCaminhoFisicoPublic(reg.caminho)))).toBe(true);
    }

    // Presença dos marcos principais nas 4 regiões + caverna + base militar
    const idsCurados = new Set(foosha.composicaoVisual.elementos.map((e) => e.assetId));
    expect(idsCurados.has('windmill_01')).toBe(true);
    expect(idsCurados.has('well_stone_red_roof_01')).toBe(true);
    expect(idsCurados.has('cart_market_stall_01')).toBe(true);
    expect(idsCurados.has('dock_wood_01')).toBe(true);
    expect(idsCurados.has('boat_rowboat_01')).toBe(true);
    expect(idsCurados.has('palm_tree_01')).toBe(true);
    expect(idsCurados.has('tree_broadleaf_01')).toBe(true);

    // Nenhum elemento visual curado ocupa coordenada de porta, entrada, NPC ou spawn principal
    const ocupadosCriticos = new Set([
      `${foosha.pontosEntrada.padrao.x},${foosha.pontosEntrada.padrao.y}`,
      ...foosha.entradas.map((e) => `${e.coordOrigem.x},${e.coordOrigem.y}`),
      ...foosha.npcs.map((n) => `${n.x},${n.y}`),
      ...foosha.decoracoes.map((d) => `${d.x},${d.y}`)
    ]);
    for (const el of foosha.composicaoVisual.elementos) {
      expect(ocupadosCriticos.has(`${el.x},${el.y}`), `Conflito em ${el.id} (${el.x},${el.y})`).toBe(false);
    }
  });

  it('2. Renderização de terrenos orgânicos (setCrop+setScale sem emendas), praça de pedra vs trilhas de terra e transições de superfície', () => {
    const mapManager = new MapManager({ bus: new EventBus() });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const sceneMock = criarSceneRenderMock(new Set([...todosIdsBiblioteca, 'tileset_tropical_hd']));
    const renderer = new MapRenderer(
      sceneMock,
      { gerarTilesetBioma: () => 'tileset_tropical_hd' },
      { assetRegistry: registry, visualProfileResolver: profileResolver }
    );

    // Renderiza a Praça Central (55..65, 55..64) e parte da Costa Leste (95..112, 56..64)
    renderer.renderizarSubRegiao(foosha, 55, 55, 65, 64);
    renderer.renderizarSubRegiao(foosha, 95, 56, 112, 64);

    const pisosTerreno = sceneMock.criados.filter((o) => o.depth === CAMADAS_PROFUNDIDADE.TERRENO_BASE);
    expect(pisosTerreno.length).toBeGreaterThan(200);
    // Todos os terrenos PNG usam recorte interno (setCrop) e escala > 0 para evitar emendas
    const pisosComCrop = pisosTerreno.filter((o) => o.crop && o.crop.cw > 0 && o.scaleX > 0);
    expect(pisosComCrop.length).toBeGreaterThan(200);

    // Praça central usa paralelepípedo (stone_cobble_01)
    expect(pisosTerreno.some((o) => o.key === 'stone_cobble_01')).toBe(true);
    // Costa leste usa areia e água definitivas + transições orgânicas
    expect(pisosTerreno.some((o) => o.key === 'sand_pebbles_01' || o.key === 'sand_cracked_01')).toBe(true);
    expect(pisosTerreno.some((o) => o.key.startsWith('water_'))).toBe(true);

    const transicoes = sceneMock.criados.filter(
      (o) =>
        o.depth === CAMADAS_PROFUNDIDADE.DETALHES_TERRENO &&
        (o.key.startsWith('transition_') || o.key.startsWith('water_shore_strip_') || o.key === 'water_wave_edge_01')
    );
    expect(transicoes.length).toBeGreaterThan(15);

    // Trilha fora da praça prioriza terra (dirt_plain_01)
    const amostrasTrilhaNorte = [];
    for (let y = 30; y <= 45; y++) {
      const r = profileResolver.resolverTerrenoTile('tropical_foosha', TIPOS_TILE.ESTRADA, 60, y, 500, {
        zonasPracaPedra: foosha.composicaoVisual.zonasPracaPedra
      });
      amostrasTrilhaNorte.push(r.assetId);
    }
    expect(amostrasTrilhaNorte.filter((id) => id === 'dirt_plain_01').length).toBeGreaterThan(
      amostrasTrilhaNorte.filter((id) => id === 'stone_cobble_01').length
    );
  });

  it('3. Elementos orgânicos (árvores, arbustos, flores, rochas), construções/decorações PNG e Y-Sort pela base física', () => {
    const mapManager = new MapManager({ bus: new EventBus() });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const sceneMock = criarSceneRenderMock(
      new Set([
        ...todosIdsBiblioteca,
        'tileset_tropical_hd',
        'edificio_taverna_foosha',
        'edificio_dojo_foosha',
        'edificio_base_marinha_foosha',
        'edificio_porto_foosha'
      ])
    );

    const renderer = new MapRenderer(
      sceneMock,
      { gerarTilesetBioma: () => 'tileset_tropical_hd' },
      { assetRegistry: registry, visualProfileResolver: profileResolver }
    );

    // Bosque Norte + Praça Central + Porto Sul
    renderer.renderizarSubRegiao(foosha, 48, 20, 70, 68);
    renderer.renderizarConstrucoesMultitile(foosha);
    renderer.renderizarDecoracoesIndividuais(foosha);

    const chavesRenderizadas = new Set(sceneMock.criados.map((o) => o.key));
    expect(chavesRenderizadas.has('windmill_01')).toBe(true);
    expect(chavesRenderizadas.has('shop_awning_01')).toBe(true);
    expect(chavesRenderizadas.has('house_blue_roof_01')).toBe(true);
    expect(chavesRenderizadas.has('house_red_roof_01')).toBe(true);
    expect(chavesRenderizadas.has('well_stone_red_roof_01')).toBe(true);
    expect(chavesRenderizadas.has('cart_market_stall_01')).toBe(true);
    expect(chavesRenderizadas.has('tree_broadleaf_01') || chavesRenderizadas.has('tree_broadleaf_02')).toBe(true);
    // Construções sem fachada exclusiva preservam seus sprites dedicados
    expect(chavesRenderizadas.has('edificio_taverna_foosha')).toBe(true);
    expect(chavesRenderizadas.has('edificio_dojo_foosha')).toBe(true);
    expect(chavesRenderizadas.has('edificio_base_marinha_foosha')).toBe(true);

    // Y-Sort do Moinho de Vento (x:52, y:55, colisão 2x3 -> baseY = 57)
    const depthResolver = new DepthSortResolver(32);
    const moinho = sceneMock.criados.find((o) => o.key === 'windmill_01');
    expect(moinho).toBeDefined();
    expect(moinho.originY).toBeGreaterThan(0.95);
    const depthJogadorAtras = depthResolver.calcularPorTileBase(56, 0.004);
    const depthJogadorFrente = depthResolver.calcularPorTileBase(58, 0.004);
    expect(depthJogadorAtras).toBeLessThan(moinho.depth);
    expect(depthJogadorFrente).toBeGreaterThan(moinho.depth);
  });

  it('4. Carregamento assíncrono em lote único, proteção de cache no Android e sincronização limpa de chunks na ExplorationScene', async () => {
    const bus = new EventBus();
    const mapManager = new MapManager({ bus });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });

    const mobilePlatform = { isMobile: () => true, isDesktop: () => false };
    const perfilMobile = resolverPerfilDesempenho(mobilePlatform);
    const sceneMock = criarSceneRenderMock(new Set(['tileset_tropical_hd']));
    const assetMgr = new AssetManager(sceneMock, bus, {}, {
      platformManager: mobilePlatform,
      perfilDesempenho: perfilMobile
    });
    assetMgr.registrarManifesto(assetManifest);

    // Carregamento em lote de todos os 121 PNGs da Vila Foosha (1 único lote no Phaser Loader!)
    await assetMgr.carregarParaMapa(foosha, { visualProfileResolver: profileResolver });
    expect(assetMgr.ehAssetDefinitivo('windmill_01')).toBe(true);
    expect(assetMgr.ehAssetDefinitivo('dock_wood_01')).toBe(true);
    expect(assetMgr.ehAssetDefinitivo('grass_plain_01')).toBe(true);
    // Mesmo em perfil Android (limite 48), texturas do mapa ATIVO são protegidas contra despejo prematuro
    expect(assetMgr.estaCarregado('windmill_01')).toBe(true);
    expect(assetMgr.estaCarregado('grass_plain_01')).toBe(true);

    // Streaming por chunks com RegionLoader inclui elementos curados da composição e descarrega ao sair
    const renderer = new MapRenderer(
      sceneMock,
      { gerarTilesetBioma: () => 'tileset_tropical_hd' },
      { assetRegistry: assetMgr.registry, assetManager: assetMgr, visualProfileResolver: profileResolver }
    );
    const chunkMgr = new ChunkManager(16);
    const regionLoader = new RegionLoader(chunkMgr, renderer);

    // Sincroniza no Porto Sul (60, 110) -> dock_wood_01 e boat_rowboat_01 aparecem
    regionLoader.sincronizarRegiao(foosha, 60, 110, 1);
    const docaSpr = sceneMock.criados.find((o) => o.key === 'dock_wood_01' && !o.destruido);
    const barcoSpr = sceneMock.criados.find((o) => o.key === 'boat_rowboat_01' && !o.destruido);
    expect(docaSpr).toBeDefined();
    expect(barcoSpr).toBeDefined();

    // Move para o Bosque Norte (60, 26) -> chunks do porto sul são descarregados e sprites destruídos
    regionLoader.sincronizarRegiao(foosha, 60, 26, 1);
    expect(docaSpr.destruido).toBe(true);
    expect(barcoSpr.destruido).toBe(true);

    // Verifica recarregarCamadaVisualAposAssets na ExplorationScene sem duplicar rótulos DOM
    const cenaFake = Object.create(ExplorationScene.prototype);
    cenaFake.cenaEncerrada = false;
    cenaFake.mapaAtual = foosha;
    cenaFake.mapRenderer = renderer;
    cenaFake.usaStreamingChunks = true;
    cenaFake.regionLoader = regionLoader;
    cenaFake.raioChunksAtivo = 1;
    cenaFake.playerController = { tileX: 60, tileY: 60 };

    renderer.renderizarIndicadoresPontosInteresse(foosha);
    const rotulosAntes = renderer.rotulosPoi.length;
    cenaFake.recarregarCamadaVisualAposAssets();
    expect(renderer.rotulosPoi.length).toBe(rotulosAntes);
    expect(regionLoader.obterMetricasStreaming().chunksAtivos).toBeGreaterThan(0);
  });

  it('5. Preservação absoluta: colisões, entradas, esconderijos de emboscada e isolamento completo dos 7 interiores', () => {
    const mapManager = new MapManager({ bus: new EventBus() });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(foosha);

    // Spawn principal, portas e entradas 100% livres; paredes sólidas preservadas
    expect(colisao.podeMoverPara(60, 60)).toBe(true);
    expect(colisao.podeMoverPara(55, 57)).toBe(false);
    expect(colisao.podeMoverPara(56, 58)).toBe(true);
    expect(foosha.entradas).toHaveLength(7);
    for (const ent of foosha.entradas) {
      expect(colisao.podeMoverPara(ent.coordOrigem.x, ent.coordOrigem.y)).toBe(true);
    }

    // Esconderijos reais do AmbushSpotResolver preservados no Bosque Norte
    const spotResolver = new AmbushSpotResolver();
    const cobertura = spotResolver.encontrarPontoCobertura(foosha, 60, 28, 4);
    expect(cobertura).toBeDefined();
    expect(['arbusto', 'vegetacao_densa', 'beco_construcao', 'atras_construcao', 'cobertura_geral']).toContain(
      cobertura.tipoCobertura
    );

    // Interiores NUNCA ativam o tema tropical exterior e continuam carregando e renderizando normalmente
    const sceneMock = criarSceneRenderMock(new Set([...todosIdsBiblioteca, 'tileset_tropical_hd']));
    const renderer = new MapRenderer(
      sceneMock,
      { gerarTilesetBioma: () => 'tileset_tropical_hd' },
      { assetRegistry: registry, visualProfileResolver: profileResolver }
    );

    for (const ent of foosha.entradas) {
      const interior = mapManager.carregarMapa(ent.mapaDestino, { tipoInterior: ent.tipoInterior });
      expect(interior.ehInterior).toBe(true);
      expect(profileResolver.obterTemaParaMapa(interior)).toBeNull();
      expect(renderer.obterTemaVisualAtivo(interior)).toBeNull();
      expect(() => renderer.renderizar(interior)).not.toThrow();
      expect(interior.portaSaida).toBeDefined();
    }
  });
});
