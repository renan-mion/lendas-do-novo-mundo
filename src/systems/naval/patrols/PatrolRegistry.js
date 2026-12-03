import navyPatrolsData from '../../../data/world/ships/navy_patrols.json';

/**
 * Registro configurável de patrulhas da Marinha por região marítima.
 */
export class PatrolRegistry {
  constructor(dadosCustom = null) {
    this.dadosRegioes = structuredClone(dadosCustom?.regioes || navyPatrolsData.regioes || {});
  }

  obterConfigRegiao(regiao) {
    const cfg = this.dadosRegioes[regiao];
    return cfg ? structuredClone(cfg) : null;
  }

  listarPatrulhasPorRegiao(regiao) {
    const cfg = this.dadosRegioes[regiao];
    return cfg ? structuredClone(cfg.patrulhas || []) : [];
  }

  obterDefinicaoPatrulha(patrulhaId) {
    for (const cfg of Object.values(this.dadosRegioes)) {
      const encontrada = (cfg.patrulhas || []).find((p) => p.id === patrulhaId);
      if (encontrada) return structuredClone(encontrada);
    }
    return null;
  }

  registrarPatrulhaNaRegiao(regiao, definicao) {
    if (!this.dadosRegioes[regiao]) {
      this.dadosRegioes[regiao] = {
        taxaSpawnBase: 0.35,
        modificadorVisibilidade: 1.0,
        modificadorDeteccaoRegiao: 1.0,
        patrulhas: []
      };
    }
    this.dadosRegioes[regiao].patrulhas.push(structuredClone(definicao));
    return true;
  }
}
