import bountyRewardsConfig from '../../../data/progression/bounty_rewards.json';

/**
 * Regras de limitação e pesos para recompensas individuais dos tripulantes.
 */
export class CrewBountyRules {
  constructor(configCustom = null) {
    const cfg = configCustom || bountyRewardsConfig;
    this.regras = structuredClone(cfg.regrasTripulacao || {});
  }

  obterTetoProporcionalCapitao() {
    return this.regras.tetoProporcionalCapitao ?? 0.85;
  }

  obterRecompensaMinimaAtiva() {
    return this.regras.recompensaMinimaAtiva ?? 100000;
  }

  aplicarTetoCapitao(valorCalculado, recompensaCapitao) {
    if (!recompensaCapitao || recompensaCapitao <= 0) {
      return 0;
    }
    const teto = Math.floor((recompensaCapitao * this.obterTetoProporcionalCapitao()) / 100000) * 100000;
    const minimo = Math.min(teto, this.obterRecompensaMinimaAtiva());
    return Math.max(minimo, Math.min(valorCalculado, teto));
  }
}
