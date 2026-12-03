import { AbilityValidator, ORIGENS_HABILIDADE } from './AbilityValidator.js';

/**
 * Catálogo central de habilidades. Habilidades de raça e classe vêm de
 * racas_classes.json; as convencionais, de habilidades_convencionais.json.
 * Habilidades de Akuma no Mi e Haki poderão ser registradas aqui no futuro.
 */
export class AbilityRegistry {
  constructor(validator = new AbilityValidator()) {
    this.validator = validator;
    this.habilidades = new Map();
  }

  registrar(definicao) {
    const { valido, erros } = this.validator.validarDefinicao(definicao);
    if (!valido) throw new Error(erros.join(' '));
    if (this.habilidades.has(definicao.id)) return false;
    this.habilidades.set(definicao.id, structuredClone(definicao));
    return true;
  }

  registrarRacasEClasses(racasClasses) {
    (racasClasses?.racas || []).forEach((raca) => {
      (raca.habilidades || []).forEach((hab) => {
        this.registrar({ ...hab, origem: ORIGENS_HABILIDADE.RACA, requisitos: { racas: [raca.id] } });
      });
    });
    (racasClasses?.classes || []).forEach((classe) => {
      (classe.habilidades || []).forEach((hab) => {
        this.registrar({ ...hab, origem: ORIGENS_HABILIDADE.CLASSE, requisitos: { classes: [classe.id] } });
      });
    });
  }

  registrarConvencionais(lista = []) {
    lista.forEach((hab) => this.registrar({ ...hab, origem: ORIGENS_HABILIDADE.CONVENCIONAL }));
  }

  obter(id) {
    const hab = this.habilidades.get(id);
    return hab ? structuredClone(hab) : null;
  }

  listar(filtro = {}) {
    return [...this.habilidades.values()]
      .filter((h) => !filtro.origem || h.origem === filtro.origem)
      .map((h) => structuredClone(h));
  }
}
