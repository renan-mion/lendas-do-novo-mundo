import recolorPalettesData from '../../data/character/palettes/recolor_palettes.json';
import { CharacterSheetLRUCache } from './CharacterSheetLRUCache.js';

export const ALGORITMO_RECOLORACAO_PADRAO = 'luminance_ramp_hsl_v1';

export const REGIOES_MASCARA_RGBA = Object.freeze([
  { canalIndex: 0, canal: 'R', nome: 'regiao_primaria' },
  { canalIndex: 1, canal: 'G', nome: 'regiao_secundaria' },
  { canalIndex: 2, canal: 'B', nome: 'regiao_destaque' }
]);

export function parseHexParaRGB(hex) {
  if (typeof hex !== 'string') return null;
  const limpo = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(limpo)) return null;
  const n = Number.parseInt(limpo, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255
  };
}

export function rgbParaHex(r, g, b) {
  const cl = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${cl(r)}${cl(g)}${cl(b)}`;
}

export function rgbParaHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l };
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return { h: (h * 60) % 360, s, l };
}

export function hslParaRgb(h, s, l) {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));

  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }

  const hue2rgb = (p, q, tIn) => {
    let t = tIn;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;

  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
  };
}

function percentilOrdenado(arrOrdenado, p) {
  if (!arrOrdenado.length) return 0;
  const idx = (p / 100) * (arrOrdenado.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return arrOrdenado[lo];
  return arrOrdenado[lo] + (arrOrdenado[hi] - arrOrdenado[lo]) * (idx - lo);
}

/**
 * Motor determinístico de recoloração por paleta com preservação de sombras,
 * iluminação, volume, contornos escuros, detalhes fixos e múltiplas regiões
 * independentes usando máscaras RGBA (Etapa 24.7).
 *
 * Codificação das máscaras RGBA (mesmas dimensões e canal alfa da peça original):
 * - Canal R > 0: `regiao_primaria`
 * - Canal G > 0: `regiao_secundaria`
 * - Canal B > 0: `regiao_destaque`
 * - R=G=B=0:     região fixa (contornos, pele/cicatriz, lâmina neutra) — jamais alterada.
 */
export class PaletteRecolorEngine {
  constructor(catalogoCustom = null) {
    this.catalogo = structuredClone(catalogoCustom || recolorPalettesData);
    this.paletasPorId = new Map();
    for (const [grupo, lista] of Object.entries(this.catalogo.paletas || {})) {
      for (const pal of lista || []) {
        if (pal?.id) {
          this.paletasPorId.set(pal.id, { ...structuredClone(pal), grupo });
        }
      }
    }
  }

  obterPoliticaCategoria(categoria) {
    const pol = this.catalogo.politicaPorCategoria?.[categoria];
    return pol ? structuredClone(pol) : { recolorivel: false, modo: 'cor_fixa', permitirCorPersonalizada: false, paletaGrupo: null };
  }

  listarPaletasGrupo(grupo) {
    return structuredClone(this.catalogo.paletas?.[grupo] || []);
  }

  obterPaleta(paletaId) {
    const p = this.paletasPorId.get(paletaId);
    return p ? structuredClone(p) : null;
  }

  /**
   * Deriva deterministicamente uma rampa coerente de 3 tons (sombra, principal, iluminação)
   * a partir de uma cor hex ou de um objeto de paleta predefinida, aplicando hue-shifting
   * sutil típico de pixel art para preservar profundidade sem achatar a imagem.
   */
  derivarRampaTresTons(corOuPaleta) {
    if (!corOuPaleta) return null;

    let spec = corOuPaleta;
    if (typeof corOuPaleta === 'string') {
      const paletaCatalogada = this.obterPaleta(corOuPaleta);
      if (paletaCatalogada) {
        spec = paletaCatalogada;
      } else {
        const rgb = parseHexParaRGB(corOuPaleta);
        if (!rgb) return null;
        spec = { corPrincipal: corOuPaleta };
      }
    }

    const principalRgb = parseHexParaRGB(spec.corPrincipal || spec.hex);
    if (!principalRgb) return null;

    const sombraExplicita = spec.sombra ? parseHexParaRGB(spec.sombra) : null;
    const iluminacaoExplicita = spec.iluminacao ? parseHexParaRGB(spec.iluminacao) : null;

    if (sombraExplicita && iluminacaoExplicita) {
      return {
        sombra: sombraExplicita,
        principal: principalRgb,
        iluminacao: iluminacaoExplicita
      };
    }

    const { h, s, l } = rgbParaHsl(principalRgb.r, principalRgb.g, principalRgb.b);
    const ehQuente = h >= 20 && h <= 180;
    const hSombra = ehQuente ? h - 8 : h + 8;
    const hLuz = ehQuente ? h + 8 : h - 8;

    return {
      sombra: sombraExplicita || hslParaRgb(hSombra, Math.min(1, s * 1.12), Math.max(0.05, l * 0.52)),
      principal: principalRgb,
      iluminacao: iluminacaoExplicita || hslParaRgb(hLuz, Math.max(0, s * 0.85), Math.min(0.96, l + (1 - l) * 0.45))
    };
  }

  /**
   * Valida integridade de uma máscara RGBA contra as dimensões da imagem original.
   */
  validarMascara(larguraSrc, alturaSrc, mascara) {
    if (!mascara || !mascara.data) {
      return { valida: false, erro: 'Dados RGBA da máscara ausentes.' };
    }
    const mw = mascara.width ?? mascara.largura ?? 0;
    const mh = mascara.height ?? mascara.altura ?? 0;
    if (mw !== larguraSrc || mh !== alturaSrc) {
      return {
        valida: false,
        erro: `Dimensões da máscara (${mw}x${mh}) divergem da imagem original (${larguraSrc}x${alturaSrc}).`
      };
    }
    const esperado = larguraSrc * alturaSrc * 4;
    if (mascara.data.length < esperado) {
      return {
        valida: false,
        erro: `Buffer da máscara truncado (${mascara.data.length} bytes; esperado >= ${esperado}).`
      };
    }
    return { valida: true, erro: null };
  }

  /**
   * Aplica recoloração multi-região sobre um buffer RGBA (`Uint8ClampedArray`), retornando
   * um NOVO buffer sem jamais modificar o buffer original nem a máscara.
   */
  aplicarRecoloracaoRGBA(srcData, maskObj, largura, altura, opcoes = {}) {
    const totalBytes = largura * altura * 4;
    if (!srcData || srcData.length < totalBytes) {
      return {
        ok: false,
        erro: 'Buffer RGBA de origem inválido ou truncado.',
        data: null
      };
    }

    const checkMascara = this.validarMascara(largura, altura, maskObj);
    if (!checkMascara.valida) {
      return {
        ok: false,
        erro: checkMascara.erro,
        mascaraInvalida: true,
        data: new Uint8ClampedArray(srcData.subarray(0, totalBytes))
      };
    }

    // Normaliza mapa de cores por região: aceita `{ regiao_primaria: '#...', ... }` ou cor única `corPrincipal`
    const regioesAlvo = {};
    if (opcoes.regioesCores && typeof opcoes.regioesCores === 'object') {
      for (const [reg, val] of Object.entries(opcoes.regioesCores)) {
        const rampa = this.derivarRampaTresTons(val);
        if (rampa) regioesAlvo[reg] = rampa;
      }
    }
    if (!regioesAlvo.regiao_primaria && (opcoes.paletaId || opcoes.corPrincipal)) {
      const rampaPrim = this.derivarRampaTresTons(opcoes.paletaId || opcoes.corPrincipal);
      if (rampaPrim) regioesAlvo.regiao_primaria = rampaPrim;
    }

    const saida = new Uint8ClampedArray(srcData.subarray(0, totalBytes));
    const mData = maskObj.data;
    const totalPixels = largura * altura;
    const lumArr = new Float32Array(totalPixels);

    for (let p = 0; p < totalPixels; p++) {
      const i = p * 4;
      lumArr[p] = 0.299 * srcData[i] + 0.587 * srcData[i + 1] + 0.114 * srcData[i + 2];
    }

    let pixelsRecoloridos = 0;
    const regioesAplicadas = [];

    for (const regInfo of REGIOES_MASCARA_RGBA) {
      const rampa = regioesAlvo[regInfo.nome];
      if (!rampa) continue;

      const metaStats = opcoes.regioesMetadados?.[regInfo.nome] || null;
      let lumMin = metaStats?.lumMin;
      let lumMed = metaStats?.lumMed;
      let lumMax = metaStats?.lumMax;

      if (typeof lumMin !== 'number' || typeof lumMed !== 'number' || typeof lumMax !== 'number') {
        const lumsAtivos = [];
        for (let p = 0; p < totalPixels; p++) {
          const i = p * 4;
          if (srcData[i + 3] > 0 && mData[i + regInfo.canalIndex] > 0) {
            lumsAtivos.push(lumArr[p]);
          }
        }
        if (lumsAtivos.length === 0) continue;
        lumsAtivos.sort((a, b) => a - b);
        lumMin = percentilOrdenado(lumsAtivos, 5);
        lumMed = percentilOrdenado(lumsAtivos, 50);
        lumMax = percentilOrdenado(lumsAtivos, 95);
      }

      const denomLo = Math.max(1, lumMed - lumMin);
      const denomHi = Math.max(1, lumMax - lumMed);
      let alteradosReg = 0;

      for (let p = 0; p < totalPixels; p++) {
        const i = p * 4;
        const alpha = srcData[i + 3];
        if (alpha === 0) continue;
        const pesoRaw = mData[i + regInfo.canalIndex];
        if (pesoRaw === 0) continue;

        const w = pesoRaw / 255;
        const lv = lumArr[p];
        let tr;
        let tg;
        let tb;

        if (lv <= lumMed) {
          const t = Math.max(0, Math.min(1, (lv - lumMin) / denomLo));
          tr = rampa.sombra.r + (rampa.principal.r - rampa.sombra.r) * t;
          tg = rampa.sombra.g + (rampa.principal.g - rampa.sombra.g) * t;
          tb = rampa.sombra.b + (rampa.principal.b - rampa.sombra.b) * t;
        } else {
          const t = Math.max(0, Math.min(1, (lv - lumMed) / denomHi));
          tr = rampa.principal.r + (rampa.iluminacao.r - rampa.principal.r) * t;
          tg = rampa.principal.g + (rampa.iluminacao.g - rampa.principal.g) * t;
          tb = rampa.principal.b + (rampa.iluminacao.b - rampa.principal.b) * t;
        }

        saida[i] = Math.max(0, Math.min(255, Math.round(saida[i] * (1 - w) + tr * w)));
        saida[i + 1] = Math.max(0, Math.min(255, Math.round(saida[i + 1] * (1 - w) + tg * w)));
        saida[i + 2] = Math.max(0, Math.min(255, Math.round(saida[i + 2] * (1 - w) + tb * w)));
        saida[i + 3] = alpha;
        alteradosReg += 1;
      }

      if (alteradosReg > 0) {
        pixelsRecoloridos += alteradosReg;
        regioesAplicadas.push(regInfo.nome);
      }
    }

    return {
      ok: true,
      algoritmo: ALGORITMO_RECOLORACAO_PADRAO,
      pixelsRecoloridos,
      regioesAplicadas,
      data: saida
    };
  }

  /**
   * Gera assinatura determinística de recoloração para compor chaves do cache LRU.
   */
  gerarAssinaturaRecoloracao({
    partId = null,
    versaoAsset = 1,
    paletaId = null,
    corPrincipal = null,
    regioesCores = null
  } = {}) {
    return CharacterSheetLRUCache.gerarChaveDeterministica(
      {
        algoritmo: ALGORITMO_RECOLORACAO_PADRAO,
        partId,
        versaoAsset,
        paletaId,
        corPrincipal: corPrincipal ? String(corPrincipal).toLowerCase() : null,
        regioesCores: regioesCores || null
      },
      'recol'
    );
  }
}
