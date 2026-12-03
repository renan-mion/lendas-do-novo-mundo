import huntingData from '../../../data/gathering/hunting_animals.json';

/**
 * Registro de animais selvagens das ilhas com comportamento, habitat,
 * agressividade e tabela de recursos obtidos.
 */
export class AnimalRegistry {
  constructor(dadosCustom = null) {
    const fonte = dadosCustom || huntingData;
    this.animais = new Map();
    (fonte.animais || []).forEach((a) => this.registrar(a));
  }

  registrar(animal) {
    if (!animal?.id) throw new Error('Definição de animal sem id.');
    this.animais.set(animal.id, structuredClone(animal));
    return true;
  }

  obter(animalId) {
    const a = this.animais.get(animalId);
    return a ? structuredClone(a) : null;
  }

  listarPorHabitat(habitat) {
    return [...this.animais.values()]
      .filter((a) => !habitat || (a.habitat || []).includes(habitat))
      .map((a) => structuredClone(a));
  }

  listarTodos() {
    return [...this.animais.values()].map((a) => structuredClone(a));
  }
}
