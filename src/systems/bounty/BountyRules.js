import bountyRewardsConfig from '../../data/progression/bounty_rewards.json';

/**
 * Regras e parâmetros configuráveis do sistema de recompensas pela cabeça.
 */
export class BountyRules {
  constructor(configCustom = null) {
    this.config = structuredClone(configCustom || bountyRewardsConfig);
  }

  obterRecompensaInicial() {
    return this.config.recompensaInicialCapitao ?? 0;
  }

  obterPrimeiraRecompensaMinima() {
    return this.config.primeiraRecompensaMinima ?? 1500000;
  }

  obterBaseCategoriaIlha(categoriaTamanho) {
    return this.config.aumentoBasePorCategoriaIlha?.[categoriaTamanho] ?? 1500000;
  }

  obterMultiplicadorDificuldade(dificuldadeGeral) {
    return this.config.multiplicadorDificuldadeConfronto?.[dificuldadeGeral] ?? 1.0;
  }

  obterMultiplicadorTerritorio(marId) {
    return this.config.multiplicadorImportanciaTerritorio?.[marId] ?? 1.0;
  }

  obterBonusAcao(tipoAcao) {
    return this.config.bonusPorAcao?.[tipoAcao] ?? 0.25;
  }

  obterFatorProgressaoRecompensa(recompensaAtual) {
    const faixas = this.config.fatorDiminuicaoRecompensaAlta || [];
    const encontrada = faixas.find((f) => recompensaAtual >= f.limite);
    return encontrada ? encontrada.fator : 1.0;
  }

  classificarNotoriedade(recompensaAtual) {
    const faixas = [...(this.config.faixasReacaoMundo || [])].sort((a, b) => b.min - a.min);
    const faixa = faixas.find((f) => recompensaAtual >= f.min) || {
      id: 'desconhecido',
      rotulo: 'Novato Desconhecido',
      hostilidadeMarinha: 1,
      respeitoPirata: 0,
      interesseCacadores: 0
    };
    return structuredClone(faixa);
  }
}
