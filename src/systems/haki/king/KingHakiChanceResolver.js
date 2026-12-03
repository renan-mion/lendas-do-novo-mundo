import kingHakiConfig from '../../../data/powers/haki/king_haki_chance.json';

/**
 * Calcula deterministicamente a probabilidade de despertar do Haki do Rei
 * com base no nível atual, faixas de bônus, atributos de vontade e teto máximo.
 */
export class KingHakiChanceResolver {
  constructor(config = kingHakiConfig) {
    this.config = structuredClone(config);
  }

  calcularChance(jogador) {
    const nivel = jogador?.nivel || 1;
    const nivelInicial = this.config.nivelInicialElegibilidade || 5;

    if (nivel < nivelInicial) {
      return 0;
    }

    const niveisAcima = Math.max(0, nivel - nivelInicial);
    let chance = (this.config.chanceInicial || 0.03) + niveisAcima * (this.config.incrementoPorNivel || 0.025);

    for (const faixa of this.config.faixasBonusNivel || []) {
      if (nivel >= faixa.nivelMin && nivel <= faixa.nivelMax) {
        chance += faixa.bonusFaixa || 0;
      }
    }

    const carisma = jogador?.atributos?.carisma ?? 10;
    const bonusCarisma = this.config.condicoesAdicionais?.bonusPorCarismaAcimaDe14 || 0;
    if (carisma > 14 && bonusCarisma > 0) {
      chance += (carisma - 14) * bonusCarisma;
    }

    const teto = this.config.limiteMaximoChance ?? 0.45;
    const chanceLimitada = Math.min(teto, Math.max(0, chance));
    return Number(chanceLimitada.toFixed(6));
  }
}
