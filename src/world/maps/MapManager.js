import { MapRegistry } from './MapRegistry.js';
import { MapLoader } from './MapLoader.js';
import { InteriorManager } from '../interiors/InteriorManager.js';
import { WorldStateManager } from '../state/WorldStateManager.js';
import { EntranceManager } from '../transitions/EntranceManager.js';
import { TransitionManager } from '../transitions/TransitionManager.js';

/**
 * Orquestrador modular do sistema de mapas de grande escala e interiores.
 * Coordena registro, carregamento, descarregamento, interiores e estado persistente.
 */
export class MapManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.playerService = opcoes.playerService || null;
    this.registry = opcoes.registry || new MapRegistry();
    this.loader = opcoes.loader || new MapLoader();
    this.worldState = opcoes.worldState || new WorldStateManager(this.bus);
    this.interiorManager = opcoes.interiorManager || new InteriorManager(this.registry, this.worldState);
    this.entranceManager = opcoes.entranceManager || new EntranceManager();
    this.transitionManager =
      opcoes.transitionManager ||
      new TransitionManager(this.entranceManager, this.worldState, this.playerService, this.bus);

    this.mapaAtivo = null;
  }

  registrarDefinicaoMapa(id, definicao) {
    this.registry.registrarDefinicao(id, definicao);
    if (definicao?.tipoMapa === 'canonico') {
      this.loader.registrarMapaCanonico?.(id, definicao);
    }
  }

  ehMapaCanonico(id) {
    return Boolean(this.loader.ehMapaCanonico?.(id));
  }

  carregarMapa(configOuId, opcoes = {}) {
    const id = typeof configOuId === 'string' ? configOuId : configOuId?.id || 'foosha_village';

    // Se for um interior solicitado explicitamente
    if (opcoes.tipoInterior) {
      const interior = this.interiorManager.obterOuConstruirInterior(id, opcoes.tipoInterior, opcoes);
      this.entranceManager.registrarEntradasDoMapa(interior);
      this.mapaAtivo = interior;
      return interior;
    }

    // Reutiliza instância ativa se já carregada
    const ativa = this.registry.obterInstanciaAtiva(id);
    if (ativa) {
      this.aplicarEstadoPersistidoMapa(ativa);
      this.mapaAtivo = ativa;
      return ativa;
    }

    const defRegistrada = this.registry.obterDefinicao(id);
    const configFinal =
      typeof configOuId === 'object'
        ? { ...(defRegistrada || {}), ...configOuId }
        : defRegistrada || { id };

    const mapa = this.loader.carregarMapaIlha(configFinal);
    this.aplicarEstadoPersistidoMapa(mapa);
    this.registry.registrarInstanciaAtiva(id, mapa);
    this.entranceManager.registrarEntradasDoMapa(mapa);
    this.mapaAtivo = mapa;
    return mapa;
  }

  descarregarMapa(id) {
    if (this.mapaAtivo?.id === id) {
      this.mapaAtivo = null;
    }
    return this.registry.removerInstanciaAtiva(id);
  }

  aplicarEstadoPersistidoMapa(mapa) {
    const estado = this.worldState.obterEstadoMapa(mapa.id);
    for (const npc of mapa.npcs || []) {
      const pos = estado.npcsPosicoes?.[npc.id];
      if (pos) {
        npc.x = pos.x;
        npc.y = pos.y;
        npc.direcao = pos.direcao || npc.direcao;
      }
    }
    for (const poi of mapa.pontosInteresse || []) {
      if (this.worldState.foiObjetoColetado(mapa.id, poi.id)) {
        poi.coletado = true;
      }
    }
  }
}
