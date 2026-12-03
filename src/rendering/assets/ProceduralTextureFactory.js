import { TIPOS_TILE, INFO_TILES } from '../../world/tiles/TileCatalog.js';
import { AppearanceManager } from '../../entities/character/appearance/AppearanceManager.js';
import { obterPaletaBioma } from '../../world/biomes/BiomePalettes.js';

/**
 * Gera texturas Pixel Art HD em tempo de execução no TextureManager do Phaser,
 * permitindo animações nativas de spritesheets, tilesets por bioma e profundidade visual.
 */
export class ProceduralTextureFactory {
  constructor(scene, configSprites, appearanceManager = new AppearanceManager(), opcoes = {}) {
    this.scene = scene;
    this.configSprites = configSprites;
    this.appearanceManager = appearanceManager;
    this.modularBaker = opcoes.modularBaker || null;
  }

  vincularBakerModular(baker) {
    this.modularBaker = baker || null;
    if (this.modularBaker) {
      this.modularBaker.vincularProceduralFactory?.(this);
      if (this.scene) this.modularBaker.vincularCena?.(this.scene);
    }
  }

  /**
   * Gancho controlado da Etapa 24.2: tenta compor spritesheet modular via Baker quando
   * vinculado e peças PNG reais estiverem disponíveis; caso contrário delega com segurança
   * ao gerador procedural existente (`gerarSpritesheetPersonagem`).
   */
  async obterOuComporSpritesheetModular(chave, aparencia, racaId = 'humano', opcoes = {}) {
    if (this.modularBaker && typeof this.modularBaker.comporSpritesheet === 'function') {
      return this.modularBaker.comporSpritesheet(aparencia, {
        ...opcoes,
        racaId,
        chaveTextura: chave,
        chaveTexturaFallback: chave
      });
    }
    const chaveFinal = this.gerarSpritesheetPersonagem(chave, aparencia, racaId);
    return {
      ok: true,
      origem: 'fallback_procedural',
      usouFallbackProcedural: true,
      motivoFallback: 'Baker modular não vinculado; utilizado ProceduralTextureFactory.',
      chaveTextura: chaveFinal,
      registradoNoPhaser: Boolean(this.scene?.textures?.exists?.(chaveFinal))
    };
  }

  gerarTilesetBioma(chaveBioma) {
    const chaveTextura = `tileset_${chaveBioma}`;
    if (this.scene.textures.exists(chaveTextura)) {
      return chaveTextura;
    }

    const paleta = obterPaletaBioma(chaveBioma);
    const tipos = Object.values(TIPOS_TILE).filter((v) => v >= 0);
    const tam = 32;
    const larguraTotal = tam * 36;

    const canvas = document.createElement('canvas');
    canvas.width = larguraTotal;
    canvas.height = tam;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    for (const tipo of tipos) {
      this.desenharTileNoContexto(ctx, tipo * tam, 0, tipo, paleta);
    }

    const textura = this.scene.textures.addCanvas(chaveTextura, canvas);
    for (const tipo of tipos) {
      textura.add(tipo, 0, tipo * tam, 0, tam, tam);
    }

    return chaveTextura;
  }

  desenharTileNoContexto(ctx, px, py, tipo, paleta) {
    const info = INFO_TILES[tipo];
    let corBase = info?.corBase || '#16a34a';
    let corDetalhe = info?.corDetalhe || '#15803d';

    if (tipo === TIPOS_TILE.AGUA_PROFUNDA) corBase = paleta.agua;
    if (tipo === TIPOS_TILE.AREIA) corBase = paleta.borda;
    if (tipo === TIPOS_TILE.GRAMA) {
      corBase = paleta.solo;
      corDetalhe = paleta.detalheSolo;
    }
    if (tipo === TIPOS_TILE.PEDRA) corBase = paleta.obstaculo;

    if (tipo === TIPOS_TILE.ARVORE || tipo === TIPOS_TILE.PEDRA ||
        tipo === TIPOS_TILE.TAVERNA || tipo === TIPOS_TILE.PORTO ||
        tipo === TIPOS_TILE.DOJO || tipo === TIPOS_TILE.BASE_MARINHA ||
        tipo === TIPOS_TILE.LOJA) {
      this.desenharObjetoDetalhado(ctx, px, py, tipo, corBase, corDetalhe);
      return;
    }

    ctx.fillStyle = corBase;
    ctx.fillRect(px, py, 32, 32);
    ctx.fillStyle = corDetalhe;

    if (tipo === TIPOS_TILE.AGUA_PROFUNDA) {
      ctx.fillRect(px + 6, py + 9, 10, 2);
      ctx.fillRect(px + 16, py + 21, 10, 2);
    } else if (tipo === TIPOS_TILE.AREIA || tipo === TIPOS_TILE.ESTRADA) {
      ctx.fillRect(px + 7, py + 8, 3, 3);
      ctx.fillRect(px + 20, py + 19, 3, 3);
      ctx.fillRect(px + 12, py + 25, 2, 2);
    } else if (tipo === TIPOS_TILE.GRAMA) {
      ctx.fillRect(px + 6, py + 10, 2, 4);
      ctx.fillRect(px + 21, py + 7, 2, 4);
      ctx.fillRect(px + 14, py + 22, 2, 4);
    }
  }

  desenharObjetoDetalhado(ctx, px, py, tipo, corBase, corDetalhe) {
    // Sombra ambiental na base
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(px + 3, py + 25, 26, 5);

    if (tipo === TIPOS_TILE.ARVORE) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(px + 13, py + 17, 6, 11);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(px + 5, py + 5, 22, 15);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(px + 7, py + 6, 18, 10);
    } else if (tipo === TIPOS_TILE.PEDRA) {
      ctx.fillStyle = corBase;
      ctx.fillRect(px + 4, py + 7, 24, 20);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(px + 6, py + 9, 10, 6);
    } else if (tipo === TIPOS_TILE.TAVERNA) {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(px + 2, py + 3, 28, 25);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(px + 3, py + 3, 26, 12);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(px + 12, py + 19, 8, 9);
    } else if (tipo === TIPOS_TILE.DOJO) {
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(px + 2, py + 4, 28, 24);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px + 7, py + 13, 18, 15);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(px + 13, py + 18, 6, 10);
    } else if (tipo === TIPOS_TILE.BASE_MARINHA) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px + 3, py + 3, 26, 25);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(px + 3, py + 11, 26, 5);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px + 13, py + 19, 6, 9);
    } else if (tipo === TIPOS_TILE.PORTO) {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(px, py + 18, 32, 14);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(px + 7, py + 2, 18, 26);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px + 14, py + 6, 4, 12);
    } else if (tipo === TIPOS_TILE.LOJA) {
      ctx.fillStyle = corBase;
      ctx.fillRect(px + 3, py + 5, 26, 23);
      ctx.fillStyle = corDetalhe;
      ctx.fillRect(px + 3, py + 5, 26, 8);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(px + 12, py + 18, 8, 10);
    }
  }

  gerarSpritesheetPersonagem(chave, aparencia, racaId = 'humano') {
    if (this.scene.textures.exists(chave)) {
      return chave;
    }

    const tam = 32;
    const framesPorDirecao = 3; // 0: idle, 1: passo A, 2: passo B
    const direcoes = ['baixo', 'cima', 'esquerda', 'direita'];
    const canvas = document.createElement('canvas');
    canvas.width = tam * framesPorDirecao;
    canvas.height = tam * direcoes.length;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    direcoes.forEach((dir, row) => {
      for (let col = 0; col < framesPorDirecao; col++) {
        const offsetY = col === 1 ? -1 : col === 2 ? 1 : 0;
        this.desenharFrameHumanoide(ctx, col * tam, row * tam + offsetY, aparencia, racaId, dir, col);
      }
    });

    const textura = this.scene.textures.addCanvas(chave, canvas);
    direcoes.forEach((dir, row) => {
      for (let col = 0; col < framesPorDirecao; col++) {
        const frameIdx = row * framesPorDirecao + col;
        textura.add(frameIdx, 0, col * tam, row * tam, tam, tam);
      }
    });

    return chave;
  }

  desenharFrameHumanoide(ctx, ox, oy, aparencia, racaId, direcao, passo) {
    const escala = this.configSprites?.escala_pixel || 2;
    const plano = this.appearanceManager.gerarPlanoComposicao({
      ...(aparencia || {}),
      racaId: aparencia?.racaId || racaId || 'humano'
    });
    const camadasQuadro = this.appearanceManager.layerComposer.sincronizarQuadroAnimacao(plano, {
      animacao: passo > 0 ? 'walk' : 'idle',
      direcao,
      frameIndex: passo
    });

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(ox + 6, oy + 28, 20, 4);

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
    const shiftEsq = passo === 1 ? -1 : 0;
    const shiftDir = passo === 2 ? -1 : 0;

    for (const camada of camadasQuadro) {
      if (camada.camada === 'body' || camada.camada === 'skin') {
        px(xTorso - 1, yTorso + 1, 1, 3, camada.cor);
        px(xTorso + largTorso, yTorso + 1, 1, 3, camada.cor);
        px(xTorso, yTorso, largTorso, 4, camada.cor);
        px(xTorso + 1, yPernas + shiftEsq, 2, altPernas, camada.cor);
        px(xTorso + largTorso - 3, yPernas + shiftDir, 2, altPernas, camada.cor);
      } else if (camada.camada === 'head') {
        px(5, 2, 6, 5, camada.cor);
      } else if (camada.camada === 'face' && direcao !== 'cima') {
        if (camada.spriteKey.includes('visor')) {
          px(5, 4, 6, 1, '#06b6d4');
        } else {
          px(6, 4, 1, 1, '#0f172a');
          px(9, 4, 1, 1, '#0f172a');
        }
        if (camada.spriteKey.includes('focinho')) {
          px(7, 5, 2, 1, '#1e293b');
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
          px(xTorso + 1, yPernas + shiftEsq, 2, altPernas - 1, camada.cor);
          px(xTorso + largTorso - 3, yPernas + shiftDir, 2, altPernas - 1, camada.cor);
        }
      } else if (camada.camada === 'footwear') {
        const yPe = Math.min(14, yPernas + altPernas - 1);
        px(xTorso + 1, yPe + shiftEsq, 2, 1, camada.cor);
        px(xTorso + largTorso - 3, yPe + shiftDir, 2, 1, camada.cor);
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
}
