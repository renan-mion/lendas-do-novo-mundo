const CATEGORIAS_LEGADAS = Object.freeze(['top', 'bottom', 'footwear', 'accessory']);
const CATEGORIAS_MODULARES_EXTRAS = Object.freeze([
  'outerwear',
  'cape',
  'gloves',
  'belt',
  'specialOutfit',
  'headgear',
  'eyewear',
  'mask',
  'headAccessory',
  'backGear',
  'backpack'
]);

/**
 * Resolve metadados visuais e caminhos de sprites para as camadas de vestuário
 * (tanto as 4 categorias legadas quanto as categorias modulares expandidas).
 */
export class ClothingLayerResolver {
  constructor(registry) {
    this.registry = registry;
  }

  resolverPecaIndividual(itemSel) {
    if (!itemSel) return null;
    const pecaId = typeof itemSel === 'string' ? itemSel : itemSel?.id;
    const peca = pecaId ? this.registry.obter(pecaId) : null;
    if (!peca) return null;
    const cor = (typeof itemSel === 'object' && itemSel?.cor) || peca?.corPadrao || '#ffffff';

    return {
      id: peca.id,
      nome: peca.nome,
      categoria: peca.categoria,
      subcategoria: peca.subcategoria,
      spriteKey: peca.spriteKey,
      cor
    };
  }

  resolverCamadasVestuario(selecaoVestuario = {}) {
    const camadas = {};
    for (const cat of CATEGORIAS_LEGADAS) {
      camadas[cat] = this.resolverPecaIndividual(selecaoVestuario[cat]);
    }
    return camadas;
  }

  resolverCamadasModularesExtras(selecaoModular = {}) {
    const extras = {};
    for (const cat of CATEGORIAS_MODULARES_EXTRAS) {
      if (selecaoModular[cat]) {
        extras[cat] = this.resolverPecaIndividual(selecaoModular[cat]);
      }
    }
    return extras;
  }
}
