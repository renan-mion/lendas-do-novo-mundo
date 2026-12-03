/**
 * Resolve sucesso/falha da tentativa de pesca considerando frequência do ponto,
 * dificuldade da espécie e destreza/sabedoria do jogador.
 */
export class FishingResolver {
  calcularChanceSucesso(jogador, ponto) {
    const freq = ponto?.frequencia ?? 0.85;
    const dif = ponto?.dificuldade ?? 1;
    const sab = jogador?.atributos?.sabedoria ?? 10;
    const des = jogador?.atributos?.destreza ?? 10;
    const bonusAttr = Math.max(0, (sab - 10) * 0.015 + (des - 10) * 0.015);
    const chance = freq - (dif - 1) * 0.1 + bonusAttr;
    return Number(Math.max(0.25, Math.min(0.98, chance)).toFixed(4));
  }
}
