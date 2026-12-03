import Phaser from 'phaser';
import { CHAVES_CENAS } from '../../core/SceneManager.js';

/**
 * Tela inicial do motor Phaser 3 com acesso à Exploração Terrestre,
 * Navegação Marítima, Vitrine Pixel Art HD (Fase 5) ou retomada de save.
 */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super({ key: CHAVES_CENAS.MENU });
  }

  init(dados) {
    this.catalogos = dados?.catalogos || null;
    this.relatorioAssets = dados?.relatorioAssets || null;
  }

  create() {
    const { width, height } = this.scale;
    const sceneManager = this.registry.get('sceneManager');
    const storage = this.registry.get('storage');
    const playerService = this.registry.get('playerService');
    const shipService = this.registry.get('shipService');

    this.desenharFundoOceano(width, height);
    this.desenharEmblemaBussola(width / 2, 95);
    this.desenharCartaoCentral(width, height);

    const ilhaInicial = this.catalogos?.mundo?.ilhas?.find((i) => i.id === 'foosha_village') || {
      id: 'foosha_village'
    };

    this.criarBotao(width / 2 - 170, height / 2 + 72, '🏝️ Explorar Vila Foosha', () => {
      sceneManager.irPara(CHAVES_CENAS.EXPLORATION, { ilhaConfig: ilhaInicial });
    });

    this.criarBotao(width / 2 + 170, height / 2 + 72, '⛵ Zarpar no Oceano', () => {
      sceneManager.irPara(CHAVES_CENAS.NAVIGATION);
    });

    this.criarBotao(width / 2, height / 2 + 120, '🎨 Vitrine Pixel Art HD & Placeholders (Fase 5)', () => {
      sceneManager.irPara(CHAVES_CENAS.VISUAL_SHOWCASE);
    });

    if (storage?.existeSave()) {
      this.criarBotao(width / 2, height / 2 + 168, '📂 Continuar Aventura Salva', () => {
        const salvo = storage.carregar();
        if (salvo?.jogador) playerService.definirEstado(salvo.jogador);
        if (salvo?.navio) shipService.definirEstado(salvo.navio);

        if (salvo?.cenaAtual === CHAVES_CENAS.NAVIGATION) {
          sceneManager.irPara(CHAVES_CENAS.NAVIGATION);
        } else {
          const ilhaDestino =
            this.catalogos?.mundo?.ilhas?.find((i) => i.id === salvo?.jogador?.ilhaAtualId) ||
            ilhaInicial;
          sceneManager.irPara(CHAVES_CENAS.EXPLORATION, { ilhaConfig: ilhaDestino });
        }
      });
    }
  }

  criarBotao(x, y, rotulo, aoClicar) {
    const bg = this.add
      .rectangle(x, y, 320, 36, 0xf59e0b, 1)
      .setInteractive({ useHandCursor: true });

    const txt = this.add
      .text(x, y, rotulo, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#0b1120'
      })
      .setOrigin(0.5);

    bg.on('pointerover', () => bg.setFillStyle(0xd97706, 1));
    bg.on('pointerout', () => bg.setFillStyle(0xf59e0b, 1));
    bg.on('pointerdown', aoClicar);
    return { bg, txt };
  }

  desenharFundoOceano(width, height) {
    const graficos = this.add.graphics();
    graficos.fillStyle(0x0b1120, 1);
    graficos.fillRect(0, 0, width, height * 0.62);
    graficos.fillStyle(0x0369a1, 1);
    graficos.fillRect(0, height * 0.62, width, height * 0.38);

    graficos.fillStyle(0x38bdf8, 0.45);
    for (let y = Math.floor(height * 0.66); y < height; y += 24) {
      for (let x = y % 48 === 0 ? 16 : 48; x < width - 40; x += 96) {
        graficos.fillRect(x, y, 36, 4);
      }
    }
  }

  desenharEmblemaBussola(cx, cy) {
    const g = this.add.graphics();
    g.lineStyle(3, 0xf59e0b, 1);
    g.strokeCircle(cx, cy, 30);
    g.fillStyle(0x1e293b, 1);
    g.fillCircle(cx, cy, 26);
    g.fillStyle(0xef4444, 1);
    g.fillTriangle(cx, cy - 18, cx - 5, cy, cx + 5, cy);
    g.fillStyle(0xf1f5f9, 1);
    g.fillTriangle(cx, cy + 18, cx - 5, cy, cx + 5, cy);

    this.tweens.add({
      targets: g,
      y: -5,
      duration: 1600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
  }

  desenharCartaoCentral(width, height) {
    const cx = width / 2;
    const cy = height / 2 - 20;

    const painel = this.add.graphics();
    painel.fillStyle(0x0f172a, 0.92);
    painel.fillRoundedRect(cx - 335, cy - 90, 670, 138, 10);
    painel.lineStyle(2, 0xf59e0b, 1);
    painel.strokeRoundedRect(cx - 335, cy - 90, 670, 138, 10);

    this.add
      .text(cx, cy - 52, 'LENDAS DO NOVO MUNDO', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#f59e0b'
      })
      .setOrigin(0.5);

    const resumoDados = this.catalogos
      ? `${this.catalogos.mundo.ilhas.length} Ilhas • ${this.catalogos.racasClasses.racas.length} Raças • ` +
        `${this.catalogos.racasClasses.classes.length} Classes • ${this.catalogos.poderes.akuma_no_mi.length} Akuma no Mi`
      : 'Catálogos JSON carregados';

    this.add
      .text(cx, cy - 12, resumoDados, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '14px',
        color: '#cbd5e1'
      })
      .setOrigin(0.5);

    const infoAssets = this.relatorioAssets
      ? `Assets HD registrados: ${this.relatorioAssets.totalCarregados} (${this.relatorioAssets.totalPlaceholders} placeholders prontos p/ PNG)`
      : 'Sistema de Assets HD e Placeholders ativo';

    this.add
      .text(cx, cy + 20, infoAssets, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '12px',
        color: '#38bdf8'
      })
      .setOrigin(0.5);
  }
}
