import islandSizesData from '../../data/world/island_sizes.json';

/**
 * Resolve categorias de tamanho de ilhas, faixas de nível do chefe principal,
 * quantidade de regiões/mini chefes sugeridas e multiplicadores de dificuldade.
 */
export class IslandSizeResolver {
  constructor(categoriasCustom = null) {
    this.categorias = structuredClone(categoriasCustom || islandSizesData.categorias || {});
  }

  obterCategoria(categoriaId) {
    const cat = this.categorias[categoriaId];
    if (!cat) {
      throw new Error(`Categoria de tamanho de ilha desconhecida: "${categoriaId}".`);
    }
    return structuredClone(cat);
  }

  listarCategorias() {
    return Object.values(this.categorias).map((c) => structuredClone(c));
  }

  inferirCategoriaPorNivel(nivelRecomendado = 1) {
    const lista = Object.values(this.categorias);
    const encontrada = lista.find(
      (c) => nivelRecomendado >= c.nivelChefeMin && nivelRecomendado <= c.nivelChefeMax
    );
    return encontrada ? structuredClone(encontrada) : structuredClone(this.categorias.ilhota);
  }

  resolverNivelChefe(categoriaId, nivelConfigurado = null, variacao = 0.5) {
    const cat = this.obterCategoria(categoriaId);
    if (typeof nivelConfigurado === 'number') {
      return Math.max(cat.nivelChefeMin, Math.min(cat.nivelChefeMax, Math.round(nivelConfigurado)));
    }
    const amplitude = cat.nivelChefeMax - cat.nivelChefeMin;
    return cat.nivelChefeMin + Math.round(amplitude * Math.max(0, Math.min(1, variacao)));
  }

  calcularParametrosDificuldade(categoriaId, nivelChefe, multCustom = 1.0) {
    const cat = this.obterCategoria(categoriaId);
    const amplitude = Math.max(1, cat.nivelChefeMax - cat.nivelChefeMin);
    const progressoFaixa = Math.max(0, Math.min(1, (nivelChefe - cat.nivelChefeMin) / amplitude));
    const fatorDificuldade = Number(
      (cat.multiplicadorAtributos * (1 + progressoFaixa * 0.25) * multCustom).toFixed(3)
    );

    return {
      categoriaId: cat.id,
      nomeCategoria: cat.nome,
      dificuldadeGeral: cat.dificuldadeGeral,
      nivelChefe,
      fatorDificuldade,
      multiplicadorRecompensas: cat.multiplicadorRecompensas,
      recompensasBase: structuredClone(cat.recompensasBase)
    };
  }
}
