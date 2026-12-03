import { TIPOS_TILE } from '../tiles/TileCatalog.js';

export const CHAVES_TERRENO_SEAMLESS = Object.freeze({
  GRAMA_A: 'seamless_v2_grass_a',
  GRAMA_B: 'seamless_v2_grass_b',
  TERRA: 'seamless_v2_dirt',
  AREIA_A: 'seamless_v2_sand_a',
  AREIA_B: 'seamless_v2_sand_b',
  PEDRA_PRACA: 'seamless_v2_stone',
  AGUA_RASA: 'seamless_v2_water_shallow',
  AGUA_MEDIA: 'seamless_v2_water_mid',
  AGUA_PROFUNDA: 'seamless_v2_water_deep'
});

export const FAMILIAS_TERRENO = Object.freeze({
  AGUA: 0,
  AREIA: 1,
  TERRA: 2,
  GRAMA: 3,
  PEDRA: 4
});

const BAYER4 = new Float32Array([
  0 / 16, 8 / 16, 2 / 16, 10 / 16,
  12 / 16, 4 / 16, 14 / 16, 6 / 16,
  3 / 16, 11 / 16, 1 / 16, 9 / 16,
  15 / 16, 7 / 16, 13 / 16, 5 / 16
]);

const DIRECOES_CARDEAIS = ['N', 'E', 'S', 'W'];
const CANTOS_DIAGONAIS = ['NE', 'SE', 'SW', 'NW'];

/**
 * Construtor de terrenos contínuos sem emendas e composição orgânica por chunk (Etapa 23.2.3).
 *
 * Elimina completamente o padrão em escada da grade 32x32 usando duas técnicas combinadas:
 * 1. Suavização Gaussiana separável (3 passadas nos biomas naturais: água, areia, terra natural,
 *    grama, profundidade oceânica e variações; 1 passada nas estradas/praça para preservar caminhos).
 *    Transforma diagonais de 45° em curvas amplas, suaves e contínuas.
 * 2. Domain Warping (deformação orgânica de coordenadas globais com ruído de valor 2 oitavas:
 *    enseadas suaves de ~92px + recortes naturais de ~26px + micro-rugosidade de ~14px),
 *    atenuado automaticamente em estradas/praças e 100% invariante nas fronteiras entre chunks.
 * 3. Dithering ordenado Bayer 4x4 para misturar suavemente areia clara/escura, grama A/B,
 *    gradiente de profundidade da água e transição Terra ↔ Areia sem faixas rígidas.
 */
export class SeamlessTerrainBuilder {
  constructor(scene) {
    this.scene = scene;
    this.pronto = false;
    this.paletasExtraidas = {};
    this.buffers96 = {};
    this.chunksGerados = new Set();
    this.cacheClassificacao = new WeakMap();
  }

  suportaCanvasRuntime() {
    return Boolean(
      this.scene?.textures &&
        typeof this.scene.textures.createCanvas === 'function' &&
        typeof this.scene.textures.get === 'function' &&
        typeof document !== 'undefined'
    );
  }

  invalidar() {
    this.limparChunks();
    this.pronto = false;
  }

  limparChunks() {
    if (this.scene?.textures && typeof this.scene.textures.remove === 'function') {
      for (const chave of this.chunksGerados) {
        if (this.scene.textures.exists?.(chave)) {
          this.scene.textures.remove(chave);
        }
      }
    }
    this.chunksGerados.clear();
  }

  garantirTexturas() {
    if (this.pronto) return true;
    if (!this.suportaCanvasRuntime()) return false;
    if (!this.scene.textures.exists('grass_plain_01')) return false;

    const specs = [
      { key: CHAVES_TERRENO_SEAMLESS.GRAMA_A, src: 'grass_plain_01', inset: 14, suprimirManchaEscura: true },
      { key: CHAVES_TERRENO_SEAMLESS.GRAMA_B, src: 'grass_plain_02', inset: 14, suprimirManchaEscura: true },
      { key: CHAVES_TERRENO_SEAMLESS.TERRA, src: 'dirt_plain_01', inset: 14, suprimirMatinhoVerde: true },
      { key: CHAVES_TERRENO_SEAMLESS.AREIA_A, src: 'sand_pebbles_01', inset: 14 },
      { key: CHAVES_TERRENO_SEAMLESS.AREIA_B, src: 'sand_cracked_01', inset: 14 },
      { key: CHAVES_TERRENO_SEAMLESS.PEDRA_PRACA, src: 'stone_cobble_01', inset: 10 },
      { key: CHAVES_TERRENO_SEAMLESS.AGUA_RASA, src: 'water_plain_01', inset: 14 },
      { key: CHAVES_TERRENO_SEAMLESS.AGUA_MEDIA, src: 'water_plain_03', inset: 14 },
      { key: CHAVES_TERRENO_SEAMLESS.AGUA_PROFUNDA, src: 'water_plain_04', inset: 14 }
    ];

    let gerados = 0;
    for (const sp of specs) {
      if (this.construirSuperTile96(sp)) gerados += 1;
    }

    if (gerados === 0) return false;

    this.construirTransicoesDirecionais();
    this.pronto = true;
    return true;
  }

  obterFrameMundo(tileX, tileY) {
    const gx = ((tileX % 3) + 3) % 3;
    const gy = ((tileY % 3) + 3) % 3;
    return gy * 3 + gx;
  }

  construirSuperTile96({ key, src, inset = 14, suprimirManchaEscura = false, suprimirMatinhoVerde = false }) {
    if (!this.scene.textures.exists(src)) return false;
    if (this.scene.textures.exists(key) && this.buffers96[key]) return true;

    const texSrc = this.scene.textures.get(src);
    const imgSrc = texSrc?.getSourceImage?.();
    if (!imgSrc || !imgSrc.width || !imgSrc.height) return false;

    const size = 96;
    const w = imgSrc.width;
    const h = imgSrc.height;
    const ix = Math.min(inset, Math.floor(w / 6));
    const iy = Math.min(inset, Math.floor(h / 6));
    const sw = Math.max(16, w - ix * 2);
    const sh = Math.max(16, h - iy * 2);

    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = size;
    tmpCanvas.height = size;
    const tctx = tmpCanvas.getContext('2d', { willReadFrequently: true });
    if (!tctx) return false;
    tctx.imageSmoothingEnabled = false;
    tctx.drawImage(imgSrc, ix, iy, sw, sh, 0, 0, size, size);

    const imgData = tctx.getImageData(0, 0, size, size);
    const data = imgData.data;
    const totalPx = size * size;

    if (suprimirManchaEscura) {
      let sumLum = 0;
      for (let i = 0; i < totalPx; i++) {
        const o = i * 4;
        sumLum += (data[o] + data[o + 1] + data[o + 2]) / 3;
      }
      const mediaLum = sumLum / totalPx;
      const limpos = [];
      for (let i = 0; i < totalPx; i++) {
        const o = i * 4;
        const lum = (data[o] + data[o + 1] + data[o + 2]) / 3;
        if (lum >= mediaLum - 8) {
          limpos.push([data[o], data[o + 1], data[o + 2]]);
        }
      }
      if (limpos.length > 64) {
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const o = (y * size + x) * 4;
            const lum = (data[o] + data[o + 1] + data[o + 2]) / 3;
            if (lum < mediaLum - 15) {
              const rep = limpos[(y * 73 + x * 137) % limpos.length];
              data[o] = Math.round(data[o] * 0.22 + rep[0] * 0.78);
              data[o + 1] = Math.round(data[o + 1] * 0.22 + rep[1] * 0.78);
              data[o + 2] = Math.round(data[o + 2] * 0.22 + rep[2] * 0.78);
            }
          }
        }
      }
    }

    if (suprimirMatinhoVerde) {
      const limpos = [];
      for (let i = 0; i < totalPx; i++) {
        const o = i * 4;
        if (data[o + 1] < data[o] - 18) {
          limpos.push([data[o], data[o + 1], data[o + 2]]);
        }
      }
      if (limpos.length > 64) {
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const o = (y * size + x) * 4;
            if (data[o + 1] >= data[o] - 18) {
              const rep = limpos[(y * 53 + x * 97) % limpos.length];
              data[o] = rep[0];
              data[o + 1] = rep[1];
              data[o + 2] = rep[2];
            }
          }
        }
      }
    }

    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let i = 0; i < totalPx; i++) {
      const o = i * 4;
      sr += data[o];
      sg += data[o + 1];
      sb += data[o + 2];
    }
    this.paletasExtraidas[key] = [
      Math.round(sr / totalPx),
      Math.round(sg / totalPx),
      Math.round(sb / totalPx)
    ];

    const copia = new Uint8ClampedArray(data);
    const half = size >> 1;
    const sinTab = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const s = Math.sin((Math.PI * i) / size);
      sinTab[i] = s * s;
    }

    for (let y = 0; y < size; y++) {
      const sy = (y + half) % size;
      const wy = sinTab[y];
      for (let x = 0; x < size; x++) {
        const sx = (x + half) % size;
        const w2d = wy * sinTab[x];
        const wInv = 1 - w2d;
        const o1 = (y * size + x) * 4;
        const o2 = (sy * size + sx) * 4;
        data[o1] = Math.round(copia[o1] * w2d + copia[o2] * wInv);
        data[o1 + 1] = Math.round(copia[o1 + 1] * w2d + copia[o2 + 1] * wInv);
        data[o1 + 2] = Math.round(copia[o1 + 2] * w2d + copia[o2 + 2] * wInv);
        data[o1 + 3] = 255;
      }
    }

    this.buffers96[key] = new Uint8ClampedArray(data);

    if (!this.scene.textures.exists(key)) {
      const canvasTex = this.scene.textures.createCanvas(key, size, size);
      const ctx = canvasTex.getContext();
      ctx.putImageData(imgData, 0, 0);
      canvasTex.refresh();

      for (let gy = 0; gy < 3; gy++) {
        for (let gx = 0; gx < 3; gx++) {
          canvasTex.add(gy * 3 + gx, 0, gx * 32, gy * 32, 32, 32);
        }
      }
    }

    return true;
  }

  /**
   * Passada de filtro Gaussiano separável 5-tap ([1, 4, 6, 4, 1] / 16) sobre uma grade Float32.
   * Suaviza contornos em escada da grade lógica em curvas orgânicas contínuas em < 0.3ms.
   */
  aplicarBlurGaussiano(campo, largura, altura, passadas = 2) {
    let atual = new Float32Array(campo);
    const tmp = new Float32Array(largura * altura);
    const prox = new Float32Array(largura * altura);
    const maxX = largura - 1;
    const maxY = altura - 1;

    for (let p = 0; p < passadas; p++) {
      // Horizontal
      for (let y = 0; y < altura; y++) {
        const row = y * largura;
        for (let x = 0; x < largura; x++) {
          const xm2 = x >= 2 ? x - 2 : 0;
          const xm1 = x >= 1 ? x - 1 : 0;
          const xp1 = x < maxX ? x + 1 : maxX;
          const xp2 = x + 2 <= maxX ? x + 2 : maxX;
          tmp[row + x] =
            (atual[row + xm2] +
              atual[row + xm1] * 4 +
              atual[row + x] * 6 +
              atual[row + xp1] * 4 +
              atual[row + xp2]) *
            0.0625;
        }
      }
      // Vertical
      for (let y = 0; y < altura; y++) {
        const ym2 = (y >= 2 ? y - 2 : 0) * largura;
        const ym1 = (y >= 1 ? y - 1 : 0) * largura;
        const y0 = y * largura;
        const yp1 = (y < maxY ? y + 1 : maxY) * largura;
        const yp2 = (y + 2 <= maxY ? y + 2 : maxY) * largura;
        for (let x = 0; x < largura; x++) {
          prox[y0 + x] =
            (tmp[ym2 + x] +
              tmp[ym1 + x] * 4 +
              tmp[y0 + x] * 6 +
              tmp[yp1 + x] * 4 +
              tmp[yp2 + x]) *
            0.0625;
        }
      }
      atual.set(prox);
    }

    return atual;
  }

  /**
   * Ruído de valor 2D determinístico em coordenadas globais (retorna [-1, +1]),
   * usado para Domain Warping suave e 100% invariante entre fronteiras de chunks.
   */
  ruidoValor2D(x, y, invEscala, sal) {
    const sx = x * invEscala;
    const sy = y * invEscala;
    const ix = Math.floor(sx);
    const iy = Math.floor(sy);
    const fx = sx - ix;
    const fy = sy - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);

    const h00 = this.hashSinalizado(ix, iy, sal);
    const h10 = this.hashSinalizado(ix + 1, iy, sal);
    const h01 = this.hashSinalizado(ix, iy + 1, sal);
    const h11 = this.hashSinalizado(ix + 1, iy + 1, sal);

    return (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
  }

  hashSinalizado(ix, iy, sal) {
    let h =
      (Math.imul(ix | 0, 374761393) +
        Math.imul(iy | 0, 668265263) +
        Math.imul(sal | 0, 1442695041)) |
      0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return ((h >>> 0) / 2147483648) - 1;
  }

  /**
   * Pré-classifica e suaviza (Gaussian blur) os campos contínuos de terreno do mapa inteiro.
   */
  classificarTerrenoMapa(mapaDados) {
    if (!mapaDados?.camadas?.terreno) return null;
    if (this.cacheClassificacao.has(mapaDados)) {
      return this.cacheClassificacao.get(mapaDados);
    }

    const terreno = mapaDados.camadas.terreno;
    const largura = mapaDados.largura || terreno[0]?.length || 120;
    const altura = mapaDados.altura || terreno.length || 120;
    const total = largura * altura;
    const zonasPraca = mapaDados.composicaoVisual?.zonasPracaPedra || [];

    const rawAgua = new Float32Array(total);
    const rawAreia = new Float32Array(total);
    const rawTerraNat = new Float32Array(total);
    const rawTerraEstrada = new Float32Array(total);
    const rawGrama = new Float32Array(total);
    const rawPedra = new Float32Array(total);
    const rawEstradaMask = new Float32Array(total);
    const rawWdepth = new Float32Array(total);
    const rawSubvar = new Float32Array(total);

    const emPraca = (x, y) => {
      for (const z of zonasPraca) {
        if (x >= z.xMin && x <= z.xMax && y >= z.yMin && y <= z.yMax) return true;
      }
      return false;
    };

    for (let y = 0; y < altura; y++) {
      const row = terreno[y];
      for (let x = 0; x < largura; x++) {
        let t = row?.[x] ?? TIPOS_TILE.GRAMA;
        if (t === TIPOS_TILE.PONTE) t = TIPOS_TILE.ESTRADA;
        else if (t === TIPOS_TILE.ESCADA) t = TIPOS_TILE.GRAMA;

        const idx = y * largura + x;
        if (t === TIPOS_TILE.AGUA_PROFUNDA || t === TIPOS_TILE.AGUA_RASA) {
          rawAgua[idx] = 1;
          if (t === TIPOS_TILE.AGUA_RASA) {
            rawWdepth[idx] = 0.25;
          } else {
            let pertoRasa = false;
            for (let dy = -2; dy <= 2 && !pertoRasa; dy++) {
              const ry = terreno[y + dy];
              if (!ry) continue;
              for (let dx = -2; dx <= 2; dx++) {
                const v = ry[x + dx];
                if (v === TIPOS_TILE.AGUA_RASA || v === TIPOS_TILE.PRAIA) {
                  pertoRasa = true;
                  break;
                }
              }
            }
            rawWdepth[idx] = pertoRasa ? 0.62 : 1.0;
          }
        } else if (t === TIPOS_TILE.AREIA || t === TIPOS_TILE.PRAIA) {
          rawAreia[idx] = 1;
          rawSubvar[idx] = t === TIPOS_TILE.PRAIA ? 1.0 : 0.0;
        } else if (t === TIPOS_TILE.TERRA) {
          rawTerraNat[idx] = 1;
        } else if (t === TIPOS_TILE.ESTRADA && !emPraca(x, y)) {
          rawTerraEstrada[idx] = 1;
          rawEstradaMask[idx] = 1;
        } else if (t === TIPOS_TILE.ESTRADA) {
          rawPedra[idx] = 1;
          rawEstradaMask[idx] = 1;
        } else {
          rawGrama[idx] = 1;
          rawSubvar[idx] = t === TIPOS_TILE.GRAMA_VARIACAO || t === TIPOS_TILE.FLORES ? 1.0 : 0.0;
        }
      }
    }

    // 3 passadas Gaussianas nos biomas naturais eliminam 100% do padrão em escada;
    // 1 passada nas estradas e praça mantém caminhos legíveis com bordas suaves.
    const smoothW0 = this.aplicarBlurGaussiano(rawAgua, largura, altura, 3);
    const smoothW1 = this.aplicarBlurGaussiano(rawAreia, largura, altura, 3);
    const smoothTerraNat = this.aplicarBlurGaussiano(rawTerraNat, largura, altura, 3);
    const smoothTerraEst = this.aplicarBlurGaussiano(rawTerraEstrada, largura, altura, 1);
    const smoothW2 = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      smoothW2[i] = smoothTerraNat[i] + smoothTerraEst[i] * 1.18;
    }
    const smoothW3 = this.aplicarBlurGaussiano(rawGrama, largura, altura, 3);
    const smoothW4Raw = this.aplicarBlurGaussiano(rawPedra, largura, altura, 1);
    const smoothW4 = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      smoothW4[i] = smoothW4Raw[i] * 1.18;
    }

    const smoothRoad = this.aplicarBlurGaussiano(rawEstradaMask, largura, altura, 1);
    const smoothWd = this.aplicarBlurGaussiano(rawWdepth, largura, altura, 3);
    const smoothSv = this.aplicarBlurGaussiano(rawSubvar, largura, altura, 3);

    const res = {
      largura,
      altura,
      smoothW0,
      smoothW1,
      smoothW2,
      smoothW3,
      smoothW4,
      smoothRoad,
      smoothWd,
      smoothSv
    };
    this.cacheClassificacao.set(mapaDados, res);
    return res;
  }

  /**
   * Amostragem contínua com Domain Warping (2 oitavas de ruído de valor) sobre os campos
   * Gaussianos suavizados, gerando curvas amplas, orgânicas e irregulares sem degraus 32x32.
   */
  amostrarTexelMundo(cls, wx, wy) {
    const {
      largura,
      altura,
      smoothW0,
      smoothW1,
      smoothW2,
      smoothW3,
      smoothW4,
      smoothRoad,
      smoothWd,
      smoothSv
    } = cls;

    const maxIx = largura - 2;
    const maxIy = altura - 2;

    // 1. Atenuação suave do warping em estradas/praça para manter caminhos e portas íntegros
    const fx0 = wx * 0.03125 - 0.5;
    const fy0 = wy * 0.03125 - 0.5;
    const ix0 = Math.max(0, Math.min(maxIx, Math.floor(fx0)));
    const iy0 = Math.max(0, Math.min(maxIy, Math.floor(fy0)));
    const ux0 = Math.max(0, Math.min(1, fx0 - ix0));
    const uy0 = Math.max(0, Math.min(1, fy0 - iy0));
    const rIdx0 = iy0 * largura + ix0;
    const roadVal =
      (smoothRoad[rIdx0] * (1 - ux0) + smoothRoad[rIdx0 + 1] * ux0) * (1 - uy0) +
      (smoothRoad[rIdx0 + largura] * (1 - ux0) + smoothRoad[rIdx0 + largura + 1] * ux0) * uy0;
    const roadAtt = Math.max(0.24, Math.min(1, 1 - roadVal * 0.74));

    // 2. Domain Warping 2 oitavas em coordenadas globais (enseadas amplas + curvas irregulares)
    const warpX =
      (this.ruidoValor2D(wx, wy, 1 / 92, 101) * 19.5 +
        this.ruidoValor2D(wx, wy, 1 / 26, 211) * 6.5) *
      roadAtt;
    const warpY =
      (this.ruidoValor2D(wx, wy, 1 / 92, 307) * 19.5 +
        this.ruidoValor2D(wx, wy, 1 / 26, 409) * 6.5) *
      roadAtt;

    const fx = (wx + warpX) * 0.03125 - 0.5;
    const fy = (wy + warpY) * 0.03125 - 0.5;
    const ix = Math.max(0, Math.min(maxIx, Math.floor(fx)));
    const iy = Math.max(0, Math.min(maxIy, Math.floor(fy)));
    const ux = Math.max(0, Math.min(1, fx - ix));
    const uy = Math.max(0, Math.min(1, fy - iy));

    const w00 = (1 - ux) * (1 - uy);
    const w10 = ux * (1 - uy);
    const w01 = (1 - ux) * uy;
    const w11 = ux * uy;

    const i00 = iy * largura + ix;
    const i10 = i00 + 1;
    const i01 = i00 + largura;
    const i11 = i01 + 1;

    // Micro-rugosidade de borda pixel-art (~14px)
    const micro = this.ruidoValor2D(wx, wy, 1 / 14, 521) * 0.055;

    const fw0 = smoothW0[i00] * w00 + smoothW0[i10] * w10 + smoothW0[i01] * w01 + smoothW0[i11] * w11;
    const fw1 = smoothW1[i00] * w00 + smoothW1[i10] * w10 + smoothW1[i01] * w01 + smoothW1[i11] * w11;
    const fw2 = smoothW2[i00] * w00 + smoothW2[i10] * w10 + smoothW2[i01] * w01 + smoothW2[i11] * w11;
    const fw3 = smoothW3[i00] * w00 + smoothW3[i10] * w10 + smoothW3[i01] * w01 + smoothW3[i11] * w11;
    const fw4 = smoothW4[i00] * w00 + smoothW4[i10] * w10 + smoothW4[i01] * w01 + smoothW4[i11] * w11;

    const s0 = fw0 + micro;
    const s1 = fw1 - micro * 0.7;
    const s2 = fw2;
    const s3 = fw3 + micro * 0.85;
    const s4 = fw4;

    let winner = 0;
    let best = s0;
    let second = 1;
    let secScore = -2;

    const avaliar = (id, sc) => {
      if (sc > best) {
        second = winner;
        secScore = best;
        winner = id;
        best = sc;
      } else if (sc > secScore) {
        second = id;
        secScore = sc;
      }
    };
    avaliar(1, s1);
    avaliar(2, s2);
    avaliar(3, s3);
    avaliar(4, s4);

    const delta = best - secScore;
    const sv = smoothSv[i00] * w00 + smoothSv[i10] * w10 + smoothSv[i01] * w01 + smoothSv[i11] * w11;

    // Profundidade oceânica com leve warp extra para correntes marítimas fluidas
    const fxW = (wx + warpX * 1.15) * 0.03125 - 0.5;
    const fyW = (wy + warpY * 1.15) * 0.03125 - 0.5;
    const ixW = Math.max(0, Math.min(maxIx, Math.floor(fxW)));
    const iyW = Math.max(0, Math.min(maxIy, Math.floor(fyW)));
    const uxW = Math.max(0, Math.min(1, fxW - ixW));
    const uyW = Math.max(0, Math.min(1, fyW - iyW));
    const wIdx = iyW * largura + ixW;
    const wd =
      (smoothWd[wIdx] * (1 - uxW) + smoothWd[wIdx + 1] * uxW) * (1 - uyW) +
      (smoothWd[wIdx + largura] * (1 - uxW) + smoothWd[wIdx + largura + 1] * uxW) * uyW +
      micro * 0.6;

    return {
      winner,
      second,
      delta,
      fwAgua: fw0,
      fwTerraTotal: fw1 + fw2 + fw3 + fw4,
      wd,
      sv,
      micro
    };
  }

  /**
   * Gera (ou reutiliza do cache) uma textura Canvas única para o terreno orgânico de um chunk
   * em resolução 2x2 pixel-art (256x256 para 16x16 tiles, renderizada em 512x512).
   */
  gerarOuObterChunkTerreno(mapaDados, inicioX, inicioY, fimX, fimY) {
    if (!this.pronto || !this.suportaCanvasRuntime()) return null;
    if (!this.buffers96[CHAVES_TERRENO_SEAMLESS.GRAMA_A]) return null;

    const tam = mapaDados.tamanhoTile || 32;
    const cols = fimX - inicioX + 1;
    const rows = fimY - inicioY + 1;
    if (cols <= 0 || rows <= 0) return null;

    const chave = `chunk_terrain_v3_${mapaDados.id || 'mapa'}_${inicioX}_${inicioY}_${fimX}_${fimY}`;
    const worldWidth = cols * tam;
    const worldHeight = rows * tam;
    const worldCenterX = inicioX * tam + worldWidth / 2;
    const worldCenterY = inicioY * tam + worldHeight / 2;

    if (this.scene.textures.exists(chave)) {
      return { key: chave, worldCenterX, worldCenterY, worldWidth, worldHeight };
    }

    const cls = this.classificarTerrenoMapa(mapaDados);
    if (!cls) return null;

    const texW = cols * 16;
    const texH = rows * 16;
    const canvasTex = this.scene.textures.createCanvas(chave, texW, texH);
    const ctx = canvasTex.getContext();
    const imgData = ctx.createImageData(texW, texH);
    const out = imgData.data;

    const bufGrassA = this.buffers96[CHAVES_TERRENO_SEAMLESS.GRAMA_A];
    const bufGrassB = this.buffers96[CHAVES_TERRENO_SEAMLESS.GRAMA_B] || bufGrassA;
    const bufDirt = this.buffers96[CHAVES_TERRENO_SEAMLESS.TERRA] || bufGrassA;
    const bufSandA = this.buffers96[CHAVES_TERRENO_SEAMLESS.AREIA_A] || bufDirt;
    const bufSandB = this.buffers96[CHAVES_TERRENO_SEAMLESS.AREIA_B] || bufSandA;
    const bufStone = this.buffers96[CHAVES_TERRENO_SEAMLESS.PEDRA_PRACA] || bufDirt;
    const bufWaterS = this.buffers96[CHAVES_TERRENO_SEAMLESS.AGUA_RASA] || bufGrassA;
    const bufWaterM = this.buffers96[CHAVES_TERRENO_SEAMLESS.AGUA_MEDIA] || bufWaterS;
    const bufWaterD = this.buffers96[CHAVES_TERRENO_SEAMLESS.AGUA_PROFUNDA] || bufWaterM;

    const baseWorldX = inicioX * tam;
    const baseWorldY = inicioY * tam;

    for (let ty = 0; ty < texH; ty++) {
      const wy = baseWorldY + ty * 2 + 1;
      const sy96 = ((wy | 0) % 96 + 96) % 96;
      const rowOff96 = sy96 * 96;
      const rowOut = ty * texW;
      const bayerRow = (((wy >> 1) & 3) << 2);

      for (let tx = 0; tx < texW; tx++) {
        const wx = baseWorldX + tx * 2 + 1;
        const sx96 = ((wx | 0) % 96 + 96) % 96;
        const srcIdx = (rowOff96 + sx96) * 4;
        const dstIdx = (rowOut + tx) * 4;
        const bayer = BAYER4[bayerRow + ((wx >> 1) & 3)];

        const m = this.amostrarTexelMundo(cls, wx, wy);
        let buf = bufGrassA;

        if (m.winner === FAMILIAS_TERRENO.AGUA) {
          const tSM = Math.max(0, Math.min(1, (m.wd - 0.34) / 0.14));
          const tMD = Math.max(0, Math.min(1, (m.wd - 0.64) / 0.16));
          buf = tMD > bayer ? bufWaterD : tSM > bayer ? bufWaterM : bufWaterS;
        } else if (m.winner === FAMILIAS_TERRENO.AREIA) {
          const tSB = Math.max(0, Math.min(1, (m.sv - 0.25) * 2));
          buf = tSB > bayer ? bufSandB : bufSandA;
        } else if (m.winner === FAMILIAS_TERRENO.TERRA) {
          if (
            m.second === FAMILIAS_TERRENO.AREIA &&
            m.delta < 0.075 &&
            (1 - m.delta / 0.075) * 0.65 > bayer
          ) {
            buf = bufSandA;
          } else {
            buf = bufDirt;
          }
        } else if (m.winner === FAMILIAS_TERRENO.GRAMA) {
          const tGB = Math.max(0, Math.min(1, (m.sv - 0.25) * 2));
          buf = tGB > bayer ? bufGrassB : bufGrassA;
        } else {
          buf = bufStone;
        }

        let r = buf[srcIdx];
        let g = buf[srcIdx + 1];
        let b = buf[srcIdx + 2];

        // Acentos nítidos em pixel-art acompanhando exatamente a curva orgânica suavizada
        if (m.winner === FAMILIAS_TERRENO.AGUA && m.fwTerraTotal > 0.10) {
          if (m.fwTerraTotal > 0.14 && m.delta < 0.055) {
            r = 232;
            g = 249;
            b = 255;
          } else if (m.delta >= 0.055 && m.delta < 0.125 && m.micro > -0.015) {
            r = Math.round(r * 0.5 + 150 * 0.5);
            g = Math.round(g * 0.5 + 232 * 0.5);
            b = Math.round(b * 0.5 + 250 * 0.5);
          }
        } else if (m.winner === FAMILIAS_TERRENO.AREIA && m.fwAgua > 0.18 && m.delta < 0.11) {
          r = Math.round(r * 0.88);
          g = Math.round(g * 0.88);
          b = Math.round(b * 0.88);
        } else if (
          m.winner === FAMILIAS_TERRENO.GRAMA &&
          m.second !== FAMILIAS_TERRENO.AGUA &&
          m.delta < 0.062
        ) {
          r = Math.max(0, r - 18);
          g = Math.max(0, g - 26);
          b = Math.max(0, b - 8);
        } else if (
          (m.winner === FAMILIAS_TERRENO.AREIA || m.winner === FAMILIAS_TERRENO.TERRA) &&
          m.second === FAMILIAS_TERRENO.GRAMA &&
          m.delta < 0.048
        ) {
          r = Math.round(r * 0.89);
          g = Math.round(g * 0.89);
          b = Math.round(b * 0.89);
        } else if (m.winner === FAMILIAS_TERRENO.PEDRA && m.delta < 0.06) {
          r = Math.round(r * 0.87);
          g = Math.round(g * 0.87);
          b = Math.round(b * 0.87);
        }

        out[dstIdx] = r;
        out[dstIdx + 1] = g;
        out[dstIdx + 2] = b;
        out[dstIdx + 3] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    canvasTex.refresh();
    this.chunksGerados.add(chave);

    return { key: chave, worldCenterX, worldCenterY, worldWidth, worldHeight };
  }

  construirTransicoesDirecionais() {
    const corGrama = this.paletasExtraidas[CHAVES_TERRENO_SEAMLESS.GRAMA_A] || [84, 178, 46];
    const corGramaEscura = [
      Math.max(0, corGrama[0] - 28),
      Math.max(0, corGrama[1] - 38),
      Math.max(0, corGrama[2] - 12)
    ];
    const corAreia = this.paletasExtraidas[CHAVES_TERRENO_SEAMLESS.AREIA_A] || [236, 194, 108];
    const corAreiaMolhada = [
      Math.max(0, corAreia[0] - 26),
      Math.max(0, corAreia[1] - 24),
      Math.max(0, corAreia[2] - 12)
    ];
    const corAguaRasa = this.paletasExtraidas[CHAVES_TERRENO_SEAMLESS.AGUA_RASA] || [14, 174, 218];

    this.gerarFamiliaBorda('edge_v2_grass', corGrama, corGramaEscura, { tipo: 'vegetal' });
    this.gerarFamiliaBorda('edge_v2_shore', corAreia, corAreiaMolhada, {
      tipo: 'costa',
      corEspuma: [224, 246, 255]
    });
    this.gerarFamiliaBorda('edge_v2_shallow', corAguaRasa, corAguaRasa, { tipo: 'agua_suave' });
  }

  gerarFamiliaBorda(prefixo, corBase, corBorda, opcoes = {}) {
    const tam = 32;
    const rgbStr = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

    for (const dir of DIRECOES_CARDEAIS) {
      const chave = `${prefixo}_${dir}`;
      if (this.scene.textures.exists(chave)) continue;
      const canvasTex = this.scene.textures.createCanvas(chave, tam, tam);
      const ctx = canvasTex.getContext();
      ctx.clearRect(0, 0, tam, tam);

      for (let i = 0; i < tam; i += 2) {
        const onda = Math.round(Math.sin(i * 0.42 + (dir.charCodeAt(0) % 5)) * 2 + Math.cos(i * 0.85) * 1);
        const prof = opcoes.tipo === 'agua_suave' ? 10 + onda : 6 + onda;

        if (opcoes.tipo === 'agua_suave') {
          for (let d = 0; d < prof; d += 2) {
            const alpha = Math.max(0.08, 0.72 * (1 - d / prof));
            ctx.fillStyle = rgbStr(corBase, alpha);
            this.pintarPixelOrientado(ctx, dir, i, d, 2, 2, tam);
          }
        } else if (opcoes.tipo === 'costa') {
          ctx.fillStyle = rgbStr(corBase, 0.96);
          this.pintarPixelOrientado(ctx, dir, i, 0, 2, Math.max(2, prof - 3), tam);
          ctx.fillStyle = rgbStr(corBorda, 0.88);
          this.pintarPixelOrientado(ctx, dir, i, Math.max(2, prof - 3), 2, 2, tam);
          if (opcoes.corEspuma) {
            ctx.fillStyle = rgbStr(opcoes.corEspuma, 0.84);
            this.pintarPixelOrientado(ctx, dir, i, Math.max(4, prof - 1), 2, 2, tam);
            if (i % 6 === 0) {
              ctx.fillStyle = rgbStr(opcoes.corEspuma, 0.45);
              this.pintarPixelOrientado(ctx, dir, i, prof + 2, 2, 2, tam);
            }
          }
        } else {
          ctx.fillStyle = rgbStr(corBase, 0.98);
          this.pintarPixelOrientado(ctx, dir, i, 0, 2, Math.max(2, prof - 2), tam);
          ctx.fillStyle = rgbStr(corBorda, 0.82);
          this.pintarPixelOrientado(ctx, dir, i, Math.max(2, prof - 2), 2, 2, tam);
          ctx.fillStyle = 'rgba(15,23,42,0.14)';
          this.pintarPixelOrientado(ctx, dir, i, prof, 2, 1, tam);
        }
      }
      canvasTex.refresh();
    }

    for (const canto of CANTOS_DIAGONAIS) {
      const chave = `${prefixo}_${canto}`;
      if (this.scene.textures.exists(chave)) continue;
      const canvasTex = this.scene.textures.createCanvas(chave, tam, tam);
      const ctx = canvasTex.getContext();
      ctx.clearRect(0, 0, tam, tam);

      const cx = canto.includes('E') ? tam : 0;
      const cy = canto.includes('S') ? tam : 0;
      const raio = opcoes.tipo === 'agua_suave' ? 11 : 8;

      for (let y = 0; y < tam; y += 2) {
        for (let x = 0; x < tam; x += 2) {
          const dist = Math.hypot(x + 1 - cx, y + 1 - cy);
          if (dist <= raio) {
            if (opcoes.tipo === 'agua_suave') {
              ctx.fillStyle = rgbStr(corBase, Math.max(0.08, 0.65 * (1 - dist / raio)));
            } else if (opcoes.tipo === 'costa') {
              ctx.fillStyle =
                dist > raio - 2
                  ? rgbStr(opcoes.corEspuma || [224, 246, 255], 0.78)
                  : dist > raio - 4
                  ? rgbStr(corBorda, 0.88)
                  : rgbStr(corBase, 0.95);
            } else {
              ctx.fillStyle = dist > raio - 2 ? rgbStr(corBorda, 0.8) : rgbStr(corBase, 0.96);
            }
            ctx.fillRect(x, y, 2, 2);
          }
        }
      }
      canvasTex.refresh();
    }
  }

  pintarPixelOrientado(ctx, dir, aoLongo, profundidade, larg, esp, tam) {
    if (dir === 'N') ctx.fillRect(aoLongo, profundidade, larg, esp);
    else if (dir === 'S') ctx.fillRect(aoLongo, tam - profundidade - esp, larg, esp);
    else if (dir === 'W') ctx.fillRect(profundidade, aoLongo, esp, larg);
    else if (dir === 'E') ctx.fillRect(tam - profundidade - esp, aoLongo, esp, larg);
  }

  resolverChaveTerreno(tipoTile, matrizTerreno, x, y, opcoes = {}) {
    if (!this.pronto) return null;

    if (tipoTile === TIPOS_TILE.GRAMA) return CHAVES_TERRENO_SEAMLESS.GRAMA_A;
    if (tipoTile === TIPOS_TILE.GRAMA_VARIACAO || tipoTile === TIPOS_TILE.FLORES) {
      return CHAVES_TERRENO_SEAMLESS.GRAMA_B;
    }
    if (tipoTile === TIPOS_TILE.TERRA) return CHAVES_TERRENO_SEAMLESS.TERRA;
    if (tipoTile === TIPOS_TILE.ESTRADA) {
      return opcoes.naPracaPedra ? CHAVES_TERRENO_SEAMLESS.PEDRA_PRACA : CHAVES_TERRENO_SEAMLESS.TERRA;
    }
    if (tipoTile === TIPOS_TILE.AREIA) return CHAVES_TERRENO_SEAMLESS.AREIA_A;
    if (tipoTile === TIPOS_TILE.PRAIA) return CHAVES_TERRENO_SEAMLESS.AREIA_B;
    if (tipoTile === TIPOS_TILE.AGUA_RASA) return CHAVES_TERRENO_SEAMLESS.AGUA_RASA;

    if (tipoTile === TIPOS_TILE.AGUA_PROFUNDA) {
      let pertoRasa = false;
      for (let dy = -2; dy <= 2 && !pertoRasa; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const v = matrizTerreno?.[y + dy]?.[x + dx];
          if (v === TIPOS_TILE.AGUA_RASA || v === TIPOS_TILE.PRAIA) {
            pertoRasa = true;
            break;
          }
        }
      }
      return pertoRasa ? CHAVES_TERRENO_SEAMLESS.AGUA_MEDIA : CHAVES_TERRENO_SEAMLESS.AGUA_PROFUNDA;
    }

    return null;
  }

  resolverOverlaysBorda(matrizTerreno, x, y) {
    if (!this.pronto || !Array.isArray(matrizTerreno)) return [];
    const atual = matrizTerreno[y]?.[x];
    if (atual === undefined) return [];

    const ehGrama = (t) => t === TIPOS_TILE.GRAMA || t === TIPOS_TILE.GRAMA_VARIACAO || t === TIPOS_TILE.FLORES;
    const ehAreia = (t) => t === TIPOS_TILE.AREIA || t === TIPOS_TILE.PRAIA;
    const ehTerraOuEstrada = (t) => t === TIPOS_TILE.TERRA || t === TIPOS_TILE.ESTRADA;

    let prefixo = null;
    let predVizinho = null;

    if (ehTerraOuEstrada(atual) || ehAreia(atual)) {
      prefixo = 'edge_v2_grass';
      predVizinho = ehGrama;
    } else if (atual === TIPOS_TILE.AGUA_RASA) {
      prefixo = 'edge_v2_shore';
      predVizinho = ehAreia;
    } else if (atual === TIPOS_TILE.AGUA_PROFUNDA) {
      prefixo = 'edge_v2_shallow';
      predVizinho = (t) => t === TIPOS_TILE.AGUA_RASA;
    }

    if (!prefixo || !predVizinho) return [];

    const n = predVizinho(matrizTerreno[y - 1]?.[x]);
    const e = predVizinho(matrizTerreno[y]?.[x + 1]);
    const s = predVizinho(matrizTerreno[y + 1]?.[x]);
    const w = predVizinho(matrizTerreno[y]?.[x - 1]);

    const chaves = [];
    if (n) chaves.push(`${prefixo}_N`);
    if (e) chaves.push(`${prefixo}_E`);
    if (s) chaves.push(`${prefixo}_S`);
    if (w) chaves.push(`${prefixo}_W`);

    if (!n && !e && predVizinho(matrizTerreno[y - 1]?.[x + 1])) chaves.push(`${prefixo}_NE`);
    if (!s && !e && predVizinho(matrizTerreno[y + 1]?.[x + 1])) chaves.push(`${prefixo}_SE`);
    if (!s && !w && predVizinho(matrizTerreno[y + 1]?.[x - 1])) chaves.push(`${prefixo}_SW`);
    if (!n && !w && predVizinho(matrizTerreno[y - 1]?.[x - 1])) chaves.push(`${prefixo}_NW`);

    return chaves.filter((k) => this.scene.textures.exists(k));
  }
}
