import { describe, it, expect, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import assetManifest from '../src/data/assets/asset_manifest.json';
import tropicalFooshaTheme from '../src/data/world/visual_themes/tropical_foosha_theme.json';
import { AssetPathResolver } from '../src/rendering/assets/AssetPathResolver.js';
import { AssetRegistry } from '../src/rendering/assets/AssetRegistry.js';
import { AssetManager } from '../src/rendering/assets/AssetManager.js';
import { MapVisualProfileResolver } from '../src/world/maps/MapVisualProfileResolver.js';
import { MapRenderer, CAMADAS_PROFUNDIDADE } from '../src/world/maps/MapRenderer.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { TIPOS_TILE } from '../src/world/tiles/TileCatalog.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Etapa 23.1 — Planejamento Técnico e Preparação da Reconstrução Visual dos Mapas', () => {
  const pathResolver = new AssetPathResolver();
  const registry = new AssetRegistry(pathResolver);
  registry.carregarManifesto(assetManifest);
  const profileResolver = new MapVisualProfileResolver(registry);

  it('1. Tema visual piloto (tropical_foosha) referencia exclusivamente assets definitivos existentes no manifesto e no disco', () => {
    const tema = profileResolver.obterTema('tropical_foosha');
    expect(tema).not.toBeNull();
    expect(tema.ilhaPiloto).toBe('foosha_village');
    expect(tema.escalaGridBase32).toBe(0.286);

    const validacao = profileResolver.validarTemaComRegistry('tropical_foosha', registry);
    expect(validacao.valido).toBe(true);
    expect(validacao.ausentes).toEqual([]);
    expect(validacao.naoDefinitivos).toEqual([]);
    // Aproveita todos os 121 PNGs auditados da biblioteca lendas-assets-v1
    expect(validacao.totalReferenciados).toBe(121);

    // Todos os arquivos existem fisicamente em public/assets/
    for (const id of profileResolver.listarAssetIdsDoTema('tropical_foosha')) {
      const reg = registry.obter(id);
      const fisico = resolve(process.cwd(), pathResolver.resolverCaminhoFisicoPublic(reg.caminho));
      expect(existsSync(fisico), `PNG ausente para ${id}: ${fisico}`).toBe(true);
    }
  });

  it('2. Cálculo de dimensões na grade 32x32 compensa padding de terrenos e aplica escalaGridBase32 em árvores e construções', () => {
    const grama = registry.obter('grass_plain_01');
    const dimGrama = profileResolver.calcularDimensoesNaGrade(grama, { tamanhoTile: 32 });
    // 121x122 com 4px de padding -> área útil 113x114 cobre exatamente 32x32 (display ~35x35 incluindo padding)
    expect(dimGrama.displayWidth).toBeGreaterThanOrEqual(32);
    expect(dimGrama.displayWidth).toBeLessThanOrEqual(36);
    expect(dimGrama.displayHeight).toBeGreaterThanOrEqual(32);
    expect(dimGrama.displayHeight).toBeLessThanOrEqual(36);

    const moinho = registry.obter('windmill_01'); // 158x320 -> ~45x92 px na escala 0.286
    const dimMoinho = profileResolver.calcularDimensoesNaGrade(moinho);
    expect(dimMoinho.displayWidth).toBe(Math.round(158 * 0.286));
    expect(dimMoinho.displayHeight).toBe(Math.round(320 * 0.286));

    const arvore = registry.obter('tree_broadleaf_01'); // 151x203 -> ~43x58 px
    const dimArvore = profileResolver.calcularDimensoesNaGrade(arvore);
    expect(dimArvore.displayHeight).toBeGreaterThan(dimArvore.displayWidth);
    expect(dimArvore.displayHeight).toBeGreaterThan(40);
  });

  it('3. Seleção determinística de terrenos, transições costeiras/terra e elementos orgânicos por semente', () => {
    const t1 = profileResolver.resolverTerrenoTile('tropical_foosha', TIPOS_TILE.GRAMA, 15, 22, 100);
    const t2 = profileResolver.resolverTerrenoTile('tropical_foosha', TIPOS_TILE.GRAMA, 15, 22, 100);
    expect(t1).toEqual(t2);
    expect(['grass_plain_01', 'grass_plain_02']).toContain(t1.assetId);

    // Matriz 3x3 com grama central vizinha de areia ao sul -> detecta transição grama_para_areia
    const matrizGramaAreia = [
      [TIPOS_TILE.GRAMA, TIPOS_TILE.GRAMA, TIPOS_TILE.GRAMA],
      [TIPOS_TILE.GRAMA, TIPOS_TILE.GRAMA, TIPOS_TILE.GRAMA],
      [TIPOS_TILE.AREIA, TIPOS_TILE.AREIA, TIPOS_TILE.AREIA]
    ];
    const transAreia = profileResolver.resolverTransicaoVizinhos('tropical_foosha', matrizGramaAreia, 1, 1, 77);
    expect(transAreia).not.toBeNull();
    expect(transAreia.tipoTransicao).toBe('grama_para_areia');

    // Matriz 3x3 com praia central vizinha de água rasa -> detecta transição areia_para_agua
    const matrizPraiaAgua = [
      [TIPOS_TILE.AREIA, TIPOS_TILE.AREIA, TIPOS_TILE.AREIA],
      [TIPOS_TILE.PRAIA, TIPOS_TILE.PRAIA, TIPOS_TILE.PRAIA],
      [TIPOS_TILE.AGUA_RASA, TIPOS_TILE.AGUA_RASA, TIPOS_TILE.AGUA_RASA]
    ];
    const transAgua = profileResolver.resolverTransicaoVizinhos('tropical_foosha', matrizPraiaAgua, 1, 1, 77);
    expect(transAgua).not.toBeNull();
    expect(transAgua.tipoTransicao).toBe('areia_para_agua');

    // Vegetação orgânica determinística com micro-offset e variação de escala controlada
    const arvoreOrg = profileResolver.resolverElementoOrganico('tropical_foosha', 'arvores_floresta', 30, 40, 55);
    expect(arvoreOrg).not.toBeNull();
    expect(arvoreOrg.escalaEfetiva).toBeGreaterThan(0.24);
    expect(arvoreOrg.escalaEfetiva).toBeLessThan(0.35);
    expect(Math.abs(arvoreOrg.offsetX)).toBeLessThanOrEqual(4);
    expect(Math.abs(arvoreOrg.offsetY)).toBeLessThanOrEqual(3);
  });

  it('4. Prova técnica isolada: MapRenderer aplica usarEscalaGrid32, flipX, offsetX/Y e Y-Sort pela base sem alterar o mapa real', () => {
    const criados = [];
    const sceneMock = {
      textures: { exists: (k) => k === 'windmill_01' || k === 'tree_broadleaf_01' },
      anims: { exists: () => false },
      add: {
        image: (x, y, key) => {
          const obj = {
            x,
            y,
            key,
            flipX: false,
            alpha: 1,
            depth: 0,
            originX: 0.5,
            originY: 0.5,
            displayWidth: 0,
            displayHeight: 0,
            setOrigin(ox, oy) { this.originX = ox; this.originY = oy; return this; },
            setDisplaySize(w, h) { this.displayWidth = w; this.displayHeight = h; return this; },
            setDepth(d) { this.depth = d; return this; },
            setFlipX(v) { this.flipX = v; return this; },
            setAlpha(a) { this.alpha = a; return this; },
            destroy: vi.fn()
          };
          criados.push(obj);
          return obj;
        }
      }
    };

    const renderer = new MapRenderer(sceneMock, {}, { assetRegistry: registry });
    const sprArvore = renderer.renderizarObjetoCatalogo(
      {
        assetId: 'tree_broadleaf_01',
        x: 10,
        y: 12,
        usarEscalaGrid32: true,
        flipX: true,
        offsetX: 3,
        offsetY: -2,
        alpha: 0.95
      },
      { tamanhoTile: 32 },
      false
    );

    expect(sprArvore).not.toBeNull();
    expect(sprArvore.flipX).toBe(true);
    expect(sprArvore.alpha).toBe(0.95);
    expect(Math.round(sprArvore.displayWidth)).toBe(Math.round(151 * 0.286));
    expect(Math.round(sprArvore.displayHeight)).toBe(Math.round(203 * 0.286));
    expect(sprArvore.depth).toBeGreaterThan(CAMADAS_PROFUNDIDADE.OBJETOS_BAIXOS);
    expect(sprArvore.depth).toBeLessThan(CAMADAS_PROFUNDIDADE.EFEITOS);
  });

  it('5. Preservação total: DataLoaderService expõe visualThemes, AssetManager aceita assetIdsExtras e mapas/interiores existentes permanecem intactos', async () => {
    const bus = new EventBus();
    const dataLoader = new DataLoaderService(bus);
    const cache = await dataLoader.carregarTodos();
    expect(cache.visualThemes.tropical_foosha.id).toBe(tropicalFooshaTheme.id);

    // AssetManager aceita carregamento sob demanda de assets extras do tema sem afetar o boot
    const texturas = new Set();
    const listeners = { loaderror: [], complete: [] };
    const fila = [];
    const sceneMock = {
      textures: { exists: (k) => texturas.has(k), addCanvas: (k) => texturas.add(k) },
      anims: { exists: () => false, create: () => {} },
      load: {
        image: vi.fn((k) => fila.push(k)),
        spritesheet: vi.fn((k) => fila.push(k)),
        on: (ev, fn) => listeners[ev]?.push(fn),
        once: (ev, fn) => listeners[ev]?.push(fn),
        off: (ev, fn) => {
          if (listeners[ev]) listeners[ev] = listeners[ev].filter((f) => f !== fn);
        },
        start: () => {
          for (const k of fila.splice(0, fila.length)) texturas.add(k);
          for (const fn of listeners.complete.splice(0, listeners.complete.length)) fn();
        }
      }
    };

    const assetMgr = new AssetManager(sceneMock, bus);
    assetMgr.registrarManifesto(assetManifest);
    await assetMgr.carregarParaMapa(
      { id: 'foosha_village', bioma: 'tropical' },
      { assetIdsExtras: ['windmill_01', 'grass_plain_01'] }
    );
    expect(assetMgr.ehAssetDefinitivo('windmill_01')).toBe(true);
    expect(assetMgr.ehAssetDefinitivo('grass_plain_01')).toBe(true);

    // Vila Foosha e seus interiores continuam intactos (nenhuma reconstrução prematura nesta etapa)
    const mapManager = new MapManager({ bus });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    expect(foosha.largura).toBe(120);
    expect(foosha.altura).toBe(120);
    expect(foosha.construcoesMultitile).toHaveLength(9);
    expect(foosha.entradas).toHaveLength(7);
    expect(foosha.objetosCenario).toEqual([]);

    const col = new CollisionManager(foosha);
    expect(col.podeMoverPara(56, 58)).toBe(true);  // porta da Taverna livre
    expect(col.podeMoverPara(55, 57)).toBe(false); // parede da Taverna sólida

    const taverna = mapManager.carregarMapa('foosha_int_taverna', { tipoInterior: 'taverna' });
    expect(taverna.ehInterior).toBe(true);
    expect(taverna.npcs.length).toBeGreaterThanOrEqual(4);
  });
});
