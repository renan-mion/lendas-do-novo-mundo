/**
 * Calcula atributos efetivos das embarcações combinando modelo base,
 * melhorias instaladas, tripulação alocada e condições climáticas.
 */
export class ShipStatsResolver {
  resolverAtributos(navio, modeloBase = null) {
    const base = modeloBase || navio || {};
    const melhorias = navio?.melhorias || {};
    const tripulacaoQtd = Array.isArray(navio?.tripulacao) ? navio.tripulacao.length : 0;

    const bonusCasco = melhorias.cascoReforcado ? 40 : 0;
    const bonusArmadura = melhorias.cascoReforcado ? 4 : 0;
    const bonusVelocidade = (melhorias.velasOceano ? 30 : 0) + tripulacaoQtd * 2;
    const bonusCanhao = melhorias.canhoesReforcados ? 8 : 0;

    const cascoMax = (base.resistencia || navio?.cascoMax || 100) + bonusCasco;
    const velocidadeEfetiva = (base.velocidade || navio?.velocidadeBase || 150) + bonusVelocidade;
    const armaduraEfetiva = (base.armaduraCasco ?? navio?.armaduraCasco ?? 6) + bonusArmadura;
    const capacidadeTripulacao = base.capacidadeTripulacao || navio?.capacidadeTripulacao || 6;

    const armamentos = (navio?.armamentos || base.armamentos || []).map((arma) => ({
      ...structuredClone(arma),
      danoEfetivo: (arma.danoBase || 15) + bonusCanhao
    }));

    const poderFogoTotal = armamentos.reduce((acc, a) => acc + (a.danoEfetivo || 0), 0);

    return {
      cascoMax,
      velocidadeEfetiva,
      armaduraEfetiva,
      capacidadeTripulacao,
      armamentos,
      poderFogoTotal,
      evasaoBase: Math.min(0.45, Math.max(0.05, (velocidadeEfetiva - 120) / 300))
    };
  }
}
