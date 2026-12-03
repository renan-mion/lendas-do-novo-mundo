import ingredientsData from '../../data/items/food/ingredients.json';
import recipesData from '../../data/items/food/recipes.json';
import preparedFoodsData from '../../data/items/food/prepared_foods.json';

/**
 * Registro central de ingredientes, receitas culinárias e alimentos preparados.
 * Separa claramente ingredientes brutos de pratos preparados.
 */
export class FoodRegistry {
  constructor(opcoes = {}) {
    this.ingredientes = new Map();
    this.alimentosPreparados = new Map();
    this.receitas = new Map();

    (opcoes.ingredientes || ingredientsData).forEach((i) => this.registrarIngrediente(i));
    (opcoes.alimentosPreparados || preparedFoodsData).forEach((p) =>
      this.registrarAlimentoPreparado(p)
    );
    (opcoes.receitas || recipesData).forEach((r) => this.registrarReceita(r));
  }

  registrarIngrediente(item) {
    if (!item?.id) throw new Error('Ingrediente sem id.');
    this.ingredientes.set(item.id, structuredClone(item));
    return true;
  }

  registrarAlimentoPreparado(alimento) {
    if (!alimento?.id) throw new Error('Alimento preparado sem id.');
    this.alimentosPreparados.set(alimento.id, structuredClone(alimento));
    return true;
  }

  registrarReceita(receita) {
    if (!receita?.id) throw new Error('Receita sem id.');
    this.receitas.set(receita.id, structuredClone(receita));
    return true;
  }

  obterIngrediente(id) {
    const i = this.ingredientes.get(id);
    return i ? structuredClone(i) : null;
  }

  listarIngredientes() {
    return [...this.ingredientes.values()].map((i) => structuredClone(i));
  }

  obterAlimentoPreparado(id) {
    const p = this.alimentosPreparados.get(id);
    return p ? structuredClone(p) : null;
  }

  listarAlimentosPreparados() {
    return [...this.alimentosPreparados.values()].map((p) => structuredClone(p));
  }

  obterItemAlimentar(id) {
    return this.obterAlimentoPreparado(id) || this.obterIngrediente(id);
  }

  obterReceita(receitaId) {
    const r = this.receitas.get(receitaId);
    return r ? structuredClone(r) : null;
  }

  listarReceitas() {
    return [...this.receitas.values()].map((r) => structuredClone(r));
  }
}
