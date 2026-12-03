export const PRESETS_RESOLUCAO_DEV = Object.freeze({
  desktop_1920x1080: {
    id: 'desktop_1920x1080',
    rotulo: 'Desktop 1920×1080',
    larguraFisica: 1920,
    alturaFisica: 1080,
    largura: 1920,
    altura: 1080,
    dpr: 1,
    plataforma: 'desktop',
    temToque: false
  },
  desktop_1366x768: {
    id: 'desktop_1366x768',
    rotulo: 'Desktop 1366×768',
    larguraFisica: 1366,
    alturaFisica: 768,
    largura: 1366,
    altura: 768,
    dpr: 1,
    plataforma: 'desktop',
    temToque: false
  },
  mobile_land_2400x1080: {
    id: 'mobile_land_2400x1080',
    rotulo: 'Mobile Land 2400×1080 (20:9)',
    larguraFisica: 2400,
    alturaFisica: 1080,
    largura: 800,
    altura: 360,
    dpr: 3,
    plataforma: 'mobile',
    temToque: true
  },
  mobile_land_1920x1080: {
    id: 'mobile_land_1920x1080',
    rotulo: 'Mobile Land 1920×1080 (16:9)',
    larguraFisica: 1920,
    alturaFisica: 1080,
    largura: 768,
    altura: 432,
    dpr: 2.5,
    plataforma: 'mobile',
    temToque: true
  },
  mobile_land_1280x720: {
    id: 'mobile_land_1280x720',
    rotulo: 'Mobile Land 1280×720 (HD)',
    larguraFisica: 1280,
    alturaFisica: 720,
    largura: 640,
    altura: 360,
    dpr: 2,
    plataforma: 'mobile',
    temToque: true
  },
  mobile_port_1080x2400: {
    id: 'mobile_port_1080x2400',
    rotulo: 'Mobile Port 1080×2400 (9:20)',
    larguraFisica: 1080,
    alturaFisica: 2400,
    largura: 360,
    altura: 800,
    dpr: 3,
    plataforma: 'mobile',
    temToque: true
  },
  mobile_port_720x1280: {
    id: 'mobile_port_720x1280',
    rotulo: 'Mobile Port 720×1280 (HD)',
    larguraFisica: 720,
    alturaFisica: 1280,
    largura: 360,
    altura: 640,
    dpr: 2,
    plataforma: 'mobile',
    temToque: true
  }
});

/**
 * Calcula perfil responsivo completo (categoria, orientação, proporção, zooms de câmera,
 * dimensões proporcionais de controles touch e variáveis CSS) sem depender do DOM.
 */
export class ViewportProfileResolver {
  resolver({
    largura = 1280,
    altura = 720,
    dpr = 1,
    escalaDprMax = 2,
    plataforma = 'web',
    temToque = false,
    tecladoVirtualAberto = false,
    emTelaCheia = false,
    simulado = false,
    presetId = null
  } = {}) {
    const w = Math.max(240, Math.round(Number(largura) || 960));
    const h = Math.max(240, Math.round(Number(altura) || 540));
    const orientacao = w >= h ? 'landscape' : 'portrait';
    const proporcao = Number((w / h).toFixed(3));
    const menorLado = Math.min(w, h);
    const maiorLado = Math.max(w, h);

    // Identifica modo mobile/compacto considerando plataforma, altura útil (landscape de smartphone) e largura
    const ehMobilePlataforma = plataforma === 'mobile';
    const ehTelaCurtaLandscape = orientacao === 'landscape' && h <= 540;
    const ehTelaEstreita = w <= 900;
    const compacta = ehMobilePlataforma || ehTelaCurtaLandscape || ehTelaEstreita;

    let categoriaTela = 'desktop';
    if (compacta) {
      categoriaTela = orientacao === 'landscape' ? 'mobile_landscape' : 'mobile_portrait';
    } else if (w >= 1600) {
      categoriaTela = 'desktop_grande';
    } else if (temToque && w <= 1180) {
      categoriaTela = 'tablet';
    }

    // Zoom proporcional à tela para preservar Pixel Art nítido e ampla área visível do mapa
    let zoomExploracao = 1.5;
    let zoomInterior = 1.65;
    let zoomNavegacao = 1.5;

    if (categoriaTela === 'mobile_landscape') {
      // Em celulares 20:9 ou 16:9 na horizontal, garante visão confortável do entorno sem encolher sprites
      zoomExploracao = h <= 380 ? 1.25 : 1.35;
      zoomInterior = h <= 380 ? 1.25 : 1.4;
      zoomNavegacao = h <= 380 ? 1.2 : 1.3;
    } else if (categoriaTela === 'mobile_portrait') {
      zoomExploracao = w <= 380 ? 1.15 : 1.25;
      zoomInterior = w <= 380 ? 1.05 : 1.15;
      zoomNavegacao = 1.15;
    } else if (categoriaTela === 'desktop_grande') {
      zoomExploracao = 1.65;
      zoomInterior = 1.75;
      zoomNavegacao = 1.55;
    }

    // Dimensões proporcionais de controles touch (sempre >= 44px para conforto tátil)
    const joystickPx = Math.round(Math.max(88, Math.min(116, menorLado * 0.27)));
    const knobPx = Math.round(Math.max(38, Math.min(48, joystickPx * 0.42)));
    const touchBtnPx = Math.round(Math.max(46, Math.min(58, menorLado * 0.135)));
    const touchBtnSecPx = Math.round(Math.max(44, Math.min(48, touchBtnPx * 0.84)));
    const touchGapPx = menorLado <= 380 ? 8 : 10;

    const dprRecomendado = ehMobilePlataforma
      ? Math.min(1.5, escalaDprMax || 1.5)
      : Math.min(2, escalaDprMax || 2);

    const hudCapitaoMaxW =
      categoriaTela === 'mobile_landscape'
        ? Math.round(Math.min(215, w * 0.3))
        : categoriaTela === 'mobile_portrait'
        ? Math.round(Math.min(220, w * 0.6))
        : 310;

    const diarioMaxW =
      categoriaTela === 'mobile_landscape'
        ? Math.round(Math.min(460, w * 0.54))
        : categoriaTela === 'mobile_portrait'
        ? Math.round(Math.max(260, w - 16))
        : categoriaTela === 'desktop_grande'
        ? 920
        : 820;

    const variaveisCss = {
      '--viewport-w': `${w}px`,
      '--viewport-h': `${h}px`,
      '--menor-lado': `${menorLado}px`,
      '--maior-lado': `${maiorLado}px`,
      '--hud-capitao-max-w': `${hudCapitaoMaxW}px`,
      '--diario-max-w': `${diarioMaxW}px`,
      '--joystick-size': `${joystickPx}px`,
      '--joystick-knob-size': `${knobPx}px`,
      '--touch-btn-size': `${touchBtnPx}px`,
      '--touch-btn-sec-size': `${touchBtnSecPx}px`,
      '--touch-gap': `${touchGapPx}px`,
      '--hud-gap': compacta ? '0.35rem' : '0.65rem'
    };

    return {
      plataforma,
      largura: w,
      altura: h,
      dpr: Number(dpr) || 1,
      proporcao,
      orientacao,
      categoriaTela,
      compacta,
      ehMobileUi: compacta,
      exibirControlesTouch: Boolean(ehMobilePlataforma || temToque || compacta),
      tecladoVirtualAberto: Boolean(tecladoVirtualAberto),
      emTelaCheia: Boolean(emTelaCheia),
      simulado: Boolean(simulado),
      presetId,
      dprRecomendado,
      zoomExploracao,
      zoomInterior,
      zoomNavegacao,
      dimensoesTouch: {
        joystickPx,
        knobPx,
        touchBtnPx,
        touchBtnSecPx,
        touchGapPx
      },
      variaveisCss
    };
  }
}
