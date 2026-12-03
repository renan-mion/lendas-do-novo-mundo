import { TILES_OCEANO, INFO_TILES_OCEANO } from '../../world/tiles/OceanTileCatalog.js';

/**
 * Gera texturas Pixel Art HD para o mapa oceânico de grande escala e para o sprite do navio do jogador.
 */
export class MaritimeTextureFactory {
  constructor(scene) {
    this.scene = scene;
  }

  gerarTilesetOceano() {
    const chave = 'tileset_oceano_hd';
    if (this.scene.textures.exists(chave)) return chave;

    const tipos = Object.values(TILES_OCEANO);
    const tam = 32;
    const canvas = document.createElement('canvas');
    canvas.width = tam * 24;
    canvas.height = tam;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    for (const tipo of tipos) {
      this.desenharTileOceano(ctx, tipo * tam, 0, tipo);
    }

    const textura = this.scene.textures.addCanvas(chave, canvas);
    for (const tipo of tipos) {
      textura.add(tipo, 0, tipo * tam, 0, tam, tam);
    }
    return chave;
  }

  desenharTileOceano(ctx, px, py, tipo) {
    const info = INFO_TILES_OCEANO[tipo];
    ctx.fillStyle = info?.corBase || '#0369a1';
    ctx.fillRect(px, py, 32, 32);

    if (tipo === TILES_OCEANO.MAR_ABERTO) {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(px, py + 16, 32, 16);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(px + 6, py + 9, 9, 2);
      ctx.fillRect(px + 15, py + 22, 11, 2);
    } else if (tipo === TILES_OCEANO.CALM_BELT) {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(px + 4, py + 14, 24, 2);
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(px + 8, py + 22, 16, 2);
    } else if (tipo === TILES_OCEANO.RED_LINE) {
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(px + 4, py + 4, 10, 10);
      ctx.fillRect(px + 18, py + 18, 10, 10);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(px + 14, py + 6, 8, 6);
    } else if (tipo === TILES_OCEANO.REVERSE_MOUNTAIN) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(px + 10, py, 12, 32);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(px + 14, py + 8, 4, 16);
    } else if (tipo === TILES_OCEANO.ILHA_OCEANO) {
      ctx.fillStyle = '#fde047';
      ctx.fillRect(px + 4, py + 7, 24, 18);
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(px + 7, py + 9, 18, 14);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(px + 15, py + 5, 2, 6);
    } else if (tipo === TILES_OCEANO.ILHA_SILHUETA) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.fillRect(px + 6, py + 11, 20, 12);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(px + 9, py + 13, 14, 7);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px + 15, py + 8, 2, 3);
    } else if (tipo === TILES_OCEANO.NAUFRAGIO) {
      ctx.fillStyle = '#92400e';
      ctx.fillRect(px + 8, py + 14, 14, 10);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px + 11, py + 16, 8, 6);
    } else if (tipo === TILES_OCEANO.REDEMOINHO) {
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 6, py + 6, 20, 20);
      ctx.strokeRect(px + 12, py + 12, 8, 8);
    } else if (tipo === TILES_OCEANO.NAVIO_INIMIGO) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 6, py + 20, 20, 6);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(px + 10, py + 7, 12, 11);
    } else if (tipo === TILES_OCEANO.NAVIO_MERCANTE) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(px + 6, py + 20, 20, 6);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(px + 10, py + 7, 12, 11);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px + 14, py + 10, 4, 5);
    } else if (tipo === TILES_OCEANO.CRIATURA_MARITIMA) {
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(px + 6, py + 14, 20, 8);
      ctx.fillStyle = '#2dd4bf';
      ctx.fillRect(px + 10, py + 10, 10, 6);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(px + 12, py + 12, 2, 2);
      ctx.fillRect(px + 16, py + 12, 2, 2);
    }
  }

  gerarTexturaNavio(chave, aparencia) {
    if (this.scene.textures.exists(chave)) return chave;

    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(6, 28, 20, 3);

    ctx.fillStyle = aparencia?.corCasco || '#78350f';
    ctx.fillRect(4, 20, 24, 6);
    ctx.fillRect(8, 26, 16, 3);

    ctx.fillStyle = '#451a03';
    ctx.fillRect(15, 4, 2, 16);

    ctx.fillStyle = aparencia?.corVela || '#f8fafc';
    ctx.fillRect(8, 6, 16, 12);

    ctx.fillStyle = aparencia?.emblema === 'marinheiro' ? '#1d4ed8' : '#dc2626';
    ctx.fillRect(13, 9, 6, 6);

    this.scene.textures.addCanvas(chave, canvas);
    return chave;
  }
}
