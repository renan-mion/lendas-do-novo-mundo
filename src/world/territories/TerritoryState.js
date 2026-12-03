/**
 * Mantém o estado dinâmico de controle e libertação de uma região/território.
 */
export class TerritoryState {
  constructor(definicao) {
    this.regiaoId = definicao.id;
    this.ilhaId = definicao.ilhaId;
    this.faccaoControladora = definicao.faccaoControladoraInicial;
    this.libertada = definicao.faccaoControladoraInicial === 'neutra';
    this.miniChefeDerrotado = false;
    this.disputaAtiva = false;
  }

  serializar() {
    return {
      regiaoId: this.regiaoId,
      ilhaId: this.ilhaId,
      faccaoControladora: this.faccaoControladora,
      libertada: this.libertada,
      miniChefeDerrotado: this.miniChefeDerrotado,
      disputaAtiva: this.disputaAtiva
    };
  }

  restaurar(dados) {
    if (!dados) return;
    this.faccaoControladora = dados.faccaoControladora ?? this.faccaoControladora;
    this.libertada = Boolean(dados.libertada);
    this.miniChefeDerrotado = Boolean(dados.miniChefeDerrotado);
    this.disputaAtiva = Boolean(dados.disputaAtiva);
  }
}
