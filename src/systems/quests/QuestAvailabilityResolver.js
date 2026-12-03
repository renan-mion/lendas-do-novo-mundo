/**
 * Avalia se uma missão pode ser ofertada/aceita conforme histórico,
 * nível do jogador, ilha conquistada e pré-requisitos configurados.
 */
export class QuestAvailabilityResolver {
  podeAceitar(missaoDef, stateManager, contexto = {}) {
    if (!missaoDef) return false;
    if (stateManager.concluidas.includes(missaoDef.id)) return false;
    if (stateManager.ativas.some((m) => m.id === missaoDef.id)) return false;

    const req = missaoDef.requisitos || {};
    if (req.nivelMinimo && (contexto.nivelJogador || 1) < req.nivelMinimo) {
      return false;
    }
    if (req.missaoAnteriorConcluida && !stateManager.concluidas.includes(req.missaoAnteriorConcluida)) {
      return false;
    }
    if (req.ilhaConquistada && !contexto.ilhasConquistadas?.includes(req.ilhaConquistada)) {
      return false;
    }
    return true;
  }
}
