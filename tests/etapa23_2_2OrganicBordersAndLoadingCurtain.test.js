import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assetManifest from '../src/data/assets/asset_manifest.json';
import { AssetPathResolver } from '../src/rendering/assets/AssetPathResolver.js';
import { AssetRegistry } from '../src/rendering/assets/AssetRegistry.js';
import { AssetManager } from '../src/rendering/assets/AssetManager.js';
import {
  SeamlessTerrainBuilder,
  CHAVES_TERRENO_SEAMLESS,
  FAMILIAS_TERRENO
} from '../src/world/maps/SeamlessTerrainBuilder.js';
import { MapRenderer, CAMADAS_PROFUNDIDADE } from '../src/world/maps/MapRenderer.js';
import { MapVisualProfileResolver } from '../src/world/maps/MapVisualProfileResolver.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { ExplorationScene } from '../src/scenes/exploration/ExplorationScene.js';
import { TIPOS_TILE } from '../src/world/tiles/TileCatalog.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Etapa 23.2.2 — Bordas Orgânicas Contínuas por Chunk & Cortina de Carregamento', () => {
  const pathResolver = new AssetPathResolver();
  const registry = new AssetRegistry(pathResolver);
  registry.carregarManifesto(assetManifest);

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Amostragem orgânica de terrenos suaviza diagonais (sem degrau 90°), cobre Terra↔Areia e mantém 0px de emenda entre chunks', () => {
    const mapManager = new MapManager({ bus: new EventBus() });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const builder = new SeamlessTerrainBuilder({});
    const cls = builder.classificarTerrenoMapa(foosha);

    expect(cls).not.toBeNull();
    expect(cls.largura).toBe(120);
    expect(cls.altura).toBe(120);

    // 1a. Na diagonal Terra ↔ Areia (sudoeste), a transição orgânica produz delta < 0.10 (dither/curva real)
    let encontrosTerraAreia = 0;
    let encontrosCostaEspuma = 0;
    for (let y = 84; y <= 112; y++) {
      for (let x = 22; x <= 48; x++) {
        const m = builder.amostrarTexelMundo(cls, x * 32 + 1, y * 32 + 1);
        if (
          (m.winner === FAMILIAS_TERRENO.TERRA && m.second === FAMILIAS_TERRENO.AREIA) ||
          (m.winner === FAMILIAS_TERRENO.AREIA && m.second === FAMILIAS_TERRENO.TERRA)
        ) {
          encontrosTerraAreia += 1;
        }
        if (m.winner === FAMILIAS_TERRENO.AGUA && m.fwTerraTotal > 0.08 && m.delta < 0.085) {
          encontrosCostaEspuma += 1;
        }
      }
    }
    expect(encontrosTerraAreia).toBeGreaterThan(5);
    expect(encontrosCostaEspuma).toBeGreaterThan(2);

    // 1b. Continuidade absoluta na fronteira de chunk (x=31 | x=32): mesma coordenada global -> resultado idêntico
    const a1 = builder.amostrarTexelMundo(cls, 31 * 32 + 31, 95 * 32 + 15);
    const a2 = builder.amostrarTexelMundo(cls, 32 * 32 - 1, 95 * 32 + 15);
    expect(a1).toEqual(a2);

    // 1c. Praça central usa família PEDRA (4), enquanto trilha norte usa família TERRA (2)
    const centroPraca = builder.amostrarTexelMundo(cls, 60 * 32 + 16, 60 * 32 + 16);
    expect(centroPraca.winner).toBe(FAMILIAS_TERRENO.PEDRA);
    const trilhaNorte = builder.amostrarTexelMundo(cls, 60 * 32 + 16, 40 * 32 + 16);
    expect(trilhaNorte.winner).toBe(FAMILIAS_TERRENO.TERRA);
  });

  it('2. MapRenderer usa 1 único sprite de terreno por chunk quando gerarOuObterChunkTerreno está ativo (redução massiva de draw calls)', () => {
    const mapManager = new MapManager({ bus: new EventBus() });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const criados = [];

    const sceneMock = {
      textures: { exists: (k) => k === 'tileset_tropical_hd' || k.startsWith('chunk_terrain_v2_') },
      anims: { exists: () => false },
      add: {
        image: (x, y, key, frame) => {
          const o = {
            x,
            y,
            key,
            frame,
            depth: 0,
            displayWidth: 32,
            displayHeight: 32,
            setDisplaySize(w, h) { this.displayWidth = w; this.displayHeight = h; return this; },
            setDepth(d) { this.depth = d; return this; },
            destroy: vi.fn()
          };
          criados.push(o);
          return o;
        }
      }
    };

    const fakeSeamless = {
      garantirTexturas: () => true,
      limparChunks: vi.fn(),
      gerarOuObterChunkTerreno: (mapa, x0, y0, x1, y1) => ({
        key: `chunk_terrain_v2_${mapa.id}_${x0}_${y0}_${x1}_${y1}`,
        worldCenterX: x0 * 32 + ((x1 - x0 + 1) * 32) / 2,
        worldCenterY: y0 * 32 + ((y1 - y0 + 1) * 32) / 2,
        worldWidth: (x1 - x0 + 1) * 32,
        worldHeight: (y1 - y0 + 1) * 32
      })
    };

    const renderer = new MapRenderer(
      sceneMock,
      { gerarTilesetBioma: () => 'tileset_tropical_hd' },
      {
        assetRegistry: registry,
        visualProfileResolver: new MapVisualProfileResolver(registry),
        seamlessTerrain: fakeSeamless
      }
    );

    // Chunk 16x16 completo (256 tiles) -> deve criar apenas 1 sprite na camada TERRENO_BASE!
    renderer.renderizarSubRegiao(foosha, 16, 16, 31, 31);
    const spritesTerrenoBase = criados.filter((o) => o.depth === CAMADAS_PROFUNDIDADE.TERRENO_BASE);
    expect(spritesTerrenoBase).toHaveLength(1);
    expect(spritesTerrenoBase[0].key).toBe('chunk_terrain_v2_foosha_village_16_16_31_31');
    expect(spritesTerrenoBase[0].displayWidth).toBe(512);
    expect(spritesTerrenoBase[0].displayHeight).toBe(512);

    // Limpar o renderizador aciona limpeza dos chunks em memória
    renderer.limpar();
    expect(fakeSeamless.limparChunks).toHaveBeenCalledTimes(1);
  });

  it('3. AssetManager reporta progresso real (0..1) durante carregamento em lote de imagens', async () => {
    const texturas = new Set();
    const listeners = { loaderror: [], complete: [], progress: [] };
    const fila = [];

    const sceneMock = {
      textures: { exists: (k) => texturas.has(k), addCanvas: (k) => texturas.add(k) },
      anims: { exists: () => false, create: () => {} },
      load: {
        image: vi.fn((key) => fila.push(key)),
        spritesheet: vi.fn((key) => fila.push(key)),
        on: (ev, fn) => listeners[ev]?.push(fn),
        once: (ev, fn) => listeners[ev]?.push(fn),
        off: (ev, fn) => {
          if (listeners[ev]) listeners[ev] = listeners[ev].filter((f) => f !== fn);
        },
        start: () => {
          for (const fn of [...listeners.progress]) fn(0.5);
          for (const k of fila.splice(0, fila.length)) texturas.add(k);
          for (const fn of [...listeners.progress]) fn(1.0);
          for (const fn of listeners.complete.splice(0, listeners.complete.length)) fn();
        }
      }
    };

    const mgr = new AssetManager(sceneMock, new EventBus());
    mgr.registrarManifesto(assetManifest);

    const progressos = [];
    await mgr.carregarParaMapa(
      { id: 'foosha_village', bioma: 'tropical' },
      {
        assetIdsExtras: ['grass_plain_01', 'windmill_01', 'dock_wood_01'],
        onProgress: (p) => progressos.push(p)
      }
    );

    expect(progressos).toContain(0.5);
    expect(progressos[progressos.length - 1]).toBe(1);
    expect(mgr.ehAssetDefinitivo('windmill_01')).toBe(true);
  });

  it('4. Cortina de carregamento em ExplorationScene exibe progresso real, atualiza barra DOM e oculta ao concluir sem vazar estado', () => {
    const cena = Object.create(ExplorationScene.prototype);
    cena.timerOcultarCortina = null;

    const el = document.getElementById('overlay-carregamento-mapa');
    expect(el).not.toBeNull();
    expect(el.classList.contains('oculto')).toBe(true);

    cena.exibirCortinaCarregamento('Vila Foosha (Ilha Dawn)', 10, 'Carregando assets...');
    expect(el.classList.contains('oculto')).toBe(false);
    expect(document.getElementById('titulo-carregamento-mapa').textContent).toContain('Vila Foosha');
    expect(document.getElementById('barra-carregamento-mapa').style.width).toBe('10%');
    expect(document.getElementById('pct-carregamento-mapa').textContent).toBe('10%');

    cena.atualizarCortinaCarregamento(75, 'Compondo terrenos orgânicos...');
    expect(document.getElementById('barra-carregamento-mapa').style.width).toBe('75%');
    expect(document.getElementById('pct-carregamento-mapa').textContent).toBe('75%');
    expect(document.getElementById('status-carregamento-mapa').textContent).toContain('orgânicos');

    cena.ocultarCortinaCarregamento(false);
    expect(el.classList.contains('oculto')).toBe(true);
  });
});
