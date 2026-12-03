export class HakiTrainingReward {
  constructor(unlockResolver, progressionManager, abilityResolver) {
    this.unlockResolver = unlockResolver;
    this.progressionManager = progressionManager;
    this.abilityResolver = abilityResolver;
  }

  aplicarRecompensa(jogador, sessao, treinador) {
    let resultadoHaki = null;

    if (sessao.tipoSessao === 'desbloqueio') {
      resultadoHaki = this.unlockResolver.desbloquear(jogador, sessao.hakiId, {
        viaTreinamento: true,
        origem: `treinamento:${treinador?.id || sessao.treinadorId}`
      });
      if (!resultadoHaki.ok) {
        return resultadoHaki;
      }
    } else if (sessao.tipoSessao === 'evolucao') {
      resultadoHaki = this.progressionManager.evoluir(
        jogador,
        sessao.hakiId,
        sessao.xpDominioConcedido || 50
      );
      if (!resultadoHaki.ok) {
        return resultadoHaki;
      }
    }

    const habilidadesNovas = this.abilityResolver.desbloquearHabilidadesDisponiveis(jogador);

    return {
      ok: true,
      haki: resultadoHaki?.haki || null,
      niveisDominioGanhos: resultadoHaki?.niveisGanhos || 0,
      habilidadesDesbloqueadas: habilidadesNovas,
      xpPersonagemConcedido: sessao.xpPersonagemConcedido || 0
    };
  }
}
