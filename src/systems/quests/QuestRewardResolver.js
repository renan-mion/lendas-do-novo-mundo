/**
 * Aplica recompensas de missões concluídas (XP, Berries, Itens e Fama).
 */
export class QuestRewardResolver {
  concederRecompensas(missao, playerService, inventorySystem, reputationSystem) {
    const rec = missao.recompensas || {};
    const jogador = playerService.obterEstado();
    if (rec.berries) jogador.berries += rec.berries;
    if (rec.xp) playerService.concederXp(rec.xp);
    if (rec.itemId && inventorySystem) {
      inventorySystem.adicionarItem(jogador, rec.itemId, 1);
    }
    if (rec.fama && reputationSystem) {
      reputationSystem.registrarFeito(jogador.faccao, rec.fama, missao.titulo);
    }
    return rec;
  }
}
