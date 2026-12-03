import { DetectionRules } from './DetectionRules.js';

/**
 * Calcula a probabilidade de uma patrulha da Marinha avistar o navio do jogador
 * levando em conta distância, região marítima, clima/visibilidade,
 * características da embarcação, presença da patrulha e recompensa pela cabeça.
 */
export class DetectionChanceResolver {
  constructor(rules = new DetectionRules()) {
    this.rules = rules;
  }

  calcularChanceDeteccao({
    patrulha,
    distancia,
    regiao,
    configRegiao,
    clima,
    navioJogador,
    recompensaCapitao = 0
  }) {
    const alcanceBase = patrulha?.distanciaDeteccao || 4;
    const modVisibilidade =
      (configRegiao?.modificadorVisibilidade ?? 1.0) * this.rules.obterModificadorClima(clima);
    const alcanceEfetivo = Math.max(1.5, alcanceBase * modVisibilidade);

    if (distancia > alcanceEfetivo) {
      return 0;
    }

    // Proximidade normalizada: 1.0 quando distância = 0, decai até 0.15 no limite do alcance
    const fatorProximidade = Math.max(0.15, 1 - (distancia / alcanceEfetivo) * 0.85);
    const modRegiao = configRegiao?.modificadorDeteccaoRegiao ?? 1.0;
    const modNavio = this.rules.obterModificadorEmbarcacao(navioJogador);
    const bonusBounty = this.rules.obterBonusNotoriedade(recompensaCapitao);

    const chanceBruta = fatorProximidade * 0.72 * modRegiao * modNavio + bonusBounty;
    return Number(Math.max(0, Math.min(0.96, chanceBruta)).toFixed(4));
  }
}
