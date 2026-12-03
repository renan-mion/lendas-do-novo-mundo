import worldNpcsData from '../../data/world/npcs/world_npcs.json';

/**
 * Catálogo centralizado de NPCs distribuídos pelo mundo.
 */
export class NPCRegistry {
  constructor(npcsCustom = null) {
    this.npcs = new Map();
    const lista = npcsCustom || worldNpcsData.npcs || [];
    for (const npc of lista) {
      this.registrar(npc);
    }
  }

  registrar(npc) {
    if (!npc?.id || !npc?.nome) {
      throw new Error('NPCRegistry.registrar requer id e nome.');
    }
    this.npcs.set(npc.id, structuredClone(npc));
  }

  obter(npcId) {
    const n = this.npcs.get(npcId);
    return n ? structuredClone(n) : null;
  }

  listarPorIlha(ilhaId) {
    return [...this.npcs.values()]
      .filter((n) => n.ilhaId === ilhaId)
      .map((n) => structuredClone(n));
  }

  listarTodos() {
    return [...this.npcs.values()].map((n) => structuredClone(n));
  }
}
