import questsData from '../../data/quests/quests_catalog.json';

/**
 * Registro centralizado de definições de missões principais e secundárias.
 */
export class QuestRegistry {
  constructor(missoesCustom = null) {
    this.missoes = new Map();
    const lista = missoesCustom || questsData.missoes || [];
    for (const m of lista) {
      this.registrar(m);
    }
  }

  registrar(missao) {
    if (!missao?.id || !missao?.titulo) {
      throw new Error('QuestRegistry.registrar requer id e titulo.');
    }
    this.missoes.set(missao.id, structuredClone(missao));
  }

  obter(missaoId) {
    const m = this.missoes.get(missaoId);
    return m ? structuredClone(m) : null;
  }

  listarTodas() {
    return [...this.missoes.values()].map((m) => structuredClone(m));
  }
}
