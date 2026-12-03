export class HakiTrainingSession {
  constructor({
    sessaoId,
    hakiId,
    tipoSessao,
    treinadorId,
    custoBerries = 0,
    custoEnergia = 0,
    xpDominioGanho = 0,
    xpPersonagemGanho = 0,
    realizadaEm = new Date().toISOString()
  }) {
    this.sessaoId = sessaoId;
    this.hakiId = hakiId;
    this.tipoSessao = tipoSessao;
    this.treinadorId = treinadorId;
    this.custoBerries = custoBerries;
    this.custoEnergia = custoEnergia;
    this.xpDominioGanho = xpDominioGanho;
    this.xpPersonagemGanho = xpPersonagemGanho;
    this.realizadaEm = realizadaEm;
  }

  toJSON() {
    return {
      sessaoId: this.sessaoId,
      hakiId: this.hakiId,
      tipoSessao: this.tipoSessao,
      treinadorId: this.treinadorId,
      custoBerries: this.custoBerries,
      custoEnergia: this.custoEnergia,
      xpDominioGanho: this.xpDominioGanho,
      xpPersonagemGanho: this.xpPersonagemGanho,
      realizadaEm: this.realizadaEm
    };
  }
}
