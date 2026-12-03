import { NPCRegistry } from './NPCRegistry.js';
import { NPCStateManager } from './NPCStateManager.js';
import { NPCPlacementResolver } from './NPCPlacementResolver.js';
import { NPCSpawner } from './NPCSpawner.js';
import { NPCInteractionService } from './NPCInteractionService.js';

/**
 * Orquestrador modular de NPCs distribuídos pelo mundo:
 * gerencia catálogo, estado persistente, disponibilidade territorial e interações.
 */
export class WorldNPCManager {
  constructor(opcoes = {}) {
    this.registry = opcoes.registry || new NPCRegistry();
    this.stateManager = opcoes.stateManager || new NPCStateManager();
    this.placementResolver = opcoes.placementResolver || new NPCPlacementResolver();
    this.spawner = new NPCSpawner(this.registry, this.stateManager, this.placementResolver);
    this.interactionService = new NPCInteractionService(
      this.registry,
      this.stateManager,
      opcoes.questManager || null,
      opcoes.playerService || null
    );
  }

  vincularServicos({ questManager, playerService }) {
    if (questManager) this.interactionService.questManager = questManager;
    if (playerService) this.interactionService.playerService = playerService;
  }

  resolverNpcsParaMapa(mapaDados, contexto = {}) {
    const baseMapa = structuredClone(mapaDados.npcs || []);
    const extrasMundo = this.spawner.obterNpcsAtivosParaIlha(mapaDados.id, mapaDados, contexto);
    const idsExistentes = new Set(baseMapa.map((n) => n.id));
    for (const ext of extrasMundo) {
      if (!idsExistentes.has(ext.id)) {
        baseMapa.push(ext);
      }
    }
    return baseMapa;
  }

  serializar() {
    return this.stateManager.serializar();
  }

  restaurar(dadosSalvos) {
    this.stateManager.restaurar(dadosSalvos);
  }
}
