import clothingCatalog from '../../../../data/character/clothing/clothing_catalog.json';

/**
 * Catálogo central de peças de vestuário e acessórios independentes do sprite-base.
 */
export class ClothingRegistry {
  constructor(pecasCustom = null) {
    this.pecas = new Map();
    const lista = pecasCustom || clothingCatalog.pecas || [];
    for (const peca of lista) {
      this.registrar(peca);
    }
  }

  registrar(peca) {
    if (!peca?.id || !peca?.categoria) {
      throw new Error('Peça de vestuário deve conter id e categoria.');
    }
    this.pecas.set(peca.id, structuredClone(peca));
  }

  obter(pecaId) {
    const p = this.pecas.get(pecaId);
    return p ? structuredClone(p) : null;
  }

  listarTodas() {
    return [...this.pecas.values()].map((p) => structuredClone(p));
  }

  listarPorCategoria(categoria) {
    return this.listarTodas().filter((p) => p.categoria === categoria);
  }
}
