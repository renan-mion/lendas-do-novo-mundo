import fishingData from '../../../data/gathering/fishing_spots.json';

/**
 * Registro de pontos de pesca e espécies configuradas por localidade/bioma.
 */
export class FishingSpotRegistry {
  constructor(dadosCustom = null) {
    const fonte = dadosCustom || fishingData;
    this.especies = new Map();
    this.pontos = new Map();

    (fonte.especies || []).forEach((e) => this.registrarEspecie(e));
    (fonte.pontos || []).forEach((p) => this.registrarPonto(p));
  }

  registrarEspecie(especie) {
    if (!especie?.id) throw new Error('Espécie de peixe sem id.');
    this.especies.set(especie.id, structuredClone(especie));
    return true;
  }

  registrarPonto(ponto) {
    if (!ponto?.id) throw new Error('Ponto de pesca sem id.');
    this.pontos.set(ponto.id, structuredClone(ponto));
    return true;
  }

  obterEspecie(especieId) {
    const e = this.especies.get(especieId);
    return e ? structuredClone(e) : null;
  }

  listarEspecies() {
    return [...this.especies.values()].map((e) => structuredClone(e));
  }

  obterPonto(pontoId) {
    const p = this.pontos.get(pontoId);
    return p ? structuredClone(p) : null;
  }

  listarPontosPorIlha(ilhaId) {
    return [...this.pontos.values()]
      .filter((p) => p.ilhaId === ilhaId)
      .map((p) => structuredClone(p));
  }

  listarTodosPontos() {
    return [...this.pontos.values()].map((p) => structuredClone(p));
  }
}
