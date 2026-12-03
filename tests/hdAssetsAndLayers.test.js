import { describe, it, expect, vi } from 'vitest';
import { AssetManager } from '../src/rendering/assets/AssetManager.js';
import { MapRenderer, CAMADAS_PROFUNDIDADE } from '../src/world/maps/MapRenderer.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import assetManifest from '../src/data/assets/asset_manifest.json';

function criarMockScenePhaser() {
  const texturas = new Set();
  const animacoes = new Map();
  const loadListeners = {};

  return {
    textures: {
      exists: (k) => texturas.has(k),
      addCanvas: (k) => {
        texturas.add(k);
        return { add: vi.fn() };
      }
    },
    anims: {
      exists: (k) => animacoes.has(k),
      create: (cfg) => animacoes.set(cfg.key, cfg),
      get: (k) => animacoes.get(k)
    },
    load: {
      image: vi.fn(),
      spritesheet: vi.fn(),
      on: (ev, fn) => {
        loadListeners[ev] = fn;
      },
      once: (ev, fn) => {
        loadListeners[ev] = fn;
      },
      off: vi.fn(),
      start: () => {
        // Simula arquivo PNG ausente no disco disparando erro e concluindo
        loadListeners.loaderror?.({ key: 'any' });
        loadListeners.complete?.();
      }
    }
  };
}

describe('AssetManager, Placeholders e Camadas HD (Fase 5)', () => {
  it('deve carregar manifesto JSON, identificar recursos ausentes como placeholders e registrar animações', async () => {
    const bus = new EventBus();
    const prontosSpy = vi.fn();
    bus.on(EVENTOS_JOGO.ASSETS_PRONTOS, prontosSpy);

    const sceneMock = criarMockScenePhaser();
    const manager = new AssetManager(sceneMock, bus);

    const relatorio = await manager.carregarManifesto(assetManifest);

    expect(relatorio.totalCarregados).toBeGreaterThanOrEqual(9);
    expect(manager.estaCarregado('tileset_tropical_hd')).toBe(true);
    expect(manager.ehPlaceholder('tileset_tropical_hd')).toBe(true);

    // Animações configuradas por dados devem estar registradas
    expect(sceneMock.anims.exists('protagonista_foosha_hd:repouso_baixo')).toBe(true);
    expect(sceneMock.anims.exists('protagonista_foosha_hd:caminhada_direita')).toBe(true);
    expect(sceneMock.anims.exists('protagonista_foosha_hd:ataque')).toBe(true);
    expect(prontosSpy).toHaveBeenCalledTimes(1);
  });

  it('deve evitar carregamentos duplicados quando a mesma chave é solicitada duas vezes', async () => {
    const sceneMock = criarMockScenePhaser();
    const manager = new AssetManager(sceneMock);

    await manager.carregarImagem({ chave: 'ui_moldura_hd', caminho: 'assets/ui/ui_moldura_hd.png' });
    await manager.carregarImagem({ chave: 'ui_moldura_hd', caminho: 'assets/ui/ui_moldura_hd.png' });

    expect(sceneMock.load.image).toHaveBeenCalledTimes(1);
  });

  it('deve calcular ordenação de profundidade Y-Sort para passagem atrás e na frente de objetos', () => {
    const renderer = new MapRenderer({}, {});
    const profArvore = renderer.calcularProfundidadeYSort(8, 0.002);
    const profJogadorAcima = renderer.calcularProfundidadeYSort(7);
    const profJogadorAbaixo = renderer.calcularProfundidadeYSort(9);

    expect(profJogadorAcima).toBeLessThan(profArvore);
    expect(profJogadorAbaixo).toBeGreaterThan(profArvore);
    expect(CAMADAS_PROFUNDIDADE.PRIMEIRO_PLANO).toBeGreaterThan(profJogadorAbaixo);
  });
});
