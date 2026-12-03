import { TIPOS_TILE, INFO_TILES } from '../../world/tiles/TileCatalog.js';
import { obterPaletaBioma } from '../../world/biomes/BiomePalettes.js';

/**
 * Gera texturas Pixel Art HD com transparência e dimensões padronizadas (32x32 ou 64x64)
 * sempre que o arquivo PNG externo ainda não existir em public/assets/.
 */
export class PlaceholderTextureBuilder {
  constructor(scene, configSprites = {}) {
    this.scene = scene;
    this.configSprites = configSprites;
  }

  criarPlaceholderImagem(chave, largura = 32, altura = 32, rotulo = 'PH') {
    if (this.scene.textures.exists(chave)) return chave;

    const canvas = document.createElement('canvas');
    canvas.width = largura;
    canvas.height = altura;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, largura, altura);

    if (chave.startsWith('edificio_')) {
      this.desenharEdificioPixelArt(ctx, chave, largura, altura);
    } else if (chave.startsWith('decor_')) {
      this.desenharDecoracaoPixelArt(ctx, chave, largura, altura);
    } else {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
      ctx.fillRect(0, 0, largura, altura);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, largura - 2, altura - 2);

      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`[${rotulo}]`, largura / 2, altura / 2);
    }

    this.scene.textures.addCanvas(chave, canvas);
    return chave;
  }

  desenharEdificioPixelArt(ctx, chave, w, h) {
    // Sombra projetada na base do edifício
    ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
    ctx.fillRect(4, h - 8, w - 8, 6);

    if (chave.includes('taverna')) {
      // Partys Bar: telhado terracota/vermelho-rústico, paredes de madeira e placa dourada
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(4, 6, w - 8, 24);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(6, 8, w - 12, 18);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(4, 28, w - 8, 3); // beiral dourado

      // Parede de madeira
      ctx.fillStyle = '#78350f';
      ctx.fillRect(6, 31, w - 12, h - 37);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(8, 33, w - 16, h - 41);

      // Janelas iluminadas
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(12, 38, 10, 10);
      ctx.fillRect(w - 22, 38, 10, 10);
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1;
      ctx.strokeRect(12, 38, 10, 10);
      ctx.strokeRect(w - 22, 38, 10, 10);

      // Porta central da Taverna
      ctx.fillStyle = '#451a03';
      ctx.fillRect(w / 2 - 6, 40, 12, h - 46);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(w / 2 + 2, 49, 2, 2);
      return;
    }

    if (chave.includes('dojo')) {
      // Dojo: telhado tradicional azul-ardósia com pontas elevadas e paredes brancas
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(2, 8, w - 4, 20);
      ctx.fillStyle = '#334155';
      ctx.fillRect(6, 5, w - 12, 20);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(6, 26, w - 12, 3);

      // Parede shoji branca com vigas escuras
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(8, 29, w - 16, h - 35);
      ctx.fillStyle = '#475569';
      ctx.fillRect(8, 29, 3, h - 35);
      ctx.fillRect(w - 11, 29, 3, h - 35);

      // Porta deslizante
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(w / 2 - 8, 37, 16, h - 43);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(w / 2 - 1, 37, 2, h - 43);
      return;
    }

    if (chave.includes('base_marinha')) {
      // Base da Marinha: fortaleza branca com faixas azul-royal e ameias
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(6, 10, w - 12, h - 16);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(8, 12, w - 16, h - 20);

      // Ameias no topo
      for (let x = 6; x < w - 10; x += 10) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(x, 6, 6, 5);
      }

      // Faixa azul oficial da Marinha e emblema
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(6, 24, w - 12, 6);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(w / 2 - 5, 14, 10, 8);

      // Portão reforçado
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(w / 2 - 7, 38, 14, h - 44);
      return;
    }

    if (chave.includes('porto')) {
      // Porto / Píer de madeira
      ctx.fillStyle = '#78350f';
      ctx.fillRect(8, 6, w - 16, h - 10);
      ctx.fillStyle = '#b45309';
      for (let y = 8; y < h - 8; y += 6) {
        ctx.fillRect(10, y, w - 20, 4);
      }
      // Postes de amarração
      ctx.fillStyle = '#451a03';
      ctx.fillRect(6, 10, 4, 10);
      ctx.fillRect(w - 10, 10, 4, 10);
      ctx.fillRect(6, h - 20, 4, 10);
      ctx.fillRect(w - 10, h - 20, 4, 10);
      return;
    }

    // Casa costeira padrão
    ctx.fillStyle = '#9a3412';
    ctx.fillRect(5, 8, w - 10, 22);
    ctx.fillStyle = '#c2410c';
    ctx.fillRect(7, 10, w - 14, 18);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(8, 30, w - 16, h - 36);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(13, 36, 9, 9);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(w - 24, 38, 10, h - 44);
  }

  desenharDecoracaoPixelArt(ctx, chave, w, h) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(6, h - 6, w - 12, 4);

    if (chave.includes('barril')) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(8, 7, 16, 20);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(10, 8, 12, 18);
      ctx.fillStyle = '#475569';
      ctx.fillRect(8, 11, 16, 2);
      ctx.fillRect(8, 21, 16, 2);
    } else if (chave.includes('caixa')) {
      ctx.fillStyle = '#92400e';
      ctx.fillRect(6, 8, 20, 19);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(8, 10, 16, 15);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(8, 16, 16, 2);
    } else if (chave.includes('banco')) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(4, 16, 24, 5);
      ctx.fillStyle = '#451a03';
      ctx.fillRect(6, 21, 3, 6);
      ctx.fillRect(23, 21, 3, 6);
    } else if (chave.includes('placa')) {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(14, 16, 4, 11);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(6, 7, 20, 11);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(8, 9, 16, 7);
    } else if (chave.includes('lanterna')) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(14, 12, 4, 15);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(11, 6, 10, 8);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(13, 8, 6, 4);
    } else if (chave.includes('vaso')) {
      ctx.fillStyle = '#b45309';
      ctx.fillRect(10, 16, 12, 11);
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(9, 8, 14, 9);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(12, 6, 8, 6);
    } else {
      // Rede marítima / cordas
      ctx.fillStyle = '#d97706';
      ctx.fillRect(6, 12, 20, 13);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(8, 14, 16, 9);
    }
  }

  criarPlaceholderTileset(chave, chaveBioma = 'tropical', larguraTile = 32, alturaTile = 32) {
    if (this.scene.textures.exists(chave)) return chave;

    const paleta = obterPaletaBioma(chaveBioma);
    const tipos = Object.values(TIPOS_TILE).filter((v) => v >= 0);
    const colunas = 36;
    const canvas = document.createElement('canvas');
    canvas.width = larguraTile * colunas;
    canvas.height = alturaTile;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    for (const tipo of tipos) {
      this.desenharTileHDPlaceholder(ctx, tipo * larguraTile, 0, tipo, paleta, larguraTile);
    }

    const textura = this.scene.textures.addCanvas(chave, canvas);
    for (const tipo of tipos) {
      textura.add(tipo, 0, tipo * larguraTile, 0, larguraTile, alturaTile);
    }

    return chave;
  }

  desenharTileHDPlaceholder(ctx, px, py, tipo, paleta, tam) {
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

    if (tipo === TIPOS_TILE.PISO_MADEIRA) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(px, py, tam, tam);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(px, py + 1, tam, 6);
      ctx.fillRect(px, py + 9, tam, 6);
      ctx.fillRect(px, py + 17, tam, 6);
      ctx.fillRect(px, py + 25, tam, 6);
      return;
    }
    if (tipo === TIPOS_TILE.PAREDE_INTERIOR) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px, py, tam, tam);
      ctx.fillStyle = '#334155';
      ctx.fillRect(px + 2, py + 2, tam - 4, tam - 6);
      return;
    }
    if (tipo === TIPOS_TILE.PORTA_INTERIOR) {
      ctx.fillStyle = '#92400e';
      ctx.fillRect(px, py, tam, tam);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px + 4, py + 4, tam - 8, tam - 6);
      return;
    }
    if (tipo === TIPOS_TILE.PONTE) {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(px, py, tam, tam);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(px + 2, py, tam - 4, tam);
      ctx.fillStyle = '#d97706';
      for (let y = 2; y < tam; y += 6) ctx.fillRect(px + 4, py + y, tam - 8, 4);
      return;
    }
    if (tipo === TIPOS_TILE.ESCADA) {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(px, py, tam, tam);
      ctx.fillStyle = '#cbd5e1';
      for (let y = 2; y < tam; y += 6) ctx.fillRect(px + 3, py + y, tam - 6, 3);
      return;
    }

    const ehObjeto = [
      TIPOS_TILE.ARVORE,
      TIPOS_TILE.PALMEIRA,
      TIPOS_TILE.CERCA,
      TIPOS_TILE.BALCAO,
      TIPOS_TILE.MESA,
      TIPOS_TILE.CAMA,
      TIPOS_TILE.BAU,
      TIPOS_TILE.ARBUSTO,
      TIPOS_TILE.PEDRA,
      TIPOS_TILE.TAVERNA,
      TIPOS_TILE.PORTO,
      TIPOS_TILE.DOJO,
      TIPOS_TILE.BASE_MARINHA,
      TIPOS_TILE.LOJA
    ].includes(tipo);

    if (!ehObjeto) {
      ctx.fillStyle = corBase;
      ctx.fillRect(px, py, tam, tam);

      ctx.fillStyle = corDetalhe;
      ctx.fillRect(px + 4, py + 6, 4, 2);
      ctx.fillRect(px + 18, py + 20, 4, 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(px + 5, py + 5, 2, 2);
      return;
    }

    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.fillRect(px + 4, py + 25, 24, 5);

    if (tipo === TIPOS_TILE.ARVORE) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(px + 13, py + 17, 6, 11);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(px + 4, py + 4, 24, 16);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(px + 6, py + 5, 20, 10);
      ctx.fillStyle = '#86efac';
      ctx.fillRect(px + 8, py + 6, 8, 4);
    } else if (tipo === TIPOS_TILE.ARBUSTO) {
      ctx.fillStyle = '#15803d';
      ctx.fillRect(px + 7, py + 15, 18, 12);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(px + 9, py + 16, 12, 6);
    } else if (tipo === TIPOS_TILE.PEDRA) {
      ctx.fillStyle = corBase;
      ctx.fillRect(px + 4, py + 8, 24, 19);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(px + 6, py + 9, 10, 5);
    } else {
      ctx.fillStyle = corBase;
      ctx.fillRect(px + 2, py + 3, 28, 25);
      ctx.fillStyle = corDetalhe;
      ctx.fillRect(px + 3, py + 3, 26, 9);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(px + 12, py + 18, 8, 10);
    }
  }

  criarPlaceholderSpritesheet(chave, frameWidth = 32, frameHeight = 32, camada = 'corpo') {
    if (this.scene.textures.exists(chave)) return chave;

    const colunas = camada === 'completo' ? 4 : 3;
    const linhas = camada === 'completo' ? 5 : 4;
    const canvas = document.createElement('canvas');
    canvas.width = frameWidth * colunas;
    canvas.height = frameHeight * linhas;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    for (let row = 0; row < linhas; row++) {
      for (let col = 0; col < colunas; col++) {
        const ox = col * frameWidth;
        const oy = row * frameHeight;
        const shiftY = col === 1 ? -1 : col === 2 ? 1 : 0;
        this.desenharCamadaPlaceholder(ctx, ox, oy + shiftY, camada, row);
      }
    }

    const textura = this.scene.textures.addCanvas(chave, canvas);
    for (let row = 0; row < linhas; row++) {
      for (let col = 0; col < colunas; col++) {
        const idx = row * colunas + col;
        textura.add(idx, 0, col * frameWidth, row * frameHeight, frameWidth, frameHeight);
      }
    }

    return chave;
  }

  desenharCamadaPlaceholder(ctx, ox, oy, camada, dirRow) {
    if (camada === 'completo') {
      // Protagonista pirata completo (sombra, chapéu de palha, rosto, colete vermelho, calça azul)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(ox + 6, oy + 28, 20, 4);
      // Chapéu de palha
      ctx.fillStyle = '#facc15';
      ctx.fillRect(ox + 6, oy + 4, 20, 3);
      ctx.fillRect(ox + 10, oy + 2, 12, 3);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(ox + 10, oy + 4, 12, 1);
      // Cabeça
      ctx.fillStyle = '#f1c27d';
      ctx.fillRect(ox + 10, oy + 7, 12, 8);
      if (dirRow !== 1) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(ox + 12, oy + 10, 2, 2);
        ctx.fillRect(ox + 18, oy + 10, 2, 2);
      }
      // Colete vermelho e braços
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(ox + 8, oy + 15, 16, 8);
      ctx.fillStyle = '#f1c27d';
      ctx.fillRect(ox + 6, oy + 16, 2, 6);
      ctx.fillRect(ox + 24, oy + 16, 2, 6);
      // Calça azul
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(ox + 10, oy + 23, 5, 5);
      ctx.fillRect(ox + 17, oy + 23, 5, 5);
    } else if (camada === 'corpo') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(ox + 7, oy + 27, 18, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + 10, oy + 6, 12, 10);
      ctx.fillRect(ox + 8, oy + 16, 16, 8);
      ctx.fillRect(ox + 10, oy + 24, 4, 4);
      ctx.fillRect(ox + 18, oy + 24, 4, 4);
      if (dirRow !== 1) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(ox + 12, oy + 10, 2, 2);
        ctx.fillRect(ox + 18, oy + 10, 2, 2);
      }
    } else if (camada === 'cabelo') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + 9, oy + 4, 14, 5);
    } else if (camada === 'roupas') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + 8, oy + 16, 16, 7);
    } else if (camada === 'chapeus') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + 7, oy + 3, 18, 3);
      ctx.fillRect(ox + 10, oy + 1, 12, 3);
    } else if (camada === 'armas') {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(ox + 24, oy + 12, 2, 12);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(ox + 22, oy + 18, 6, 2);
    }
  }
}
