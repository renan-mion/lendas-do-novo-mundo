/**
 * Carrega e descarrega dinamicamente apenas os objetos e entidades
 * pertencentes aos chunks visíveis/ativos, evitando instanciar dezenas de milhares
 * de sprites simultaneamente em mapas de 100x100 até 400x400 tiles.
 */
export class RegionLoader {
  constructor(chunkManager, mapRenderer) {
    this.chunkManager = chunkManager;
    this.mapRenderer = mapRenderer;
    this.spritesPorChunk = new Map();
  }

  sincronizarRegiao(mapaDados, focoTileX, focoTileY, raioChunks = 2) {
    const delta = this.chunkManager.atualizarJanelaAtiva(
      focoTileX,
      focoTileY,
      mapaDados.largura,
      mapaDados.altura,
      raioChunks
    );

    for (const chaveDescarregar of delta.descarregadosAgora) {
      this.descarregarChunk(chaveDescarregar);
    }

    for (const limites of delta.carregadosAgora) {
      this.carregarChunk(mapaDados, limites);
    }

    return delta;
  }

  carregarChunk(mapaDados, limites) {
    const chave = this.chunkManager.chaveChunk(limites.cx, limites.cy);
    if (this.spritesPorChunk.has(chave)) return;

    const criados = this.mapRenderer.renderizarSubRegiao(
      mapaDados,
      limites.inicioX,
      limites.inicioY,
      limites.fimX,
      limites.fimY,
      { incluirObjetosCenario: true }
    );
    this.spritesPorChunk.set(chave, criados);
  }

  descarregarChunk(chaveChunk) {
    const lista = this.spritesPorChunk.get(chaveChunk);
    if (!lista) return;
    for (const obj of lista) {
      obj.destroy?.();
    }
    this.spritesPorChunk.delete(chaveChunk);
  }

  obterTotalSpritesAtivos() {
    let total = 0;
    for (const lista of this.spritesPorChunk.values()) {
      total += lista.length;
    }
    return total;
  }

  obterMetricasStreaming() {
    return {
      chunksAtivos: this.spritesPorChunk.size,
      spritesAtivos: this.obterTotalSpritesAtivos()
    };
  }

  limpar() {
    for (const chave of [...this.spritesPorChunk.keys()]) {
      this.descarregarChunk(chave);
    }
    this.chunkManager.limpar();
  }
}
