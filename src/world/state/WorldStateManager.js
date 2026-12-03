import { EVENTOS_JOGO } from '../../core/EventBus.js';

/**
 * Preserva o estado persistente de todos os mapas visitados (exteriores e interiores):
 * posição dos NPCs, objetos coletados (baús/itens), estado das portas,
 * eventos disparados e histórico de entradas/saídas.
 */
export class WorldStateManager {
  constructor(bus = null) {
    this.bus = bus;
    this.estadosMapas = new Map();
    this.historicoRetorno = [];
  }

  obterEstadoMapa(mapaId) {
    if (!this.estadosMapas.has(mapaId)) {
      this.estadosMapas.set(mapaId, {
        mapaId,
        visitado: true,
        npcsPosicoes: {},
        objetosColetados: [],
        portasAbertas: [],
        eventosConcluidos: []
      });
    }
    return this.estadosMapas.get(mapaId);
  }

  registrarPosicaoNpc(mapaId, npcId, x, y, direcao = 'baixo') {
    const est = this.obterEstadoMapa(mapaId);
    est.npcsPosicoes[npcId] = { x, y, direcao };
  }

  marcarObjetoColetado(mapaId, objetoId) {
    const est = this.obterEstadoMapa(mapaId);
    if (!est.objetosColetados.includes(objetoId)) {
      est.objetosColetados.push(objetoId);
      this.bus?.emit(EVENTOS_JOGO.ESTADO_MUNDO_ATUALIZADO, { mapaId, objetoId });
    }
  }

  foiObjetoColetado(mapaId, objetoId) {
    return this.obterEstadoMapa(mapaId).objetosColetados.includes(objetoId);
  }

  definirPortaAberta(mapaId, portaId, aberta = true) {
    const est = this.obterEstadoMapa(mapaId);
    const idx = est.portasAbertas.indexOf(portaId);
    if (aberta && idx === -1) est.portasAbertas.push(portaId);
    if (!aberta && idx !== -1) est.portasAbertas.splice(idx, 1);
  }

  marcarEventoMapaConcluido(mapaId, eventoId) {
    const est = this.obterEstadoMapa(mapaId);
    if (!est.eventosConcluidos.includes(eventoId)) {
      est.eventosConcluidos.push(eventoId);
    }
  }

  empilharPontoRetorno(origem) {
    this.historicoRetorno.push(structuredClone(origem));
  }

  desempilharPontoRetorno() {
    return this.historicoRetorno.pop() || null;
  }

  serializar() {
    const mapasObj = {};
    for (const [id, st] of this.estadosMapas.entries()) {
      mapasObj[id] = structuredClone(st);
    }
    return {
      mapas: mapasObj,
      historicoRetorno: structuredClone(this.historicoRetorno)
    };
  }

  restaurar(dadosSalvos) {
    this.estadosMapas.clear();
    this.historicoRetorno = Array.isArray(dadosSalvos?.historicoRetorno)
      ? structuredClone(dadosSalvos.historicoRetorno)
      : [];

    if (dadosSalvos?.mapas && typeof dadosSalvos.mapas === 'object') {
      for (const [id, st] of Object.entries(dadosSalvos.mapas)) {
        this.estadosMapas.set(id, structuredClone(st));
      }
    }
  }
}
