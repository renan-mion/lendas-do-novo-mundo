import Phaser from 'phaser';

export const DIMENSOES_BASE = Object.freeze({
  largura: 960,
  altura: 540,
  tamanhoTile: 32
});

/**
 * Constrói a configuração base do Phaser 3 otimizada para Pixel Art HD:
 * - Usa Phaser.Scale.RESIZE para aproveitar 100% da área útil em celulares 20:9,
 *   monitores 16:9 e orientação portrait sem barras pretas e sem distorcer sprites
 * - Limita DPR conforme hardware da plataforma.
 */
export function criarConfigPhaser(parentId, cenas = [], opcoes = {}) {
  const dprMax = opcoes.dprMax || 2;
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const devicePixelRatio = Number(Math.max(1, Math.min(dprMax, rawDpr)).toFixed(2));

  return {
    type: Phaser.AUTO,
    parent: parentId,
    width: DIMENSOES_BASE.largura,
    height: DIMENSOES_BASE.altura,
    backgroundColor: '#0f172a',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    resolution: devicePixelRatio,
    render: {
      pixelArt: true,
      antialias: false,
      roundPixels: true,
      powerPreference: dprMax <= 1.5 ? 'low-power' : 'high-performance'
    },
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      expandParent: true
    },
    physics: {
      default: 'arcade',
      arcade: {
        gravity: { y: 0 },
        debug: false
      }
    },
    scene: cenas
  };
}
