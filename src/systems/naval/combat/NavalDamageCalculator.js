/**
 * Calcula precisão, esquiva naval e dano de artilharia sem duplicar regras de combate terrestre.
 */
export class NavalDamageCalculator {
  calcularAcertoEDano({
    atacante,
    defensor,
    arma,
    distancia = 3,
    manobraEvasivaDefensor = false,
    bonusAtirador = 0,
    bonusDanoFixo = 0,
    bonusEvasaoDefensor = 0,
    rng = Math.random
  }) {
    const alcance = arma?.alcance ?? 4;
    const penalidadeDistancia = Math.max(0, (distancia - 1) * 0.06);
    const velDef = defensor?.velocidadeEfetiva || defensor?.velocidadeBase || 145;
    const esquivaDef = Math.min(0.35, Math.max(0.04, (velDef - 130) / 350));
    const bonusEvasao = (manobraEvasivaDefensor ? 0.28 : 0) + Math.max(0, bonusEvasaoDefensor);

    const chanceAcerto = Math.max(
      0.2,
      Math.min(0.95, 0.86 - penalidadeDistancia - esquivaDef - bonusEvasao + bonusAtirador)
    );

    if (rng() > chanceAcerto) {
      return {
        acertou: false,
        danoBruto: 0,
        chanceAcerto: Number(chanceAcerto.toFixed(3))
      };
    }

    const baseArma = arma?.danoEfetivo || arma?.danoBase || 18;
    const variacao = 0.9 + rng() * 0.25;
    const bonusProximidade = distancia <= 2 && alcance >= 3 ? 1.1 : 1.0;
    const danoBruto = Math.max(4, Math.round(baseArma * variacao * bonusProximidade) + Math.max(0, bonusDanoFixo));

    return {
      acertou: true,
      danoBruto,
      chanceAcerto: Number(chanceAcerto.toFixed(3))
    };
  }
}
