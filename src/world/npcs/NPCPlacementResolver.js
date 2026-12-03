import { SpawnValidator } from '../maps/SpawnValidator.js';

/**
 * Resolve posicionamento seguro em terra firme, disponibilidade condicional
 * (incluindo conquista da ilha) e adaptação territorial dos NPCs.
 */
export class NPCPlacementResolver {
  constructor(spawnValidator = new SpawnValidator()) {
    this.spawnValidator = spawnValidator;
  }

  avaliarDisponibilidade(npcDef, contexto = {}) {
    const cond = npcDef.condicoesDisponibilidade || {};
    if (cond.requerIlhaConquistada && !contexto.ilhaConquistada) {
      return false;
    }
    if (cond.nivelMinimo && (contexto.nivelJogador || 1) < cond.nivelMinimo) {
      return false;
    }
    if (cond.faccaoExclusiva && contexto.faccaoJogador && cond.faccaoExclusiva !== contexto.faccaoJogador) {
      return false;
    }
    return true;
  }

  resolverCoordenadaSegura(npcDef, mapaDados) {
    if (!mapaDados?.camadas?.colisao) {
      return { x: npcDef.x, y: npcDef.y };
    }
    try {
      const res = this.spawnValidator.resolverSpawnSeguro(mapaDados, { x: npcDef.x, y: npcDef.y });
      return { x: res.x, y: res.y };
    } catch {
      return { x: npcDef.x, y: npcDef.y };
    }
  }
}
