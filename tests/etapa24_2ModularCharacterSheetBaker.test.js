import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import { CharacterPartsManifestValidator } from '../src/entities/character/appearance/CharacterPartsManifestValidator.js';
import {
  STATUS_DISPONIBILIDADE_ASSET,
  validarEstruturaContrato
} from '../src/entities/character/appearance/CharacterAppearanceContract.js';
import { CharacterSheetLRUCache } from '../src/rendering/animation/CharacterSheetLRUCache.js';
import { CharacterPartAssetLoader } from '../src/rendering/animation/CharacterPartAssetLoader.js';
import {
  ModularCharacterSheetBaker,
  CODIGOS_DIAGNOSTICO_BAKER
} from '../src/rendering/animation/ModularCharacterSheetBaker.js';
import { ProceduralTextureFactory } from '../src/rendering/assets/ProceduralTextureFactory.js';
import { AssetManager } from '../src/rendering/assets/AssetManager.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import realPartsManifest from '../src/data/character/character_parts_manifest.json';

/**
 * Superfície RGBA real em software (sem depender de node-canvas nem de PNGs externos)
 * para executar testes genuínos de composição pixel-a-pixel com transparência alfa,
 * clipping por frame, ordenação direcional de camadas, âncoras, recoloração e espelhamento.
 */
function criarSurfaceSoftwareRGBA(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  const stack = [];
  let state = { tx: 0, ty: 0, sx: 1, sy: 1, clip: null };
  let pendingRect = null;

  const parseFillStyle = (style) => {
    if (typeof style !== 'string') return [0, 0, 0, 255];
    const mRgba = style.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
    if (mRgba) {
      return [
        Number(mRgba[1]),
        Number(mRgba[2]),
        Number(mRgba[3]),
        Math.round((mRgba[4] !== undefined ? Number(mRgba[4]) : 1) * 255)
      ];
    }
    const hex = style.replace('#', '');
    if (hex.length === 6) {
      const n = Number.parseInt(hex, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
    }
    return [0, 0, 0, 255];
  };

  const blendPixel = (x, y, sr, sg, sb, sa) => {
    if (sa <= 0) return;
    const rx = Math.round(x);
    const ry = Math.round(y);
    if (rx < 0 || ry < 0 || rx >= width || ry >= height) return;
    if (state.clip) {
      const c = state.clip;
      if (rx < c.x || ry < c.y || rx >= c.x + c.w || ry >= c.y + c.h) return;
    }
    const idx = (ry * width + rx) * 4;
    if (sa >= 255 || data[idx + 3] === 0) {
      data[idx] = sr;
      data[idx + 1] = sg;
      data[idx + 2] = sb;
      data[idx + 3] = sa;
      return;
    }
    const af = sa / 255;
    const ab = data[idx + 3] / 255;
    const ao = af + ab * (1 - af);
    data[idx] = Math.round((sr * af + data[idx] * ab * (1 - af)) / ao);
    data[idx + 1] = Math.round((sg * af + data[idx + 1] * ab * (1 - af)) / ao);
    data[idx + 2] = Math.round((sb * af + data[idx + 2] * ab * (1 - af)) / ao);
    data[idx + 3] = Math.round(ao * 255);
  };

  const ctx = {
    fillStyle: '#000000',
    imageSmoothingEnabled: false,
    clearRect(x, y, w, h) {
      for (let py = Math.max(0, y); py < Math.min(height, y + h); py++) {
        for (let px = Math.max(0, x); px < Math.min(width, x + w); px++) {
          const idx = (py * width + px) * 4;
          data[idx] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
          data[idx + 3] = 0;
        }
      }
    },
    save() {
      stack.push({ ...state, clip: state.clip ? { ...state.clip } : null });
    },
    restore() {
      if (stack.length > 0) state = stack.pop();
    },
    translate(tx, ty) {
      state.tx += tx * state.sx;
      state.ty += ty * state.sy;
    },
    scale(sx, sy) {
      state.sx *= sx;
      state.sy *= sy;
    },
    beginPath() {
      pendingRect = null;
    },
    rect(x, y, w, h) {
      pendingRect = { x, y, w, h };
    },
    clip() {
      if (pendingRect) state.clip = { ...pendingRect };
    },
    fillRect(x, y, w, h) {
      const [r, g, b, a] = parseFillStyle(this.fillStyle);
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          blendPixel(state.tx + (x + px) * state.sx, state.ty + (y + py) * state.sy, r, g, b, a);
        }
      }
    },
    getImageData(x, y, w, h) {
      const out = new Uint8ClampedArray(w * h * 4);
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          const sx = x + px;
          const sy = y + py;
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
          const si = (sy * width + sx) * 4;
          const di = (py * w + px) * 4;
          out[di] = data[si];
          out[di + 1] = data[si + 1];
          out[di + 2] = data[si + 2];
          out[di + 3] = data[si + 3];
        }
      }
      return { width: w, height: h, data: out };
    },
    putImageData(imgData, dx, dy) {
      for (let py = 0; py < imgData.height; py++) {
        for (let px = 0; px < imgData.width; px++) {
          const tx = dx + px;
          const ty = dy + py;
          if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
          const si = (py * imgData.width + px) * 4;
          const di = (ty * width + tx) * 4;
          data[di] = imgData.data[si];
          data[di + 1] = imgData.data[si + 1];
          data[di + 2] = imgData.data[si + 2];
          data[di + 3] = imgData.data[si + 3];
        }
      }
    },
    drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh) {
      const srcData = src?._rgbaData;
      const srcW = src?.width || 0;
      const srcH = src?.height || 0;
      if (!srcData || srcW <= 0 || srcH <= 0) return;

      for (let py = 0; py < dh; py++) {
        const syInt = Math.floor(sy + (py / Math.max(1, dh)) * sh);
        if (syInt < 0 || syInt >= srcH) continue;
        for (let px = 0; px < dw; px++) {
          const sxInt = Math.floor(sx + (px / Math.max(1, dw)) * sw);
          if (sxInt < 0 || sxInt >= srcW) continue;
          const si = (syInt * srcW + sxInt) * 4;
          const a = srcData[si + 3];
          if (a === 0) continue;
          // Calcula destino aplicando translação e escala (suporta flipX com sx=-1)
          const rawX = state.tx + (dx + px) * state.sx;
          const outX = state.sx < 0 ? rawX - 1 : rawX;
          const outY = state.ty + (dy + py) * state.sy;
          blendPixel(outX, outY, srcData[si], srcData[si + 1], srcData[si + 2], a);
        }
      }
    }
  };

  return {
    width,
    height,
    _rgbaData: data,
    getContext: () => ctx,
    lerPixel(x, y) {
      const idx = (y * width + x) * 4;
      return [data[idx], data[idx + 1], data[idx + 2], data[idx + 3]];
    }
  };
}

/**
 * Cria uma imagem de teste RGBA pequena e controlada com um retângulo opaco colorido
 * cercado por pixels totalmente transparentes (alpha = 0).
 */
function criarImagemTesteRGBA(width, height, retangulos = []) {
  const surf = criarSurfaceSoftwareRGBA(width, height);
  const ctx = surf.getContext('2d');
  for (const r of retangulos) {
    ctx.fillStyle = r.cor;
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
  return surf;
}

function criarScenePhaserMock() {
  const texturas = new Map();
  const framesPorChave = new Map();
  const shutdownListeners = [];

  return {
    texturas,
    framesPorChave,
    events: {
      once: vi.fn((ev, fn) => {
        if (ev === 'shutdown') shutdownListeners.push(fn);
      })
    },
    dispararShutdown() {
      for (const fn of shutdownListeners.splice(0, shutdownListeners.length)) fn();
    },
    textures: {
      exists: (k) => texturas.has(k),
      get: (k) => texturas.get(k) || null,
      remove: vi.fn((k) => {
        texturas.delete(k);
        framesPorChave.delete(k);
      }),
      addCanvas: vi.fn((k, canvas) => {
        const listaFrames = [];
        framesPorChave.set(k, listaFrames);
        const texObj = {
          key: k,
          canvas,
          getSourceImage: () => canvas,
          add: vi.fn((idx, srcIdx, x, y, w, h) => {
            listaFrames.push({ idx, x, y, w, h });
          })
        };
        texturas.set(k, texObj);
        return texObj;
      })
    }
  };
}

function criarManifestoDeTeste(statusOverrides = {}) {
  const clone = structuredClone(realPartsManifest);
  for (const p of clone.pecas) {
    if (statusOverrides[p.id]) {
      Object.assign(p, statusOverrides[p.id]);
    }
  }
  return new CharacterPartsManifestValidator(clone);
}

describe('Etapa 24.2 — ModularCharacterSheetBaker, Composição Real, Cache LRU e Fallback Procedural', () => {
  let appearanceManager;

  beforeEach(() => {
    appearanceManager = new AppearanceManager();
  });

  it('1, 4, 5, 6, 7 e 8. Composição visual REAL pixel-a-pixel com peças disponíveis: transparência, ordem das 19 camadas, ordenação por direção, âncoras e sincronização de frames', async () => {
    // Imagens de teste pequenas e controladas (todas com fundo alpha=0):
    // - body_padrao (64x64): bloco branco-cinza central [28..35, 30..45] (recolorível para pele!)
    // - cape_manto_justica (64x64): bloco AZUL [28..35, 30..45] na camada `backGear`
    // - wpn_espada_cutelo (64x64): bloco VERMELHO [28..35, 30..45] na camada `weaponFront`
    // - olhos_determinados (12x8): bloco VERDE [2..9, 2..5] na camada `eyes` (oculto em `cima`!)
    // - acc_chapeu_palha (16x8): bloco AMARELO [0..15, 0..7] na camada `headgear` (acompanha bobbing -1px no passo!)
    const imagens = {
      'assets/sprites/characters/bodies/body_padrao_move.png': criarImagemTesteRGBA(64, 64, [
        { x: 28, y: 30, w: 8, h: 16, cor: '#cccccc' }
      ]),
      'assets/sprites/characters/clothing/outerwear/cape_manto_justica_move.png': criarImagemTesteRGBA(64, 64, [
        { x: 28, y: 30, w: 8, h: 16, cor: '#0000ff' }
      ]),
      'assets/sprites/characters/weapons/wpn_espada_cutelo_action.png': criarImagemTesteRGBA(64, 64, [
        { x: 28, y: 30, w: 8, h: 16, cor: '#ff0000' }
      ]),
      'assets/sprites/characters/faces/olhos_determinados_4dir.png': criarImagemTesteRGBA(12, 8, [
        { x: 2, y: 2, w: 8, h: 4, cor: '#00ff00' }
      ]),
      'assets/sprites/characters/accessories/acc_chapeu_palha_4dir.png': criarImagemTesteRGBA(16, 8, [
        { x: 0, y: 0, w: 16, h: 8, cor: '#ffff00' }
      ])
    };

    const manifestTeste = criarManifestoDeTeste({
      body_padrao: {
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        caminho: 'assets/sprites/characters/bodies/body_padrao_move.png',
        recolorivel: false // cor exata #cccccc para testar ordem de pixel deterministicamente
      },
      cape_manto_justica: {
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        caminho: 'assets/sprites/characters/clothing/outerwear/cape_manto_justica_move.png',
        recolorivel: false
      },
      wpn_espada_cutelo: {
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        caminho: 'assets/sprites/characters/weapons/wpn_espada_cutelo_action.png',
        recolorivel: false
      },
      olhos_determinados: {
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        caminho: 'assets/sprites/characters/faces/olhos_determinados_4dir.png',
        dimensoes: { frameWidth: 12, frameHeight: 8 },
        ancoras: { origemX: 0.5, origemY: 0.5, pontoAncora: 'olhos' },
        recolorivel: false
      },
      acc_chapeu_palha: {
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        caminho: 'assets/sprites/characters/accessories/acc_chapeu_palha_4dir.png',
        dimensoes: { frameWidth: 16, frameHeight: 8 },
        ancoras: { origemX: 0.5, origemY: 0.5, pontoAncora: 'chapeu' },
        recolorivel: false
      }
    });

    const scene = criarScenePhaserMock();
    const baker = new ModularCharacterSheetBaker({
      scene,
      appearanceManager,
      manifestValidator: manifestTeste,
      canvasFactory: (w, h) => criarSurfaceSoftwareRGBA(w, h),
      carregarImagemFn: async (caminho) => imagens[caminho] || null
    });

    const aparencia = appearanceManager.construirAparencia('humano', {
      corPeleId: 'pele_clara_pessego',
      vestimentas: { cape: { id: 'cape_manto_justica', cor: '#f8fafc' } },
      acessoriosEEquipamentos: {
        weapons: { maoPrincipal: { id: 'wpn_espada_cutelo' } }
      }
    });

    const res = await baker.comporSpritesheet(aparencia, {
      animacao: 'walk',
      framesPorDirecao: 3,
      direcoes: ['baixo', 'cima', 'esquerda', 'direita']
    });

    expect(res.ok).toBe(true);
    expect(res.origem).toBe('modular');
    expect(res.usouFallbackProcedural).toBe(false);
    expect(res.registradoNoPhaser).toBe(true);
    expect(res.larguraSheet).toBe(64 * 3);
    expect(res.alturaSheet).toBe(64 * 4);
    expect(scene.framesPorChave.get(res.chaveTextura)).toHaveLength(12);

    // 4. Preservação de transparência alfa nos cantos vazios do frame
    expect(res.canvas.lerPixel(0, 0)).toEqual([0, 0, 0, 0]);
    expect(res.canvas.lerPixel(63, 63)).toEqual([0, 0, 0, 0]);

    // 5 e 6. Ordenação específica por direção:
    // Em `baixo` (linha 0, y=0..63): `weaponFront` (vermelho) fica À FRENTE de `body` e `backGear`!
    expect(res.canvas.lerPixel(32, 36)).toEqual([255, 0, 0, 255]);
    // Em `baixo`: `eyes` (verde) desenhado na âncora `olhos` (x=32, y=24)
    expect(res.canvas.lerPixel(32, 24)).toEqual([0, 255, 0, 255]);

    // Em `cima` (linha 1, y=64..127): `backGear` (capa AZUL) fica À FRENTE de `body` e `weaponFront`!
    // Nota: em `cima`, a âncora `costas` tem offset +1y (y=36+1), então (32, 64+37) deve ser AZUL!
    expect(res.canvas.lerPixel(32, 64 + 37)).toEqual([0, 0, 255, 255]);
    // Em `cima`, `eyes` NÃO é desenhado (pixel na linha dos olhos deve permanecer transparente!)
    expect(res.canvas.lerPixel(32, 64 + 24)).toEqual([0, 0, 0, 0]);

    // 7 e 8. Âncoras e sincronização de frames no walk:
    // Em `baixo`, frame 0 (idle): chapéu (amarelo) centrado em y=14 -> cobre y=10..17 (y=9 é transparente)
    expect(res.canvas.lerPixel(32, 10)).toEqual([255, 255, 0, 255]);
    expect(res.canvas.lerPixel(32, 9)).toEqual([0, 0, 0, 0]);
    // Em `baixo`, frame 1 (passo, col 1 -> x=64+32): chapéu sobe -1px pelo offset de caminhada -> cobre y=9..16!
    expect(res.canvas.lerPixel(64 + 32, 9)).toEqual([255, 255, 0, 255]);

    // Ordem registrada em mapaFrames confirma sincronização de camadas entre frames
    const camadasBaixo = res.mapaFrames.baixo[0].camadasDesenhadas.map((c) => c.camada);
    const camadasCima = res.mapaFrames.cima[0].camadasDesenhadas.map((c) => c.camada);
    expect(camadasBaixo.indexOf('backGear')).toBeLessThan(camadasBaixo.indexOf('body'));
    expect(camadasBaixo.indexOf('weaponFront')).toBeGreaterThan(camadasBaixo.indexOf('body'));
    expect(camadasCima.indexOf('weaponFront')).toBeLessThan(camadasCima.indexOf('body'));
    expect(camadasCima.indexOf('backGear')).toBeGreaterThan(camadasCima.indexOf('body'));
  });

  it('2 e 9. Composição com peças PLANEJADAS (manifesto real da Etapa 24.1): não tenta carregar PNG inexistente e aciona fallback procedural com diagnóstico', async () => {
    const scene = criarScenePhaserMock();
    const proceduralFactory = new ProceduralTextureFactory(scene, {}, appearanceManager);
    const spyProcedural = vi.spyOn(proceduralFactory, 'gerarSpritesheetPersonagem');
    const spyLoader = vi.fn();

    // Usa o manifesto REAL (60 peças todas em 'planejado' com caminho: null)
    const baker = new ModularCharacterSheetBaker({
      scene,
      appearanceManager,
      proceduralFactory,
      carregarImagemFn: spyLoader
    });

    const ap = appearanceManager.criarAparenciaPadrao('humano');
    const res = await baker.comporSpritesheet(ap, { chaveTextura: 'heroi_planejado' });

    // NUNCA tentou fazer requisição de arquivo para peças planejadas!
    expect(spyLoader).not.toHaveBeenCalled();
    expect(res.ok).toBe(true);
    expect(res.origem).toBe('fallback_procedural');
    expect(res.usouFallbackProcedural).toBe(true);
    expect(spyProcedural).toHaveBeenCalledTimes(1);
    expect(scene.textures.exists('heroi_planejado')).toBe(true);
    expect(res.diagnosticos.some((d) => d.codigo === CODIGOS_DIAGNOSTICO_BAKER.ASSET_PLANEJADO)).toBe(true);
    expect(res.diagnosticos.some((d) => d.codigo === CODIGOS_DIAGNOSTICO_BAKER.FALLBACK_PROCEDURAL_UTILIZADO)).toBe(true);

    // Confirma que o manifesto real continua intacto (zero peças marcadas falsamente como disponíveis)
    expect(realPartsManifest.pecas.every((p) => p.statusDisponibilidade === 'planejado' && p.caminho === null)).toBe(true);
  });

  it('3 e 17. Peças AUSENTES e falhas de carregamento: registra diagnóstico sem interromper a composição das demais camadas disponíveis', async () => {
    const bus = new EventBus();
    const eventosAusente = [];
    bus.on(EVENTOS_JOGO.ASSET_AUSENTE, (e) => eventosAusente.push(e));

    const manifestParcial = criarManifestoDeTeste({
      body_padrao: {
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        caminho: 'assets/sprites/characters/bodies/body_ok.png'
      },
      cabelo_curto: {
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.AUSENTE,
        caminho: 'assets/sprites/characters/hair/cabelo_sumido.png'
      },
      top_camisa_pirata: {
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        caminho: 'assets/sprites/characters/clothing/tops/top_erro_rede.png'
      }
    });

    const baker = new ModularCharacterSheetBaker({
      scene: criarScenePhaserMock(),
      bus,
      appearanceManager,
      manifestValidator: manifestParcial,
      canvasFactory: (w, h) => criarSurfaceSoftwareRGBA(w, h),
      carregarImagemFn: async (caminho) => {
        if (caminho.includes('body_ok.png')) {
          return criarImagemTesteRGBA(64, 64, [{ x: 28, y: 30, w: 8, h: 16, cor: '#cccccc' }]);
        }
        throw new Error('HTTP 404 simulado');
      }
    });

    const ap = appearanceManager.criarAparenciaPadrao('humano');
    const res = await baker.comporSpritesheet(ap, { direcoes: ['baixo'], framesPorDirecao: 1 });

    // A composição NÃO foi interrompida pela peça ausente nem pela falha de rede do top!
    expect(res.ok).toBe(true);
    expect(res.origem).toBe('modular');
    expect(res.resumoAssets.disponiveis).toContain('body_padrao');
    expect(res.resumoAssets.ausentes).toContain('cabelo_curto');
    expect(res.resumoAssets.ausentes).toContain('top_camisa_pirata');
    expect(res.diagnosticos.some((d) => d.codigo === CODIGOS_DIAGNOSTICO_BAKER.ARQUIVO_AUSENTE)).toBe(true);
    expect(res.diagnosticos.some((d) => d.codigo === CODIGOS_DIAGNOSTICO_BAKER.FALHA_CARREGAMENTO)).toBe(true);
    expect(eventosAusente.length).toBeGreaterThanOrEqual(1);
  });

  it('10, 11, 12, 13, 14 e 15. Cache LRU: chave determinística, reutilização, zero duplicação de texturas, invalidação, limite de memória e proteção contra destruição em uso', async () => {
    const manifestDisp = criarManifestoDeTeste({
      body_padrao: {
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        caminho: 'assets/sprites/characters/bodies/body_ok.png'
      }
    });

    const scene = criarScenePhaserMock();
    const bodyImg = criarImagemTesteRGBA(64, 64, [{ x: 28, y: 30, w: 8, h: 16, cor: '#cccccc' }]);
    const loaderSpy = vi.fn(async () => bodyImg);

    // Cada sheet 64x64 (1 dir x 1 frame) = 16.384 bytes -> maxBytes = 34.000 cabe no máximo 2 entradas!
    const baker = new ModularCharacterSheetBaker({
      scene,
      appearanceManager,
      manifestValidator: manifestDisp,
      maxEntradasCache: 4,
      maxBytesCache: 34000,
      canvasFactory: (w, h) => criarSurfaceSoftwareRGBA(w, h),
      carregarImagemFn: loaderSpy
    });

    const ap1 = appearanceManager.construirAparencia('humano', { corPeleId: 'pele_clara_porcelana' });
    const ap1Clone = appearanceManager.construirAparencia('humano', { corPeleId: 'pele_clara_porcelana' });
    const ap2 = appearanceManager.construirAparencia('humano', { corPeleId: 'pele_bronzeada' });
    const ap3 = appearanceManager.construirAparencia('humano', { corPeleId: 'pele_retinta' });

    // 10. Chave determinística idêntica para mesma aparência e diferente para aparências distintas
    expect(baker.calcularChaveCache(ap1)).toBe(baker.calcularChaveCache(ap1Clone));
    expect(baker.calcularChaveCache(ap1)).not.toBe(baker.calcularChaveCache(ap2));

    // 11 e 12. Reutilização do cache e zero duplicação de textura no Phaser
    const r1 = await baker.comporSpritesheet(ap1, { direcoes: ['baixo'], framesPorDirecao: 1, reterNoCache: true });
    const r1Repetido = await baker.comporSpritesheet(ap1Clone, { direcoes: ['baixo'], framesPorDirecao: 1 });
    expect(r1.doCache).toBe(false);
    expect(r1Repetido.doCache).toBe(true);
    expect(r1Repetido.chaveTextura).toBe(r1.chaveTextura);
    expect(scene.textures.addCanvas).toHaveBeenCalledTimes(1);

    // 14 e 15. Limite de memória LRU remove `ap2` (não retida), mas PROTEGE `ap1` que está em uso ativo!
    const r2 = await baker.comporSpritesheet(ap2, { direcoes: ['baixo'], framesPorDirecao: 1, reterNoCache: false });
    expect(baker.obterMetricasCache().totalEntradas).toBe(2);

    const r3 = await baker.comporSpritesheet(ap3, { direcoes: ['baixo'], framesPorDirecao: 1, reterNoCache: false });
    expect(baker.cache.possui(r1.chaveCache)).toBe(true);  // protegida por refsAtivas === 1!
    expect(baker.cache.possui(r2.chaveCache)).toBe(false); // despejada pelo limite de memória!
    expect(baker.cache.possui(r3.chaveCache)).toBe(true);
    expect(scene.textures.remove).toHaveBeenCalledWith(r2.chaveTextura);
    expect(scene.textures.remove).not.toHaveBeenCalledWith(r1.chaveTextura);

    // 13. Invalidação explícita bloqueada enquanto retida; liberada após shutdown da cena / release
    expect(baker.invalidarCache(r1.chaveCache)).toBe(false);
    scene.dispararShutdown();
    expect(baker.cache.estaEmUso(r1.chaveCache)).toBe(false);
    expect(baker.invalidarCache(r1.chaveCache)).toBe(true);
    expect(scene.textures.remove).toHaveBeenCalledWith(r1.chaveTextura);
  });

  it('16. Compatibilidade com ambiente sem OffscreenCanvas (fallback automático para HTMLCanvasElement) e não espelhamento de peças assimétricas', async () => {
    const offscreenOriginal = globalThis.OffscreenCanvas;
    globalThis.OffscreenCanvas = undefined;

    try {
      const manifestAssimetrico = criarManifestoDeTeste({
        body_padrao: {
          statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
          caminho: 'assets/sprites/characters/bodies/body_ok.png'
        },
        marca_cicatriz_olho: {
          statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
          caminho: 'assets/sprites/characters/faces/cicatriz_esquerda.png',
          direcoesDisponiveis: ['baixo', 'esquerda'],
          permiteEspelhamento: false
        }
      });

      const baker = new ModularCharacterSheetBaker({
        scene: criarScenePhaserMock(),
        appearanceManager,
        manifestValidator: manifestAssimetrico,
        preferirOffscreenCanvas: true,
        carregarImagemFn: async () => criarImagemTesteRGBA(64, 64, [{ x: 28, y: 30, w: 8, h: 16, cor: '#cccccc' }])
      });

      const ap = appearanceManager.construirAparencia('humano', { rostoId: 'rosto_cicatriz' });
      const res = await baker.comporSpritesheet(ap, { direcoes: ['baixo', 'direita'], framesPorDirecao: 1 });

      expect(res.ok).toBe(true);
      expect(res.tipoSurface).toBe('HTMLCanvasElement');
      // Peça com permiteEspelhamento=false NÃO foi espelhada em 'direita' e gerou diagnóstico
      expect(res.diagnosticos.some((d) => d.codigo === CODIGOS_DIAGNOSTICO_BAKER.DIRECAO_INCOMPATIVEL)).toBe(true);
      const camadasDir = res.mapaFrames.direita[0].camadasDesenhadas.map((c) => c.camada);
      expect(camadasDir).not.toContain('faceMark');
    } finally {
      globalThis.OffscreenCanvas = offscreenOriginal;
    }
  });

  it('18 e 19. Compatibilidade com aparências legadas, preservação do contrato 24.1 e integração controlada com ProceduralTextureFactory e AssetManager', async () => {
    const scene = criarScenePhaserMock();
    const assetManager = new AssetManager(scene, new EventBus());
    const proceduralFactory = new ProceduralTextureFactory(scene, {}, appearanceManager);
    const baker = new ModularCharacterSheetBaker({
      scene,
      assetManager,
      appearanceManager,
      proceduralFactory
    });

    proceduralFactory.vincularBakerModular(baker);
    assetManager.vincularCharacterSheetBaker(baker);

    // Aparência estritamente legada (save v2/v3/v4)
    const aparenciaLegada = {
      corPele: '#e0ac69',
      corCabelo: '#0f172a',
      corRoupa: '#2563eb',
      corCalca: '#78350f',
      acessorio: 'bandana'
    };

    const norm = baker.prepararAparencia(aparenciaLegada, 'humano', false, []);
    expect(validarEstruturaContrato(norm).valido).toBe(true);
    expect(norm.corPeleId).toBe('pele_bronzeada');
    expect(norm.corRoupa).toBe('#2563eb');
    expect(norm.acessorio).toBe('bandana');

    // Fluxo via gancho controlado em ProceduralTextureFactory funciona e preserva fallback seguro
    const resHook = await proceduralFactory.obterOuComporSpritesheetModular(
      'npc_legado_teste',
      aparenciaLegada,
      'humano'
    );
    expect(resHook.ok).toBe(true);
    expect(resHook.usouFallbackProcedural).toBe(true);
    expect(resHook.chaveTextura).toBe('npc_legado_teste');
    expect(scene.textures.exists('npc_legado_teste')).toBe(true);

    // Troca de cena no AssetManager propaga para o Baker automaticamente
    const novaCena = criarScenePhaserMock();
    assetManager.vincularCena(novaCena);
    expect(baker.scene).toBe(novaCena);
  });
});
