/**
 * Mantém o estado persistente de missões ativas, concluídas e contadores.
 */
export class QuestStateManager {
  constructor() {
    this.ativas = [];
    this.concluidas = [];
    this.vitoriasCombate = 0;
  }

  serializar() {
    return {
      ativas: structuredClone(this.ativas),
      concluidas: [...this.concluidas],
      vitoriasCombate: this.vitoriasCombate
    };
  }

  restaurar(estadoSalvo) {
    this.ativas = Array.isArray(estadoSalvo?.ativas) ? structuredClone(estadoSalvo.ativas) : [];
    this.concluidas = Array.isArray(estadoSalvo?.concluidas) ? [...estadoSalvo.concluidas] : [];
    this.vitoriasCombate = estadoSalvo?.vitoriasCombate || 0;
  }
}
