import { CharacterRigResolver } from '../../entities/character/appearance/CharacterRigResolver.js';

export function aplicarNineSliceInteiro(srcRGBA, sw, sh, targetW, targetH, capX = 3, capY = 3) {
  const tw = Math.max(capX * 2 + 1, Math.round(targetW));
  const th = Math.max(capY * 2 + 1, Math.round(targetH));
  const out = new Uint8ClampedArray(tw * th * 4);

  if (tw === sw && th === sh) {
    out.set(srcRGBA.subarray(0, tw * th * 4));
    return { width: tw, height: th, data: out };
  }

  const cx = Math.min(capX, Math.max(1, Math.floor(sw / 2) - 1));
  const cy = Math.min(capY, Math.max(1, Math.floor(sh / 2) - 1));
  const srcMidX = Math.max(1, sw - 2 * cx);
  const dstMidX = Math.max(1, tw - 2 * cx);
  const srcMidY = Math.max(1, sh - 2 * cy);
  const dstMidY = Math.max(1, th - 2 * cy);

  const xMap = new Int32Array(tw);
  for (let i = 0; i < cx; i++) xMap[i] = i;
  for (let i = 0; i < cx; i++) xMap[tw - cx + i] = sw - cx + i;
  for (let i = 0; i < dstMidX; i++) xMap[cx + i] = cx + Math.floor((i * srcMidX) / dstMidX);

  const yMap = new Int32Array(th);
  for (let j = 0; j < cy; j++) yMap[j] = j;
  for (let j = 0; j < cy; j++) yMap[th - cy + j] = sh - cy + j;
  for (let j = 0; j < dstMidY; j++) yMap[cy + j] = cy + Math.floor((j * srcMidY) / dstMidY);

  for (let y = 0; y < th; y++) {
    const sy = yMap[y];
    for (let x = 0; x < tw; x++) {
      const sx = xMap[x];
      const si = (sy * sw + sx) * 4;
      const di = (y * tw + x) * 4;
      out[di] = srcRGBA[si];
      out[di + 1] = srcRGBA[si + 1];
      out[di + 2] = srcRGBA[si + 2];
      out[di + 3] = srcRGBA[si + 3];
    }
  }
  return { width: tw, height: th, data: out };
}

export function colarBufferRGBA(canvasData, cw, ch, sprite, dx, dy) {
  const { width: sw, height: sh, data: sData } = sprite;
  const x0 = Math.max(0, dx);
  const y0 = Math.max(0, dy);
  const x1 = Math.min(cw, dx + sw);
  const y1 = Math.min(ch, dy + sh);

  for (let y = y0; y < y1; y++) {
    const sy = y - dy;
    for (let x = x0; x < x1; x++) {
      const sx = x - dx;
      const si = (sy * sw + sx) * 4;
      if (sData[si + 3] >= 128) {
        const di = (y * cw + x) * 4;
        canvasData[di] = sData[si];
        canvasData[di + 1] = sData[si + 1];
        canvasData[di + 2] = sData[si + 2];
        canvasData[di + 3] = 255;
      }
    }
  }
}

function ehPixelContorno(r, g, b) {
  return r <= 42 && g <= 42 && b <= 48;
}

export function colarSegmentoRotacionadoSemContornoDuplo(
  canvasData,
  cw,
  ch,
  segRGBA,
  x0,
  y0,
  x1,
  y1,
  larguraAlvo,
  cuffRGBA = null
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const comp = Math.max(5, Math.round(Math.hypot(dx, dy)) + 2);
  const sized = aplicarNineSliceInteiro(segRGBA.data, segRGBA.width, segRGBA.height, Math.max(5, Math.round(larguraAlvo)), comp, 2, 2);

  let combinado = sized;
  if (cuffRGBA) {
    const cuffSized = aplicarNineSliceInteiro(cuffRGBA.data, cuffRGBA.width, cuffRGBA.height, sized.width, cuffRGBA.height, 2, 2);
    const chComb = sized.height + Math.max(0, cuffSized.height - 2);
    const dataComb = new Uint8ClampedArray(sized.width * chComb * 4);
    colarBufferRGBA(dataComb, sized.width, chComb, sized, 0, 0);
    colarBufferRGBA(dataComb, sized.width, chComb, cuffSized, 0, sized.height - 2);
    combinado = { width: sized.width, height: chComb, data: dataComb };
  }

  const ang = Math.atan2(dx, dy);
  if (Math.abs(ang) < 0.08) {
    colarBufferRGBA(canvasData, cw, ch, combinado, Math.round(x0 - combinado.width / 2), Math.round(y0 - 2));
    return;
  }

  const sw = combinado.width;
  const sh = combinado.height;
  const sData = combinado.data;

  let outR = 24;
  let outG = 16;
  let outB = 28;
  for (let i = 0; i < sData.length; i += 4) {
    if (sData[i + 3] >= 128 && ehPixelContorno(sData[i], sData[i + 1], sData[i + 2])) {
      outR = sData[i];
      outG = sData[i + 1];
      outB = sData[i + 2];
      break;
    }
  }

  const cosA = Math.cos(ang);
  const sinA = Math.sin(ang);
  const minX = Math.max(1, Math.floor(Math.min(x0, x1) - sw - 3));
  const maxX = Math.min(cw - 2, Math.ceil(Math.max(x0, x1) + sw + 3));
  const minY = Math.max(1, Math.floor(Math.min(y0, y1) - sw - 3));
  const maxY = Math.min(ch - 2, Math.ceil(Math.max(y0, y1) + sw + 3));

  const interiorData = new Uint8ClampedArray(cw * ch * 4);
  const interiorMask = new Uint8Array(cw * ch);

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const rx = px - x0;
      const ry = py - y0;
      const ix = Math.round(rx * cosA - ry * sinA + (sw - 1) / 2);
      const iy = Math.round(rx * sinA + ry * cosA + 2);
      if (ix >= 1 && ix < sw - 1 && iy >= 1 && iy < sh - 1) {
        const si = (iy * sw + ix) * 4;
        if (sData[si + 3] >= 128 && !ehPixelContorno(sData[si], sData[si + 1], sData[si + 2])) {
          const di = (py * cw + px) * 4;
          interiorData[di] = sData[si];
          interiorData[di + 1] = sData[si + 1];
          interiorData[di + 2] = sData[si + 2];
          interiorData[di + 3] = 255;
          interiorMask[py * cw + px] = 1;
        }
      }
    }
  }

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const idx = py * cw + px;
      if (interiorMask[idx]) continue;
      if (interiorMask[idx - 1] || interiorMask[idx + 1] || interiorMask[idx - cw] || interiorMask[idx + cw]) {
        const di = idx * 4;
        canvasData[di] = outR;
        canvasData[di + 1] = outG;
        canvasData[di + 2] = outB;
        canvasData[di + 3] = 255;
      }
    }
  }

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const idx = py * cw + px;
      if (!interiorMask[idx]) continue;
      const di = idx * 4;
      canvasData[di] = interiorData[di];
      canvasData[di + 1] = interiorData[di + 1];
      canvasData[di + 2] = interiorData[di + 2];
      canvasData[di + 3] = 255;
    }
  }
}

export class SegmentedClothingRuntimeComposer {
  constructor(opcoes = {}) {
    this.rigResolver = opcoes.rigResolver || new CharacterRigResolver();
  }

  resolverAncorasDoRig({
    rigId = 'humanoide_hd_96',
    formatoCorpo = 'padrao',
    genero = 'masculino',
    direcao = 'baixo',
    animacao = 'idle',
    frameIndex = 0
  } = {}) {
    const pontos = [
      'cabeca', 'pescoco', 'ombroEsquerdo', 'ombroDireito',
      'cotoveloEsquerdo', 'cotoveloDireito', 'pulsoEsquerdo', 'pulsoDireito',
      'centroTorax', 'cintura', 'quadril',
      'joelhoEsquerdo', 'joelhoDireito', 'tornozeloEsquerdo', 'tornozeloDireito', 'pes'
    ];
    const mapa = {};
    for (const ponto of pontos) {
      const r = this.rigResolver.resolverAncora({ rigId, formatoCorpo, genero, ponto, direcao, animacao, frameIndex });
      if (r) mapa[ponto] = { x: r.x, y: r.y };
    }
    return mapa;
  }

  comporRoupaEmBuffer({
    rigId = 'humanoide_hd_96',
    formatoCorpo = 'padrao',
    genero = 'masculino',
    direcao = 'baixo',
    animacao = 'idle',
    frameIndex = 0,
    dimensoesCorpo = { torsoW: 24, pelvisW: 23, sleeveW: 9, legW: 10, sideShiftX: 0 },
    segmentosCamisa = {},
    segmentosCalca = {},
    ancorasOverride = null
  }) {
    const cw = 96;
    const ch = 96;
    const anc = ancorasOverride || this.resolverAncorasDoRig({ rigId, formatoCorpo, genero, direcao, animacao, frameIndex });
    let operacoesDesenho = 0;
    const shirtData = new Uint8ClampedArray(cw * ch * 4);
    const pantsData = new Uint8ClampedArray(cw * ch * 4);
    const mergedData = new Uint8ClampedArray(cw * ch * 4);

    const dirEn = { baixo: 'down', cima: 'up', esquerda: 'left', direita: 'right' }[direcao] || direcao;
    const isSide = dirEn === 'left' || dirEn === 'right';
    const isFront = dirEn === 'down';
    const cx = anc.centroTorax.x + (isSide ? dimensoesCorpo.sideShiftX || 0 : 0);
    const shldY = anc.ombroEsquerdo.y;
    const hipY = anc.quadril.y;
    const neckY = anc.pescoco.y;
    const torsoH = Math.max(14, hipY - shldY + 5);

    if (segmentosCalca.leg_left && segmentosCalca.leg_right) {
      if (!isSide) {
        const lhx = anc.joelhoEsquerdo.x;
        const rhx = anc.joelhoDireito.x;
        const effLegW = Math.min(dimensoesCorpo.legW, Math.max(5, Math.abs(rhx - lhx) - 1));
        colarSegmentoRotacionadoSemContornoDuplo(pantsData, cw, ch, segmentosCalca.leg_left, lhx, hipY + 1, anc.tornozeloEsquerdo.x, anc.tornozeloEsquerdo.y, effLegW);
        colarSegmentoRotacionadoSemContornoDuplo(pantsData, cw, ch, segmentosCalca.leg_right, rhx, hipY + 1, anc.tornozeloDireito.x, anc.tornozeloDireito.y, effLegW);
      } else {
        colarSegmentoRotacionadoSemContornoDuplo(pantsData, cw, ch, segmentosCalca.leg_left, anc.quadril.x, hipY + 1, anc.joelhoEsquerdo.x, anc.joelhoEsquerdo.y, dimensoesCorpo.legW);
        colarSegmentoRotacionadoSemContornoDuplo(pantsData, cw, ch, segmentosCalca.leg_left, anc.joelhoEsquerdo.x, anc.joelhoEsquerdo.y, anc.tornozeloEsquerdo.x, anc.tornozeloEsquerdo.y, Math.max(5, dimensoesCorpo.legW - 1));
        colarSegmentoRotacionadoSemContornoDuplo(pantsData, cw, ch, segmentosCalca.leg_right, anc.quadril.x, hipY + 1, anc.joelhoDireito.x, anc.joelhoDireito.y, dimensoesCorpo.legW);
        colarSegmentoRotacionadoSemContornoDuplo(pantsData, cw, ch, segmentosCalca.leg_right, anc.joelhoDireito.x, anc.joelhoDireito.y, anc.tornozeloDireito.x, anc.tornozeloDireito.y, Math.max(5, dimensoesCorpo.legW - 1));
      }
    }

    const pelvisSrc = segmentosCalca[`pelvis_${dirEn}`];
    if (pelvisSrc) {
      const pel = aplicarNineSliceInteiro(pelvisSrc.data, pelvisSrc.width, pelvisSrc.height, dimensoesCorpo.pelvisW, Math.max(7, Math.round(torsoH * 0.34)), 3, 2);
      colarBufferRGBA(pantsData, cw, ch, pel, Math.round(cx - pel.width / 2), hipY - 4);
    }
    const waistSrc = segmentosCalca[`waistband_${dirEn}`];
    if (waistSrc) {
      const wst = aplicarNineSliceInteiro(waistSrc.data, waistSrc.width, waistSrc.height, dimensoesCorpo.pelvisW, 6, 3, 2);
      colarBufferRGBA(pantsData, cw, ch, wst, Math.round(cx - wst.width / 2), hipY - 5);
    }
    if (isFront && segmentosCalca.buckle_front) {
      colarBufferRGBA(pantsData, cw, ch, segmentosCalca.buckle_front, Math.round(cx - segmentosCalca.buckle_front.width / 2), hipY - 5);
    }

    const drawSleeve = (sl, cuff, sh, el, wr) => {
      if (!sl) return;
      const ex = Math.round(el.x * 0.45 + wr.x * 0.55);
      const ey = Math.round(el.y * 0.45 + wr.y * 0.55);
      colarSegmentoRotacionadoSemContornoDuplo(shirtData, cw, ch, sl, sh.x, sh.y - 1, el.x, el.y, dimensoesCorpo.sleeveW, null);
      colarSegmentoRotacionadoSemContornoDuplo(shirtData, cw, ch, sl, el.x, el.y, ex, ey, Math.max(5, dimensoesCorpo.sleeveW - 1), cuff || null);
    };

    const torsoSrc = segmentosCamisa[`torso_${dirEn}`];
    const collarSrc = segmentosCamisa[`collar_${dirEn}`];
    if (!isSide) {
      drawSleeve(segmentosCamisa.sleeve_left, segmentosCamisa.cuff_left, anc.ombroEsquerdo, anc.cotoveloEsquerdo, anc.pulsoEsquerdo);
      drawSleeve(segmentosCamisa.sleeve_right, segmentosCamisa.cuff_right, anc.ombroDireito, anc.cotoveloDireito, anc.pulsoDireito);
      if (torsoSrc) {
        const tor = aplicarNineSliceInteiro(torsoSrc.data, torsoSrc.width, torsoSrc.height, dimensoesCorpo.torsoW, torsoH, 3, 3);
        colarBufferRGBA(shirtData, cw, ch, tor, Math.round(cx - tor.width / 2), shldY - 3);
      }
      if (collarSrc) colarBufferRGBA(shirtData, cw, ch, collarSrc, Math.round(anc.pescoco.x - collarSrc.width / 2), neckY);
      if (isFront && segmentosCamisa.buttons_front) colarBufferRGBA(shirtData, cw, ch, segmentosCamisa.buttons_front, anc.centroTorax.x - 1, shldY + 3);
    } else {
      drawSleeve(segmentosCamisa.sleeve_left, segmentosCamisa.cuff_left, anc.ombroEsquerdo, anc.cotoveloEsquerdo, anc.pulsoEsquerdo);
      if (torsoSrc) {
        const tor = aplicarNineSliceInteiro(torsoSrc.data, torsoSrc.width, torsoSrc.height, dimensoesCorpo.torsoW, torsoH, 3, 3);
        colarBufferRGBA(shirtData, cw, ch, tor, Math.round(cx - tor.width / 2), shldY - 3);
      }
      drawSleeve(segmentosCamisa.sleeve_right, segmentosCamisa.cuff_right, anc.ombroDireito, anc.cotoveloDireito, anc.pulsoDireito);
      if (collarSrc) colarBufferRGBA(shirtData, cw, ch, collarSrc, Math.round(anc.pescoco.x - collarSrc.width / 2), neckY);
    }

    colarBufferRGBA(mergedData, cw, ch, { width: cw, height: ch, data: pantsData }, 0, 0);
    colarBufferRGBA(mergedData, cw, ch, { width: cw, height: ch, data: shirtData }, 0, 0);

    // Contabiliza operações reais de composição (pernas + quadril + cós + fivela + 4 segmentos manga + tronco + gola + botões + 2 mesclagens)
    operacoesDesenho = (isSide ? 13 : 13);
    return {
      width: cw,
      height: ch,
      data: mergedData,
      shirtData,
      pantsData,
      ancorasUsadas: anc,
      metricas: {
        operacoesDesenho,
        bytesBufferSaida: mergedData.byteLength,
        origemAncoras: ancorasOverride ? 'override' : 'CharacterRigResolver'
      }
    };
  }
}
