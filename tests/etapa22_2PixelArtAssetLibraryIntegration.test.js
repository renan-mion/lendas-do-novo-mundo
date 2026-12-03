import { describe, it, expect, beforeEach, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assetManifest from '../src/data/assets/asset_manifest.json';
import { AssetPathResolver } from '../src/rendering/assets/AssetPathResolver.js';
import { AssetRegistry, STATUS_ARTE } from '../src/rendering/assets/AssetRegistry.js';
import { AssetManifestValidator } from '../src/rendering/assets/AssetManifestValidator.js';
import { AssetManager } from '../src/rendering/assets/AssetManager.js';
import { resolverPerfilDesempenho } from '../src/rendering/assets/PerformanceBudgetProfile.js';
import { AssetGalleryController } from '../src/ui/dev/AssetGalleryController.js';

const SETE_REVISAO_MANUAL = [
  'palm_tree_01',
  'bush_leafy_large_01',
  'rock_with_bush_01',
  'wall_stone_block_01',
  'hay_bale_01',
  'dock_wood_01',
  'boat_rowboat_01'
];

/**
 * Lê cabeçalho binário PNG (assinatura + chunk IHDR + busca por tRNS) sem dependências externas.
 */
function inspecionarHeaderPng(caminhoAbsoluto) {
  const buf = readFileSync(caminhoAbsoluto);
  const assinaturaValida =
    buf.length >= 26 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;

  const largura = buf.readUInt32BE(16);
  const altura = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  // Color Type 4 (Grayscale+Alpha) ou 6 (Truecolor+Alpha / RGBA), ou chunk tRNS
  const possuiAlpha = colorType === 6 || colorType === 4 || buf.includes(Buffer.from('tRNS'));

  return { assinaturaValida, largura, altura, bitDepth, colorType, possuiAlpha };
}

function criarSceneMock({ arquivosExistentes = new Set() } = {}) {
  const texturas = new Set();
  const animacoes = new Map();
  const listeners = { loaderror: [], complete: [] };
  const fila = [];

  return {
    texturas,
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

describe('Etapa 22.2 — Integração da Biblioteca de Assets Pixel Art (121 PNGs + Galeria Dev)', () => {
  const pathResolver = new AssetPathResolver();
  const validator = new AssetManifestValidator(pathResolver);
  const registry = new AssetRegistry(pathResolver);
  registry.carregarManifesto(assetManifest);
  const biblioteca = registry.listarPorBiblioteca('lendas-assets-v1');

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1 e 2. Todos os 121 PNGs existem fisicamente em public/assets/ e estão registrados no manifesto sem duplicidade', () => {
    const validacao = validator.validarManifesto(assetManifest);
    expect(validacao.valido).toBe(true);
    expect(validacao.erros).toEqual([]);

    expect(biblioteca).toHaveLength(121);
    expect(registry.listarTodos().length).toBe(153); // 32 da Etapa 22.1 + 121 da Etapa 22.2

    // Contagem exata por categoria da biblioteca externa
    expect(registry.listarPorCategoriaBiblioteca('terrain', 'lendas-assets-v1')).toHaveLength(25);
    expect(registry.listarPorCategoriaBiblioteca('vegetation', 'lendas-assets-v1')).toHaveLength(44);
    expect(registry.listarPorCategoriaBiblioteca('objects', 'lendas-assets-v1')).toHaveLength(33);
    expect(registry.listarPorCategoriaBiblioteca('nature', 'lendas-assets-v1')).toHaveLength(9);
    expect(registry.listarPorCategoriaBiblioteca('nautical', 'lendas-assets-v1')).toHaveLength(6);
    expect(registry.listarPorCategoriaBiblioteca('buildings', 'lendas-assets-v1')).toHaveLength(4);

    // Todos os 121 arquivos existem fisicamente em public/assets/
    for (const reg of biblioteca) {
      const fisico = resolve(process.cwd(), pathResolver.resolverCaminhoFisicoPublic(reg.caminho));
      expect(existsSync(fisico), `Arquivo ausente: ${fisico}`).toBe(true);
    }

    // Sem IDs duplicados em todo o manifesto
    const ids = registry.listarTodos().map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('3 e 9. Todos os 121 caminhos resolvem corretamente nos ambientes Web, Electron (desktop) e Capacitor (mobile)', () => {
    for (const reg of biblioteca) {
      const check = pathResolver.validarCaminhoDeclarado(reg.caminho);
      expect(check.valido).toBe(true);
      expect(reg.caminho.startsWith('assets/')).toBe(true);
      expect(reg.caminho.startsWith('/')).toBe(false);

      const webPath = pathResolver.resolverParaLoader(reg.caminho, 'web');
      const desktopPath = pathResolver.resolverParaLoader(reg.caminho, 'desktop');
      const mobilePath = pathResolver.resolverParaLoader(reg.caminho, 'mobile');

      expect(webPath).toBe(reg.caminho);
      expect(desktopPath).toBe(reg.caminho);
      expect(mobilePath).toBe(reg.caminho);
    }
  });

  it('4 e 5. Dimensões reais dos 121 PNGs coincidem com os metadados e todos preservam canal alpha (RGBA)', () => {
    for (const reg of biblioteca) {
      const fisico = resolve(process.cwd(), pathResolver.resolverCaminhoFisicoPublic(reg.caminho));
      const infoPng = inspecionarHeaderPng(fisico);

      expect(infoPng.assinaturaValida, `Assinatura PNG inválida: ${reg.id}`).toBe(true);
      expect(infoPng.largura, `Largura divergente em ${reg.id}`).toBe(reg.dimensoes.largura);
      expect(infoPng.altura, `Altura divergente em ${reg.id}`).toBe(reg.dimensoes.altura);
      expect(infoPng.possuiAlpha, `Canal alpha ausente em ${reg.id}`).toBe(true);
      expect(reg.transparencia).toBe(true);
    }

    // Verifica preservação de formatos não-quadrados / alongados e dimensões grandes (sem forçar 32x32)
    const shoreStrip = registry.obter('water_shore_strip_01');
    expect(shoreStrip.tipoAsset).toBe('tile_transition');
    expect(shoreStrip.dimensoes.altura).toBeGreaterThan(shoreStrip.dimensoes.largura * 1.9);

    const sandShore = registry.obter('transition_sand_water_shore_01');
    expect(sandShore.tipoAsset).toBe('tile_transition');
    expect(sandShore.dimensoes.altura).toBeGreaterThan(sandShore.dimensoes.largura * 3);

    const houseBlue = registry.obter('house_blue_roof_01');
    expect(houseBlue.dimensoes.largura).toBe(307);
    expect(houseBlue.dimensoes.altura).toBe(308);
  });

  it('6. Os 7 assets originalmente sinalizados estão rastreados (3 corrigidos na Etapa 22.3 + 4 em revisão manual)', () => {
    const revisao = registry.listarParaRevisaoManual('lendas-assets-v1');
    expect(revisao).toHaveLength(4);
    for (const idEsp of SETE_REVISAO_MANUAL) {
      const item = registry.obter(idEsp);
      expect(item).not.toBeNull();
      expect(item.auditoria?.etapa).toBe('22.3');
      expect(item.notasRevisao.length).toBeGreaterThan(10);
    }
  });

  it('7 e 8. AssetManager respeita carregamento sob demanda (não carrega os 121 no boot), orçamento Android e mantém registros anteriores', async () => {
    const todosIdsBib = new Set(biblioteca.map((b) => b.id));
    const sceneMock = criarSceneMock({ arquivosExistentes: todosIdsBib });
    const mobilePlatform = { isMobile: () => true, isDesktop: () => false };
    const perfilMobile = resolverPerfilDesempenho(mobilePlatform);

    const manager = new AssetManager(sceneMock, null, {}, {
      platformManager: mobilePlatform,
      perfilDesempenho: perfilMobile
    });

    // Boot carrega somente recursos críticos (NENHUM dos 121 sprites sob demanda deve ser carregado no boot)
    await manager.carregarManifesto(assetManifest, { somenteCriticos: true });
    expect(manager.estaCarregado('tileset_tropical_hd')).toBe(true);
    expect(manager.estaCarregado('protagonista_foosha_hd')).toBe(true);
    expect(manager.estaCarregado('grass_plain_01')).toBe(false);
    expect(manager.estaCarregado('house_blue_roof_01')).toBe(false);

    // Registros anteriores da Etapa 22.1 preservados
    expect(manager.registry.possui('edificio_taverna_foosha')).toBe(true);
    expect(manager.registry.possui('decor_barril')).toBe(true);
    expect(manager.registry.possui('arvore_tropical_grande')).toBe(true);

    // Carrega sob demanda apenas construções da biblioteca
    await manager.carregarPorBiblioteca('lendas-assets-v1', { categoriaBiblioteca: 'buildings' });
    expect(manager.ehAssetDefinitivo('house_blue_roof_01')).toBe(true);
    expect(manager.ehAssetDefinitivo('windmill_01')).toBe(true);
    expect(manager.ehPlaceholder('house_blue_roof_01')).toBe(false);
    expect(manager.obterStatusRecurso('house_blue_roof_01')).toBe(STATUS_ARTE.DEFINITIVO);
    expect(manager.estaCarregado('grass_plain_01')).toBe(false);

    // Carregando toda a biblioteca em perfil Android, o orçamento de cache não-crítico limita o total retido em memória
    await manager.carregarPorBiblioteca('lendas-assets-v1');
    const naoCriticosRetidos = [...manager.carregados].filter((k) => {
      const r = manager.registry.obter(k);
      return !r || r.carregamento !== 'critico';
    });
    expect(naoCriticosRetidos.length).toBeLessThanOrEqual(perfilMobile.maxTexturasCacheNaoCriticas);
  });

  it('10. Galeria de Visualização em Modo Dev exibe os 121 assets separados por tipo/categoria, zoom, transparência e sinaliza os 7 de revisão manual', () => {
    const devManagerMock = {
      ativo: true,
      estaPermitido: () => true,
      alternarModo: vi.fn(),
      app: {
        dataLoader: { cache: { assetManifest } },
        platformManager: { isMobile: () => false, isDesktop: () => false }
      }
    };

    const galeria = new AssetGalleryController(devManagerMock);
    galeria.iniciar();

    const container = document.getElementById('conteudo-dev-mode');
    galeria.renderizarEm(container, { modoAmplo: false });

    // Todos os 121 cards renderizados
    expect(container.querySelectorAll('.galeria-card').length).toBe(121);
    // Separação visual em seções (Tiles Repetíveis, Tiles de Transição, Vegetação, Objetos & Natureza, Náuticos, Construções)
    expect(container.querySelectorAll('.galeria-secao').length).toBe(6);
    // Sinalização exata dos 4 assets ainda em revisão manual (após 3 corrigidos na Etapa 22.3)
    expect(container.querySelectorAll('.galeria-card[data-revisao-manual="true"]').length).toBe(4);

    // Filtro somente revisão manual exibe exatamente os 4 restantes
    container.querySelector('[data-gal-toggle-revisao]')?.click();
    expect(container.querySelectorAll('.galeria-card').length).toBe(4);

    // Volta para todos e testa filtro de categoria 'buildings' (4)
    container.querySelector('[data-gal-toggle-revisao]')?.click();
    container.querySelector('[data-gal-cat="buildings"]')?.click();
    expect(container.querySelectorAll('.galeria-card').length).toBe(4);

    // Zoom funciona (ampliar e reduzir preservando proporção)
    expect(galeria.definirZoom(200)).toBe(200);
    expect(galeria.definirZoom(50)).toBe(50);
    const dimProp = galeria.calcularDimensoesExibicao(100, 200, true);
    expect(dimProp.h).toBe(dimProp.w * 2);
  });
});
