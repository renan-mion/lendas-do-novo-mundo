/**
 * Calcula atributos escalonados de chefes e mini chefes conforme categoria da ilha,
 * nível configurado e multiplicador de dificuldade.
 */
export class BossDifficultyResolver {
  constructor(sizeResolver) {
    this.sizeResolver = sizeResolver;
  }

  resolverStatusChefe(definicaoChefe, definicaoIlha) {
    const params = this.sizeResolver.calcularParametrosDificuldade(
      definicaoIlha.categoriaTamanho,
      definicaoChefe.nivel || definicaoIlha.nivelChefe,
      definicaoIlha.multiplicadorDificuldade ?? 1.0
    );

    const fator = params.fatorDificuldade;
    const hpBase = definicaoChefe.hpMax || 40;
    const danoBase = definicaoChefe.danoBase || 8;
    const defesaBase = definicaoChefe.defesa || 12;

    return {
      nivel: params.nivelChefe,
      fatorDificuldade: fator,
      hpMax: Math.round(hpBase * fator),
      danoBase: Math.round(danoBase * (1 + (fator - 1) * 0.65)),
      defesa: defesaBase + Math.floor((fator - 1) * 4)
    };
  }
}
