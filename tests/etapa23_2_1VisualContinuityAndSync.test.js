import { describe, it, expect, vi } from 'vitest';
import assetManifest from '../src/data/assets/asset_manifest.json';
import { AssetPathResolver } from '../src/rendering/assets/AssetPathResolver.js';
import { AssetRegistry } from '../src/rendering/assets/AssetRegistry.js';
import { DepthSortResolver, CAMADAS_PROFUNDIDADE_BASE } from '../src/world/maps/DepthSortResolver.js';
import { SeamlessTerrainBuilder, CHAVES_TERRENO_SEAMLESS } from '../src/world/maps/SeamlessTerrainBuilder.js';
import { OrganicVegetationComposer, PERFIS_ESCALA_VEGETACAO } from '../src/world/maps/OrganicVegetationComposer.js';
import { MapVisualProfileResolver } from '../src/world/maps/MapVisualProfileResolver.js';
import { MapRenderer } from '../src/world/maps/MapRenderer.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { ChunkManager } from '../src/world/regions/ChunkManager.js';
import { RegionLoader } from '../src/world/regions/RegionLoader.js';
import { AmbushSpotResolver } from '../src/systems/world-events/AmbushSpotResolver.js';
import { TIPOS_TILE } from '../src/world/tiles/TileCatalog.js';
import { EventBus } from '../src/core/EventBus.js';

function criarSceneMockCompleta(chaves = new Set()) {
  const texturas = new Set(chaves);
  const criados = [];

  const mkObj = (tipo, x, y, key, frame) => {
    const o = {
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
      destruido: false,
      setDepth(d) { this.depth = d; return this; },
      setAlpha(a) { this.alpha = a; return this; },
      setOrigin(ox, oy) { this.originX = ox; this.originY = oy; return this; },
      setScale(sx, sy = sx) { this.scaleX = sx; this.scaleY = sy; return this; },
      setCrop(cx, cy, cw, ch) { this.crop = { cx, cy, cw, ch }; return this; },
      setDisplaySize(w, h) { this.displayWidth = w; this.displayHeight = h; return this; },
      setFlipX(v) { this.flipX = v; return this; },
      setFlipY(v) { this.flipY = v; return this; },
      destroy() { this.destruido = true; }
    };
    criados.push(o);
    return o;
  };

  return {
    criados,
    textures: { exists: (k) => texturas.has(k) },
    anims: { exists: () => false },
    add: {
      image: (x, y, key, frame) => mkObj('image', x, y, key, frame),
      sprite: (x, y, key, frame) => mkObj('sprite', x, y, key, frame),
      ellipse: (x, y, w, h, cor, alpha) => {
        const e = mkObj('ellipse', x, y, 'shadow', 0);
        e.displayWidth = w;
        e.displayHeight = h;
        e.cor = cor;
        e.alpha = alpha;
        return e;
      }
    }
  };
}

describe('Etapa 23.2.1 — Sincronização, Ancoragem, Composição Orgânica e Continuidade Visual', () => {
  const pathResolver = new AssetPathResolver();
  const registry = new AssetRegistry(pathResolver);
  registry.carregarManifesto(assetManifest);
  const todosIdsBiblioteca = new Set(
    registry.listarPorBiblioteca('lendas-assets-v1').map((r) => r.id)
  );

  it('1. Ancoragem e base física: DepthSortResolver posiciona exatamente na base física (sem flutuação por padding) e calcula sombra de contato', () => {
    const resolver = new DepthSortResolver(32);
    const metaArvore = registry.obter('tree_broadleaf_01'); // 151x203, anchor.y = 0.98

    const transf = resolver.resolverTransformacaoObjeto({
      tileX: 20,
      tileY: 30,
      larguraTilesColisao: 1,
      alturaTilesColisao: 1,
      larguraPx: metaArvore.dimensoes.largura,
      alturaPx: metaArvore.dimensoes.altura,
      escala: 0.4,
      ancoragem: metaArvore.ancoragem,
      tamanhoTile: 32
    });

    // Base física exata do tile (20, 30): centro X = 20.5*32 = 656, base Y = 31*32 = 992
    expect(transf.pegadaBaseY).toBe(31 * 32);
    // Com originY = anchor.y (0.98), worldY DEVE ser exatamente pegadaBaseY (0px de flutuação!)
    expect(transf.worldY).toBe(transf.pegadaBaseY);
    expect(transf.worldX).toBe(20.5 * 32);
    expect(transf.originY).toBe(metaArvore.ancoragem.y);

    // Sombra elíptica ancorada no solo sob o tronco (abaixo das entidades e acima do terreno)
    const sombra = resolver.calcularSombraBase({
      worldX: transf.worldX,
      pegadaBaseY: transf.pegadaBaseY,
      displayWidth: transf.displayWidth,
      displayHeight: transf.displayHeight,
      tipo: 'arvore'
    });
    expect(sombra.depth).toBe(CAMADAS_PROFUNDIDADE_BASE.SOMBRAS_BASE);
    expect(sombra.depth).toBeLessThan(CAMADAS_PROFUNDIDADE_BASE.OBJETOS_BAIXOS);
    expect(sombra.largura).toBeGreaterThan(20);

    // Y-Sort: personagem atrás (y=29) fica atrás da copa; na frente (y=30 ou 31) fica na frente do tronco
    const depthJogadorAtras = resolver.calcularPorTileBase(29, 0.004);
    const depthJogadorFrente = resolver.calcularPorTileBase(30, 0.004);
    expect(depthJogadorAtras).toBeLessThan(transf.depth);
    expect(depthJogadorFrente).toBeGreaterThan(transf.depth);
  });

  it('2. Composição ecológica da vegetação: agrupamento orgânico, compatibilidade estrita com terrenos, caminhos limpos e zero flora terrestre na água', () => {
    const mapManager = new MapManager({ bus: new EventBus() });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const composer = new OrganicVegetationComposer();
    const semente = foosha.arquiteturaVisual.semente;

    let arvoresNaAgua = 0;
    let floraEmEstrada = 0;
    let totalArvores = 0;
    let totalArbustos = 0;
    let totalFlores = 0;
    let totalPalmeirasNaAreia = 0;
    let palmeirasNaGrama = 0;

    for (let y = 0; y < foosha.altura; y++) {
      for (let x = 0; x < foosha.largura; x++) {
        const t = foosha.camadas.terreno[y][x];
        const itens = composer.comporCelula(foosha, x, y, semente);

        if (t === TIPOS_TILE.AGUA_PROFUNDA || t === TIPOS_TILE.AGUA_RASA) {
          if (itens.length > 0) arvoresNaAgua += 1;
        }
        if (t === TIPOS_TILE.ESTRADA || t === TIPOS_TILE.PONTE || t === TIPOS_TILE.ESCADA) {
          if (itens.length > 0) floraEmEstrada += 1;
        }

        for (const it of itens) {
          expect(registry.obter(it.assetId)).not.toBeNull();
          if (it.assetId.startsWith('tree_')) totalArvores += 1;
          if (it.assetId.startsWith('bush_')) totalArbustos += 1;
          if (it.assetId.startsWith('flower_')) totalFlores += 1;
          if (it.assetId === 'palm_tree_01') {
            if (t === TIPOS_TILE.AREIA) totalPalmeirasNaAreia += 1;
            else palmeirasNaGrama += 1;
          }
        }
      }
    }

    expect(arvoresNaAgua).toBe(0);
    expect(floraEmEstrada).toBe(0);
    expect(palmeirasNaGrama).toBe(0);
    // Composição rica e coesa em toda a ilha (muito mais densa e integrada que a distribuição esparsa anterior)
    expect(totalArvores).toBeGreaterThan(350);
    expect(totalArbustos).toBeGreaterThan(220);
    expect(totalFlores).toBeGreaterThan(200);
    expect(totalPalmeirasNaAreia).toBeGreaterThan(50);
  });

  it('3. Determinismo absoluto e continuidade nas fronteiras de chunks (independente da ordem de carregamento)', () => {
    const mapManager = new MapManager({ bus: new EventBus() });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const profileResolver = new MapVisualProfileResolver(registry);

    // 1. Renderiza bloco contínuo 32x32 cruzando fronteira de 4 chunks (x=16..47, y=16..47 -> Bosque Noroeste)
    const sceneUnica = criarSceneMockCompleta(new Set([...todosIdsBiblioteca, 'tileset_tropical_hd']));
    const rendererUnico = new MapRenderer(
      sceneUnica,
      { gerarTilesetBioma: () => 'tileset_tropical_hd' },
      { assetRegistry: registry, visualProfileResolver: profileResolver }
    );
    rendererUnico.renderizarSubRegiao(foosha, 16, 16, 47, 47);

    // 2. Renderiza os 4 chunks 16x16 separadamente em ordem INVERSA (SE, NW, SW, NE)
    const sceneChunks = criarSceneMockCompleta(new Set([...todosIdsBiblioteca, 'tileset_tropical_hd']));
    const rendererChunks = new MapRenderer(
      sceneChunks,
      { gerarTilesetBioma: () => 'tileset_tropical_hd' },
      { assetRegistry: registry, visualProfileResolver: profileResolver }
    );
    const subChunks = [
      [32, 32, 47, 47],
      [16, 16, 31, 31],
      [16, 32, 31, 47],
      [32, 16, 47, 31]
    ];
    for (const [x0, y0, x1, y1] of subChunks) {
      rendererChunks.renderizarSubRegiao(foosha, x0, y0, x1, y1);
    }

    const extrairAssinaturaVegetacao = (lista) =>
      lista
        .filter((o) => o.tipo === 'image' && (o.key.startsWith('tree_') || o.key.startsWith('bush_') || o.key.startsWith('flower_')))
        .map((o) => `${o.key}@${Math.round(o.x)},${Math.round(o.y)}:${Math.round(o.displayWidth)}x${Math.round(o.displayHeight)}:${o.flipX}:${o.depth.toFixed(4)}`)
        .sort();

    const sigUnica = extrairAssinaturaVegetacao(sceneUnica.criados);
    const sigChunks = extrairAssinaturaVegetacao(sceneChunks.criados);

    expect(sigUnica.length).toBeGreaterThan(100);
    expect(sigChunks).toEqual(sigUnica);

    // Verifica que sombras de contato foram criadas para árvores e arbustos
    const sombras = sceneUnica.criados.filter((o) => o.tipo === 'ellipse');
    expect(sombras.length).toBeGreaterThan(60);
  });

  it('4. SeamlessTerrainBuilder gera frames 3x3 contínuos entre fronteiras de chunk, gradiente de água sem xadrez e transições direcionais por bitmask', () => {
    const texFake = new Set([
      ...Object.values(CHAVES_TERRENO_SEAMLESS),
      'edge_v2_grass_N',
      'edge_v2_grass_E',
      'edge_v2_grass_S',
      'edge_v2_grass_W',
      'edge_v2_grass_NE',
      'edge_v2_shore_N',
      'edge_v2_shore_S',
      'edge_v2_shore_W',
      'edge_v2_shallow_N'
    ]);
    const builder = new SeamlessTerrainBuilder({ textures: { exists: (k) => texFake.has(k) } });
    builder.pronto = true;

    // Frame mundial contínuo na fronteira entre chunk 0 (x=15) e chunk 1 (x=16): 15%3=0, 16%3=1 (progressão suave 0->1->2->0)
    expect(builder.obterFrameMundo(15, 10)).toBe((10 % 3) * 3 + 0);
    expect(builder.obterFrameMundo(16, 10)).toBe((10 % 3) * 3 + 1);
    expect(builder.obterFrameMundo(17, 10)).toBe((10 % 3) * 3 + 2);
    expect(builder.obterFrameMundo(18, 10)).toBe((10 % 3) * 3 + 0);

    // Gradiente de água: profunda próxima à rasa usa AGUA_MEDIA; distante usa AGUA_PROFUNDA
    const matAgua = [
      [TIPOS_TILE.AREIA, TIPOS_TILE.AREIA, TIPOS_TILE.AREIA, TIPOS_TILE.AREIA, TIPOS_TILE.AREIA],
      [TIPOS_TILE.AGUA_RASA, TIPOS_TILE.AGUA_RASA, TIPOS_TILE.AGUA_RASA, TIPOS_TILE.AGUA_RASA, TIPOS_TILE.AGUA_RASA],
      [TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA],
      [TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA],
      [TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_PROFUNDA]
    ];
    expect(builder.resolverChaveTerreno(TIPOS_TILE.AGUA_RASA, matAgua, 2, 1)).toBe(CHAVES_TERRENO_SEAMLESS.AGUA_RASA);
    expect(builder.resolverChaveTerreno(TIPOS_TILE.AGUA_PROFUNDA, matAgua, 2, 2)).toBe(CHAVES_TERRENO_SEAMLESS.AGUA_MEDIA);
    expect(builder.resolverChaveTerreno(TIPOS_TILE.AGUA_PROFUNDA, matAgua, 2, 4)).toBe(CHAVES_TERRENO_SEAMLESS.AGUA_PROFUNDA);

    // Transição direcional na linha de areia→água (água rasa em y=1 tem areia ao NORTE -> edge_v2_shore_N)
    expect(builder.resolverOverlaysBorda(matAgua, 2, 1)).toContain('edge_v2_shore_N');
    // Água profunda em y=2 tem água rasa ao NORTE -> edge_v2_shallow_N
    expect(builder.resolverOverlaysBorda(matAgua, 2, 2)).toContain('edge_v2_shallow_N');
  });

  it('5. Preservação absoluta: colisões, portas, esconderijos de AmbushSpotResolver e retorno limpo entre chunks permanecem intactos', () => {
    const mapManager = new MapManager({ bus: new EventBus() });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(foosha);

    // Todas as entradas e spawn livres; paredes sólidas preservadas
    expect(colisao.podeMoverPara(60, 60)).toBe(true);
    expect(colisao.podeMoverPara(55, 57)).toBe(false);
    for (const ent of foosha.entradas) {
      expect(colisao.podeMoverPara(ent.coordOrigem.x, ent.coordOrigem.y)).toBe(true);
    }

    // Esconderijos do AmbushSpotResolver preservados
    const spot = new AmbushSpotResolver().encontrarPontoCobertura(foosha, 60, 28, 4);
    expect(spot).toBeDefined();
    expect(['arbusto', 'vegetacao_densa', 'beco_construcao', 'atras_construcao', 'cobertura_geral']).toContain(
      spot.tipoCobertura
    );

    // Sair de uma região e retornar a ela via RegionLoader reproduz exatamente os mesmos elementos
    const sceneMock = criarSceneMockCompleta(new Set([...todosIdsBiblioteca, 'tileset_tropical_hd']));
    const renderer = new MapRenderer(
      sceneMock,
      { gerarTilesetBioma: () => 'tileset_tropical_hd' },
      { assetRegistry: registry, visualProfileResolver: new MapVisualProfileResolver(registry) }
    );
    const loader = new RegionLoader(new ChunkManager(16), renderer);

    loader.sincronizarRegiao(foosha, 32, 32, 1);
    const ativosVisita1 = sceneMock.criados
      .filter((o) => !o.destruido && o.tipo === 'image' && o.key.startsWith('tree_'))
      .map((o) => `${o.key}@${Math.round(o.x)},${Math.round(o.y)}`)
      .sort();

    // Sai para o outro extremo da ilha e volta
    loader.sincronizarRegiao(foosha, 95, 95, 1);
    loader.sincronizarRegiao(foosha, 32, 32, 1);
    const ativosVisita2 = sceneMock.criados
      .filter((o) => !o.destruido && o.tipo === 'image' && o.key.startsWith('tree_'))
      .map((o) => `${o.key}@${Math.round(o.x)},${Math.round(o.y)}`)
      .sort();

    expect(ativosVisita1.length).toBeGreaterThan(20);
    expect(ativosVisita2).toEqual(ativosVisita1);
  });
});
