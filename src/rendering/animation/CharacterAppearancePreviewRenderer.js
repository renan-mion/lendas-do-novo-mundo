import { AppearanceManager } from '../../entities/character/appearance/AppearanceManager.js';
import { RacialCharacterSpritesheetComposer } from './RacialCharacterSpritesheetComposer.js';

/**
 * Renderizador de pré-visualização da composição por camadas do personagem.
 * - `desenharNoCanvas`: mantém compatibilidade 100% síncrona com a tela de criação e testes legados,
 *   agora renderizando também equipamentos visuais (casaco externo, capa, óculos, arma) nas 4 direções.
 * - `desenharComBaker`: utiliza o `ModularCharacterSheetBaker` real (Etapa 24.2) quando peças PNG
 *   modulares estiverem disponíveis, caindo automaticamente para `desenharNoCanvas` em fallback seguro.
 */
export class CharacterAppearancePreviewRenderer {
  constructor(appearanceManager = new AppearanceManager(), opcoes = {}) {
    this.appearanceManager = appearanceManager;
    this.baker = opcoes.baker || null;
    this.racialComposer =
      opcoes.racialComposer ||
      new RacialCharacterSpritesheetComposer({
        rigResolver: appearanceManager?.rigResolver,
        carregarImagemFn: opcoes.carregarImagemFn
      });
  }

  vincularBaker(baker) {
    this.baker = baker || null;
  }

  vincularRacialComposer(racialComposer) {
    this.racialComposer = racialComposer || null;
  }

  /**
   * Pré-visualização assíncrona real com os PNGs 96x96 da biblioteca racial (`racial_library_v1`),
   * caindo com segurança para `desenharNoCanvas` em raças fora do escopo ou quando assets não estão acessíveis.
   */
  async desenharComBibliotecaRacial(
    canvas,
    aparencia,
    estadoAnimacao = { animacao: 'idle', direcao: 'baixo', frameIndex: 0 },
    opcoes = {}
  ) {
    if (!canvas) return null;
    const composer = opcoes.racialComposer || this.racialComposer;
    const racaId = aparencia?.anatomia?.racaId || aparencia?.racaId || 'humano';
    const direcao = estadoAnimacao?.direcao || 'baixo';
    const animacao = estadoAnimacao?.animacao || 'idle';
    const frameIndex = estadoAnimacao?.frameIndex || 0;

    if (composer && composer.suportaRaca(racaId)) {
      const res = await composer.comporQuadroPreview(canvas, aparencia, {
        animacao,
        direcao,
        frameIndex,
        aplicarVestuario: opcoes.aplicarVestuario !== false
      });
      if (res?.ok) {
        return {
          origem: 'biblioteca_racial',
          direcao,
          animacao,
          frameIndex,
          resultadoRacial: res
        };
      }
    }

    const camadasQuadro = this.desenharNoCanvas(canvas, aparencia, estadoAnimacao);
    return {
      origem: 'fallback_procedural',
      direcao,
      animacao,
      frameIndex,
      camadasQuadro
    };
  }

  /**
   * Pré-visualização assíncrona integrada ao pipeline modular real (Etapa 24.4).
   * Preserva transparência alfa, proporções do rig e ordenação direcional das 19 camadas.
   */
  async desenharComBaker(
    canvas,
    aparencia,
    estadoAnimacao = { animacao: 'idle', direcao: 'baixo', frameIndex: 0 },
    opcoes = {}
  ) {
    if (!canvas) return null;
    const direcao = estadoAnimacao?.direcao || 'baixo';
    const animacao = estadoAnimacao?.animacao || 'idle';
    const frameIndex = estadoAnimacao?.frameIndex || 0;
    const bakerAlvo = opcoes.baker || this.baker;

    if (bakerAlvo && typeof bakerAlvo.comporSpritesheet === 'function') {
      const res = await bakerAlvo.comporSpritesheet(aparencia, {
        racaId: aparencia?.anatomia?.racaId || aparencia?.racaId || 'humano',
        direcoes: [direcao],
        animacao,
        framesPorDirecao: Math.max(1, frameIndex + 1),
        registrarNoPhaser: false
      });

      if (res?.ok && res.origem === 'modular' && res.canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width || 96;
          const h = canvas.height || 96;
          ctx.clearRect(0, 0, w, h);
          ctx.imageSmoothingEnabled = false;
          const sx = frameIndex * res.frameWidth;
          const escala = Math.min(w / res.frameWidth, h / res.frameHeight);
          const dw = Math.round(res.frameWidth * escala);
          const dh = Math.round(res.frameHeight * escala);
          const dx = Math.floor((w - dw) / 2);
          const dy = Math.floor((h - dh) / 2);
          ctx.drawImage(res.canvas, sx, 0, res.frameWidth, res.frameHeight, dx, dy, dw, dh);
        }
        return {
          origem: 'modular',
          direcao,
          animacao,
          frameIndex,
          resultadoBaker: res
        };
      }
    }

    const composer = opcoes.racialComposer || this.racialComposer;
    const racaId = aparencia?.anatomia?.racaId || aparencia?.racaId || 'humano';
    if (composer && composer.suportaRaca(racaId)) {
      const resRacial = await composer.comporQuadroPreview(canvas, aparencia, {
        animacao,
        direcao,
        frameIndex
      });
      if (resRacial?.ok) {
        return {
          origem: 'biblioteca_racial',
          direcao,
          animacao,
          frameIndex,
          resultadoRacial: resRacial
        };
      }
    }

    const camadasQuadro = this.desenharNoCanvas(canvas, aparencia, estadoAnimacao);
    return {
      origem: 'fallback_procedural',
      direcao,
      animacao,
      frameIndex,
      camadasQuadro
    };
  }

  desenharNoCanvas(canvas, aparencia, estadoAnimacao = { animacao: 'idle', direcao: 'baixo', frameIndex: 0 }) {
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const plano = this.appearanceManager.gerarPlanoComposicao(aparencia);
    const camadasQuadro = this.appearanceManager.layerComposer.sincronizarQuadroAnimacao(
      plano,
      estadoAnimacao
    );

    const w = canvas.width || 96;
    const h = canvas.height || 96;
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;

    const escala = Math.max(1, Math.floor(Math.min(w, h) / 16));
    const ox = Math.floor((w - 16 * escala) / 2);
    const oy = Math.floor((h - 16 * escala) / 2);

    const passo = estadoAnimacao.frameIndex || 0;
    const shiftY = passo === 1 ? -1 : passo === 2 ? 1 : 0;
    const direcao = estadoAnimacao.direcao || 'baixo';
    const mapaMod = plano.mapaCamadasModular || {};

    // Sombra no solo
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(ox + 3 * escala, oy + 14 * escala, 10 * escala, 2 * escala);

    // BackGear (capa/mochila) atrás do corpo quando olhando para baixo/laterais
    if (direcao !== 'cima' && mapaMod.backGear?.spriteKey) {
      ctx.fillStyle = mapaMod.backGear.cor || '#1e3a8a';
      ctx.fillRect(ox + 3 * escala, oy + (7 + shiftY) * escala, 10 * escala, 6 * escala);
    }

    for (const camada of camadasQuadro) {
      this.desenharCamada(ctx, ox, oy + shiftY * escala, escala, camada, plano, estadoAnimacao);
    }

    // Detalhes modulares extras na prévia procedural (outerwear, barba, óculos, arma e capa sobre as costas em `cima`)
    this.desenharDetalhesModularesPreview(ctx, ox, oy + shiftY * escala, escala, mapaMod, plano, direcao);

    return camadasQuadro;
  }

  desenharDetalhesModularesPreview(ctx, ox, oy, escala, mapaMod, plano, direcao) {
    const px = (gx, gy, gw, gh, cor) => {
      ctx.fillStyle = cor;
      ctx.fillRect(ox + gx * escala, oy + gy * escala, gw * escala, gh * escala);
    };

    const formato = plano.formatoCorpo || 'padrao';
    const largTorso = formato === 'robusto' ? 10 : formato === 'esguio' ? 6 : 8;
    const xTorso = Math.floor((16 - largTorso) / 2);

    if (mapaMod.outerwear?.spriteKey) {
      px(xTorso - 1, 7, 1, 5, mapaMod.outerwear.cor || '#7f1d1d');
      px(xTorso + largTorso, 7, 1, 5, mapaMod.outerwear.cor || '#7f1d1d');
    }

    if (direcao !== 'cima') {
      if (mapaMod.facialHair?.id) {
        px(6, 6, 4, 1, mapaMod.facialHair.cor || '#0f172a');
      }
      if (mapaMod.accessories?.id === 'eye_oculos_navegador') {
        px(5, 4, 2, 1, mapaMod.accessories.cor || '#f59e0b');
        px(9, 4, 2, 1, mapaMod.accessories.cor || '#f59e0b');
      } else if (mapaMod.accessories?.id === 'eye_tapa_olho') {
        px(5, 4, 2, 1, '#0f172a');
      } else if (mapaMod.accessories?.id === 'mask_lenco_bandido') {
        px(5, 5, 6, 2, mapaMod.accessories.cor || '#0f172a');
      }
    } else if (mapaMod.backGear?.spriteKey) {
      // Em `cima`, capa/mochila desenha SOBRE as costas
      px(xTorso, 7, largTorso, 5, mapaMod.backGear.cor || '#f8fafc');
    }

    if (mapaMod.weaponFront?.id) {
      const xArma = direcao === 'esquerda' ? Math.max(0, xTorso - 2) : Math.min(14, xTorso + largTorso + 1);
      px(xArma, 6, 1, 6, mapaMod.weaponFront.cor || '#cbd5e1');
    }
    if (mapaMod.weaponBack?.id) {
      const xEsc = direcao === 'esquerda' ? Math.min(14, xTorso + largTorso) : Math.max(0, xTorso - 2);
      px(xEsc, 8, 2, 3, mapaMod.weaponBack.cor || '#38bdf8');
    }
  }

  desenharCamada(ctx, ox, oy, escala, camada, plano, estadoAnimacao) {
    const px = (gx, gy, gw, gh, cor) => {
      ctx.fillStyle = cor;
      ctx.fillRect(ox + gx * escala, oy + gy * escala, gw * escala, gh * escala);
    };

    const formato = plano.formatoCorpo || 'padrao';
    const largTorso = formato === 'robusto' ? 10 : formato === 'esguio' ? 6 : 8;
    const xTorso = Math.floor((16 - largTorso) / 2);
    const altPernas = formato === 'alongado' ? 5 : 4;
    const yTorso = 7;
    const yPernas = yTorso + 4;
    const direcao = estadoAnimacao?.direcao || 'baixo';
    const corOlhos = plano.mapaCamadasModular?.eyes?.cor || '#0f172a';

    if (camada.camada === 'body' || camada.camada === 'skin') {
      px(xTorso - 1, yTorso + 1, 1, 3, camada.cor);
      px(xTorso + largTorso, yTorso + 1, 1, 3, camada.cor);
      px(xTorso, yTorso, largTorso, 4, camada.cor);
      px(xTorso + 1, yPernas, 2, altPernas, camada.cor);
      px(xTorso + largTorso - 3, yPernas, 2, altPernas, camada.cor);
    } else if (camada.camada === 'head') {
      px(5, 2, 6, 5, camada.cor);
    } else if (camada.camada === 'face') {
      if (direcao !== 'cima') {
        if (camada.spriteKey.includes('visor')) {
          px(5, 4, 6, 1, '#06b6d4');
        } else if (direcao === 'esquerda') {
          px(6, 4, 1, 1, corOlhos);
        } else if (direcao === 'direita') {
          px(9, 4, 1, 1, corOlhos);
        } else {
          px(6, 4, 1, 1, corOlhos);
          px(9, 4, 1, 1, corOlhos);
        }
        if (camada.spriteKey.includes('focinho')) {
          px(7, 5, 2, 1, '#1e293b');
        }
      }
    } else if (camada.camada === 'racialFeatures') {
      if (plano.racaId === 'homem_peixe') {
        px(7, 0, 2, 2, camada.cor);
        px(xTorso - 2, yTorso + 1, 1, 2, camada.cor);
        px(xTorso + largTorso + 1, yTorso + 1, 1, 2, camada.cor);
      } else if (plano.racaId === 'habitante_do_ceu') {
        px(2, 6, 2, 3, '#ffffff');
        px(12, 6, 2, 3, '#ffffff');
      } else if (plano.racaId === 'mink') {
        px(4, 0, 2, 2, camada.cor);
        px(10, 0, 2, 2, camada.cor);
        px(12, 10, 2, 2, camada.cor);
      } else if (plano.racaId === 'ciborgue') {
        px(xTorso - 1, yTorso, 2, 2, '#06b6d4');
        px(xTorso + largTorso - 1, yTorso, 2, 2, '#06b6d4');
      } else if (plano.racaId === 'sereiano') {
        px(4, 3, 1, 2, camada.cor);
        px(11, 3, 1, 2, camada.cor);
      }
    } else if (camada.camada === 'hair') {
      px(4, 1, 8, 2, camada.cor);
      if (camada.spriteKey.includes('longo') || camada.spriteKey.includes('juba')) {
        px(4, 3, 1, 4, camada.cor);
        px(11, 3, 1, 4, camada.cor);
      }
    } else if (camada.camada === 'bottom') {
      if (camada.id === 'bottom_saia_corsaria') {
        px(xTorso, yPernas, largTorso, 3, camada.cor);
      } else if (camada.id === 'bottom_bermuda_pirata') {
        px(xTorso, yPernas, largTorso, 2, camada.cor);
      } else {
        px(xTorso + 1, yPernas, 2, altPernas - 1, camada.cor);
        px(xTorso + largTorso - 3, yPernas, 2, altPernas - 1, camada.cor);
      }
    } else if (camada.camada === 'footwear') {
      const yPe = Math.min(14, yPernas + altPernas - 1);
      px(xTorso + 1, yPe, 2, 1, camada.cor);
      px(xTorso + largTorso - 3, yPe, 2, 1, camada.cor);
    } else if (camada.camada === 'top') {
      px(xTorso, yTorso, largTorso, 4, camada.cor);
      if (camada.id === 'top_casaco_capitao') {
        px(xTorso - 1, yTorso, 1, 5, camada.cor);
        px(xTorso + largTorso, yTorso, 1, 5, camada.cor);
      }
    } else if (camada.camada === 'accessories') {
      if (camada.id === 'acc_chapeu_palha') {
        px(3, 1, 10, 1, camada.cor);
        px(5, 0, 6, 1, camada.cor);
      } else if (camada.id === 'acc_bandana_pirata') {
        px(4, 2, 8, 1, camada.cor);
      } else if (camada.id === 'acc_cinto_fivela') {
        px(xTorso, yPernas, largTorso, 1, camada.cor);
      }
    }
  }
}
