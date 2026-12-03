import { describe, it, expect, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import assetManifest from '../src/data/assets/asset_manifest.json';
import { AssetPathResolver } from '../src/rendering/assets/AssetPathResolver.js';
import { AssetRegistry, CATEGORIAS_ASSETS, STATUS_ARTE } from '../src/rendering/assets/AssetRegistry.js';
import { AssetManifestValidator } from '../src/rendering/assets/AssetManifestValidator.js';
import { AssetManager } from '../src/rendering/assets/AssetManager.js';
import { resolverPerfilDesempenho } from '../src/rendering/assets/PerformanceBudgetProfile.js';
import { DepthSortResolver } from '../src/world/maps/DepthSortResolver.js';
import { MapRenderer, CAMADAS_PROFUNDIDADE } from '../src/world/maps/MapRenderer.js';
import { ChunkManager } from '../src/world/regions/ChunkManager.js';
import { RegionLoader } from '../src/world/regions/RegionLoader.js';
import { ProceduralAssetSelector } from '../src/world/maps/ProceduralAssetSelector.js';
import { CanonicalMapRegistry, TIPOS_MAPA } from '../src/world/maps/CanonicalMapRegistry.js';
import { MapLoader } from '../src/world/maps/MapLoader.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';

function criarSceneMock({ arquivosExistentes = new Set() } = {}) {
  const texturas = new Set();
  const animacoes = new Map();
  const listeners = { loaderror: [], complete: [] };
  const fila = [];

  const criarObj = (tipo, x, y, key, frame) => ({
    tipo,
    x,
    y,
    key,
    frame,
    depth: 0,
    originX: 0.5,
    originY: 0.5,
    displayWidth: 32,
    displayHeight: 32,
    visible: true,
    destruido: false,
    animacaoTocada: null,
    setDepth(d) { this.depth = d; return this; },
    setAlpha() { return this; },
    setOrigin(ox, oy) { this.originX = ox; this.originY = oy; return this; },
    setDisplaySize(w, h) { this.displayWidth = w; this.displayHeight = h; return this; },
    setVisible(v) { this.visible = v; return this; },
    play(animKey) { this.animacaoTocada = animKey; return this; },
    destroy() { this.destruido = true; }
  });

  const criados = [];

  return {
    criados,
    textures: {
      exists: (k) => texturas.has(k),
      remove: (k) => texturas.delete(k),
      addCanvas: (k) => {
        texturas.add(k);
        return { add: vi.fn() };
      }
    },
    anims: {
      exists: (k) => animacoes.has(k),
      create: (cfg) => animacoes.set(cfg.key, cfg)
    },
    add: {
      image: (x, y, key, frame) => {
        const o = criarObj('image', x, y, key, frame);
        criados.push(o);
        return o;
      },
      sprite: (x, y, key, frame) => {
        const o = criarObj('sprite', x, y, key, frame);
        criados.push(o);
        return o;
      }
    },
    load: {
      image: vi.fn((key, path) => fila.push({ key, path })),
      spritesheet: vi.fn((key, path) => fila.push({ key, path })),
      atlas: vi.fn((key, path) => fila.push({ key, path })),
      on: (ev, fn) => listeners[ev]?.push(fn),
      once: (ev, fn) => listeners[ev]?.push(fn),
      off: (ev, fn) => {
        if (listeners[ev]) listeners[ev] = listeners[ev].filter((f) => f !== fn);
      },
      start: () => {
        const lote = fila.splice(0, fila.length);
        for (const item of lote) {
          if (arquivosExistentes.has(item.key)) {
            texturas.add(item.key);
          } else {
            for (const fn of [...listeners.loaderror]) fn({ key: item.key });
          }
        }
        const completes = listeners.complete.splice(0, listeners.complete.length);
        for (const fn of completes) fn();
      }
    }
  };
}

describe('Etapa 22.1 — Fundação da Nova Arquitetura Visual (Pixel Art HD Top-Down)', () => {
  it('1. Valida o manifesto v2: metadados completos, categorias oficiais e caminhos portáteis Web/Electron/Android', () => {
    const pathResolver = new AssetPathResolver();
    const validator = new AssetManifestValidator(pathResolver);
    const registry = new AssetRegistry(pathResolver);

    const validacao = validator.validarManifesto(assetManifest);
    expect(validacao.valido).toBe(true);
    expect(validacao.erros).toEqual([]);
    expect(validacao.totalEntradas).toBeGreaterThanOrEqual(25);

    const resReg = registry.carregarManifesto(assetManifest);
    expect(resReg.duplicados).toEqual([]);
    expect(resReg.totalRegistrados).toBe(validacao.totalEntradas);

    // Verifica todas as categorias esperadas presentes e extensibilidade sem alterar renderizador
    const arvore = registry.obter('arvore_tropical_grande');
    expect(arvore).not.toBeNull();
    expect(arvore.dimensoes.largura).toBe(64);
    expect(arvore.dimensoes.altura).toBe(96);
    expect(arvore.ancoragem.y).toBe(1.0);
    expect(arvore.colisao).toMatchObject({ solido: true, larguraTiles: 1, alturaTiles: 1 });
    expect(arvore.variacoes.length).toBeGreaterThanOrEqual(2);

    // Caminhos devem ser relativos ('assets/...') para funcionar em Vite Web, Electron file:// e Capacitor Android
    for (const reg of registry.listarTodos()) {
      expect(reg.caminho.startsWith('assets/')).toBe(true);
      expect(reg.caminho.startsWith('/')).toBe(false);
      expect(pathResolver.resolverParaLoader(reg.caminho, 'web')).toBe(reg.caminho);
      expect(pathResolver.resolverParaLoader(reg.caminho, 'desktop')).toBe(reg.caminho);
      expect(pathResolver.resolverParaLoader(reg.caminho, 'mobile')).toBe(reg.caminho);
    }

    // Rejeita caminhos inválidos (barra inicial que quebra Electron ou prefixo public/)
    expect(pathResolver.validarCaminhoDeclarado('/assets/trees/a.png').valido).toBe(false);
    expect(pathResolver.validarCaminhoDeclarado('public/assets/trees/a.png').valido).toBe(false);
    expect(pathResolver.validarCaminhoDeclarado('assets/trees/../secret.png').valido).toBe(false);
  });

  it('2. Identifica assets ausentes no disco e impede que placeholder seja confundido com asset definitivo', async () => {
    const bus = new EventBus();
    const ausentesSpy = vi.fn();
    bus.on(EVENTOS_JOGO.ASSET_AUSENTE, ausentesSpy);

    const sceneMock = criarSceneMock({
      arquivosExistentes: new Set(['edificio_taverna_foosha'])
    });
    const manager = new AssetManager(sceneMock, bus);
    manager.registrarManifesto(assetManifest);

    // Audita fisicamente public/assets/ — arquivos pendentes devem aparecer explicitamente como ausentes
    const auditoriaDisco = manager.validator.auditarArquivosDeclarados(
      manager.registry,
      (caminhoFisico) => existsSync(resolve(process.cwd(), caminhoFisico))
    );
    expect(auditoriaDisco.totalDeclarados).toBeGreaterThanOrEqual(25);
    expect(auditoriaDisco.totalAusentes).toBeGreaterThan(0);

    // Carrega um asset real simulado e um asset ausente
    await manager.carregarPorIds(['edificio_taverna_foosha', 'arvore_tropical_grande']);

    expect(manager.ehAssetDefinitivo('edificio_taverna_foosha')).toBe(true);
    expect(manager.ehPlaceholder('edificio_taverna_foosha')).toBe(false);
    expect(manager.obterStatusRecurso('edificio_taverna_foosha')).toBe(STATUS_ARTE.DEFINITIVO);

    expect(manager.ehAssetDefinitivo('arvore_tropical_grande')).toBe(false);
    expect(manager.ehPlaceholder('arvore_tropical_grande')).toBe(true);
    expect(manager.obterStatusRecurso('arvore_tropical_grande')).toBe(STATUS_ARTE.PLACEHOLDER_TEMPORARIO);
    expect(ausentesSpy).toHaveBeenCalled();
  });

  it('3. Suporta carregamento sob demanda por bioma e orçamento de memória multiplataforma (Android)', async () => {
    const sceneMock = criarSceneMock();
    const mobilePlatform = { isMobile: () => true, isDesktop: () => false };
    const perfilMobile = resolverPerfilDesempenho(mobilePlatform);
    expect(perfilMobile.raioChunksExploracao).toBe(1);
    expect(perfilMobile.precarregarTodosBiomasNoBoot).toBe(false);

    const manager = new AssetManager(sceneMock, null, {}, {
      platformManager: mobilePlatform,
      perfilDesempenho: { ...perfilMobile, maxTexturasCacheNaoCriticas: 2 }
    });

    // Boot carrega somente críticos (não carrega todos os biomas)
    const relBoot = await manager.carregarManifesto(assetManifest, { somenteCriticos: true });
    expect(manager.estaCarregado('tileset_tropical_hd')).toBe(true);
    expect(manager.estaCarregado('tileset_desert_hd')).toBe(false);
    expect(manager.estaCarregado('tileset_snow_hd')).toBe(false);
    expect(relBoot.perfilDesempenho).toBe('mobile');

    // Carrega bioma deserto sob demanda
    await manager.carregarPorBioma('deserto', false);
    expect(manager.estaCarregado('tileset_desert_hd')).toBe(true);
    expect(manager.estaCarregado('tileset_snow_hd')).toBe(false);
  });

  it('4. DepthSortResolver e MapRenderer ordenam árvores altas (64x96) e entidades pela base física / pés e suportam chunks', () => {
    const depthResolver = new DepthSortResolver(32);
    const sceneMock = criarSceneMock({
      arquivosExistentes: new Set(['arvore_tropical_grande', 'anim_ondas_costa_tropical'])
    });
    sceneMock.textures.addCanvas('arvore_tropical_grande');
    sceneMock.textures.addCanvas('anim_ondas_costa_tropical');
    sceneMock.textures.addCanvas('tileset_tropical_hd');
    sceneMock.anims.create({ key: 'anim_ondas_costa_tropical:espuma_loop', frames: [0, 1, 2, 3] });

    const registry = new AssetRegistry();
    registry.carregarManifesto(assetManifest);

    const renderer = new MapRenderer(sceneMock, { gerarTilesetBioma: () => 'tileset_tropical_hd' }, {
      assetRegistry: registry,
      depthResolver
    });

    // Árvore 64x96 com tronco em (10, 10) e copa estendendo-se para cima até y=7..9
    const mapaMock = {
      id: 'teste_visual',
      largura: 48,
      altura: 48,
      tamanhoTile: 32,
      bioma: 'tropical',
      tileset: { chave: 'tileset_tropical_hd' },
      camadas: {
        terreno: Array.from({ length: 48 }, () => Array(48).fill(2)),
        decoracao: Array.from({ length: 48 }, () => Array(48).fill(-1)),
        objetosBaixos: Array.from({ length: 48 }, () => Array(48).fill(-1)),
        objetos: Array.from({ length: 48 }, () => Array(48).fill(-1)),
        primeiroPlano: Array.from({ length: 48 }, () => Array(48).fill(-1))
      },
      objetosCenario: [
        { assetId: 'arvore_tropical_grande', x: 10, y: 10 },
        { assetId: 'anim_ondas_costa_tropical', x: 12, y: 10, animacao: 'anim_ondas_costa_tropical:espuma_loop' }
      ]
    };

    const sprArvore = renderer.renderizarObjetoCatalogo(mapaMock.objetosCenario[0], mapaMock, false);
    expect(sprArvore.displayWidth).toBe(64);
    expect(sprArvore.displayHeight).toBe(96);
    expect(sprArvore.originX).toBe(0.5);
    expect(sprArvore.originY).toBe(1.0);

    // Jogador acima do tronco (y=9, atrás da copa) tem depth MENOR; jogador abaixo (y=11, na frente do tronco) tem depth MAIOR
    const depthJogadorAtrasCopa = depthResolver.calcularPorTileBase(9, 0.004);
    const depthJogadorFrenteTronco = depthResolver.calcularPorTileBase(11, 0.004);
    expect(depthJogadorAtrasCopa).toBeLessThan(sprArvore.depth);
    expect(depthJogadorFrenteTronco).toBeGreaterThan(sprArvore.depth);
    expect(CAMADAS_PROFUNDIDADE.PRIMEIRO_PLANO).toBeGreaterThan(depthJogadorFrenteTronco);

    // Streaming por chunks via RegionLoader inclui objetosCenario do chunk e descarrega ao sair
    const chunkMgr = new ChunkManager(16);
    const regionLoader = new RegionLoader(chunkMgr, renderer);
    regionLoader.sincronizarRegiao(mapaMock, 10, 10, 0);

    const ondaCriada = sceneMock.criados.find((o) => o.key === 'anim_ondas_costa_tropical');
    expect(ondaCriada).toBeDefined();
    expect(ondaCriada.animacaoTocada).toBe('anim_ondas_costa_tropical:espuma_loop');
    expect(regionLoader.obterMetricasStreaming().chunksAtivos).toBe(1);

    regionLoader.sincronizarRegiao(mapaMock, 44, 44, 0);
    expect(ondaCriada.destruido).toBe(true);
  });

  it('5. ProceduralAssetSelector é determinístico por semente e respeita bioma, terreno e proximidade', () => {
    const registry = new AssetRegistry();
    registry.carregarManifesto(assetManifest);
    const selector = new ProceduralAssetSelector(registry);

    const ctx = {
      bioma: 'tropical',
      terreno: 'grama',
      grupoRegra: 'arvores_floresta',
      densidadeVegetacao: 1.0,
      distanciaCaminho: 4,
      distanciaConstrucao: 5,
      x: 22,
      y: 35,
      semente: 777
    };

    const a1 = selector.selecionarAsset(ctx);
    const a2 = selector.selecionarAsset(ctx);
    expect(a1).not.toBeNull();
    expect(a1).toEqual(a2);
    expect(a1.bioma).toBe('tropical');

    // Muito perto de caminho ou construção não deve plantar árvore
    expect(selector.selecionarAsset({ ...ctx, distanciaCaminho: 1 })).toBeNull();
    expect(selector.selecionarAsset({ ...ctx, distanciaConstrucao: 1 })).toBeNull();

    // Bioma inverno seleciona pinheiro de neve
    const inverno = selector.selecionarAsset({ ...ctx, bioma: 'inverno' });
    expect(inverno.assetId).toBe('arvore_pinheiro_neve');
  });

  it('6. Mapas Canônicos (Vila Foosha) e Mapas Procedurais compartilham o mesmo contrato e colisões sem regressão', () => {
    const canonicalReg = new CanonicalMapRegistry();
    expect(canonicalReg.ehCanonico('foosha_village')).toBe(true);
    expect(canonicalReg.validarDefinicaoCanonica(canonicalReg.obter('foosha_village')).valido).toBe(true);

    const mapManager = new MapManager({ loader: new MapLoader() });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const procedural = mapManager.carregarMapa({ id: 'ilha_procedural_teste', nome: 'Ilha Coral', bioma: 'tropical' });

    expect(foosha.tipoMapa).toBe(TIPOS_MAPA.CANONICO);
    expect(procedural.tipoMapa).toBe(TIPOS_MAPA.PROCEDURAL);
    expect(foosha.arquiteturaVisual.tileBase).toBe(32);
    expect(procedural.arquiteturaVisual.tileBase).toBe(32);
    expect(Array.isArray(foosha.objetosCenario)).toBe(true);
    expect(Array.isArray(procedural.objetosCenario)).toBe(true);

    // Compatibilidade preservada com CollisionManager em ambos
    const colFoosha = new CollisionManager(foosha);
    const colProc = new CollisionManager(procedural);
    expect(colFoosha.podeMoverPara(56, 58)).toBe(true);  // porta da Taverna
    expect(colFoosha.podeMoverPara(55, 57)).toBe(false); // parede da Taverna
    expect(typeof colProc.podeMoverPara(procedural.pontosEntrada.padrao.x, procedural.pontosEntrada.padrao.y)).toBe('boolean');
  });
});
