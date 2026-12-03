export const TAMANHO_CHUNK_PADRAO = 16;

/**
 * Divide mapas de grande escala (100x100 até 400x400+ tiles) em regiões (chunks),
 * determinando quais chunks devem estar ativos ao redor da câmera/jogador
 * e quais devem ser descarregados da renderização.
 */
export class ChunkManager {
  constructor(tamanhoChunk = TAMANHO_CHUNK_PADRAO) {
    this.tamanhoChunk = tamanhoChunk;
    this.chunksAtivos = new Set();
  }

  coordenadaTileParaChunk(tileX, tileY) {
    return {
      cx: Math.floor(tileX / this.tamanhoChunk),
      cy: Math.floor(tileY / this.tamanhoChunk)
    };
  }

  chaveChunk(cx, cy) {
    return `${cx},${cy}`;
  }

  obterLimitesChunk(cx, cy, larguraMapa, alturaMapa) {
    const inicioX = Math.max(0, cx * this.tamanhoChunk);
    const inicioY = Math.max(0, cy * this.tamanhoChunk);
    const fimX = Math.min(larguraMapa - 1, (cx + 1) * this.tamanhoChunk - 1);
    const fimY = Math.min(alturaMapa - 1, (cy + 1) * this.tamanhoChunk - 1);
    return { cx, cy, inicioX, inicioY, fimX, fimY };
  }

  calcularChunksNoRaio(tileX, tileY, larguraMapa, alturaMapa, raioChunks = 2) {
    const centro = this.coordenadaTileParaChunk(tileX, tileY);
    const maxCx = Math.max(0, Math.ceil(larguraMapa / this.tamanhoChunk) - 1);
    const maxCy = Math.max(0, Math.ceil(alturaMapa / this.tamanhoChunk) - 1);

    const desejados = new Set();
    for (let dy = -raioChunks; dy <= raioChunks; dy++) {
      for (let dx = -raioChunks; dx <= raioChunks; dx++) {
        const cx = centro.cx + dx;
        const cy = centro.cy + dy;
        if (cx >= 0 && cy >= 0 && cx <= maxCx && cy <= maxCy) {
          desejados.add(this.chaveChunk(cx, cy));
        }
      }
    }
    return desejados;
  }

  atualizarJanelaAtiva(tileX, tileY, larguraMapa, alturaMapa, raioChunks = 2) {
    const desejados = this.calcularChunksNoRaio(tileX, tileY, larguraMapa, alturaMapa, raioChunks);
    const carregadosAgora = [];
    const descarregadosAgora = [];

    for (const chave of desejados) {
      if (!this.chunksAtivos.has(chave)) {
        this.chunksAtivos.add(chave);
        const [cx, cy] = chave.split(',').map(Number);
        carregadosAgora.push(this.obterLimitesChunk(cx, cy, larguraMapa, alturaMapa));
      }
    }

    for (const chave of [...this.chunksAtivos]) {
      if (!desejados.has(chave)) {
        this.chunksAtivos.delete(chave);
        descarregadosAgora.push(chave);
      }
    }

    return {
      ativos: [...this.chunksAtivos],
      carregadosAgora,
      descarregadosAgora
    };
  }

  limpar() {
    this.chunksAtivos.clear();
  }
}
