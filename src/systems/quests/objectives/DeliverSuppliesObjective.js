import { BaseQuestObjective } from './BaseQuestObjective.js';

/**
 * Objetivo de entregar suprimentos/alimentos ou reabastecer embarcações.
 */
export class DeliverSuppliesObjective extends BaseQuestObjective {
  constructor() {
    super('entregar_suprimentos');
  }

  avaliar(objetivo, contexto) {
    if (typeof objetivo.progressoAtual !== 'number') {
      objetivo.progressoAtual = 0;
    }

    const entrega = contexto.suprimentosEntregues;
    if (entrega) {
      const destinoOk =
        !objetivo.alvo ||
        objetivo.alvo === 'qualquer' ||
        entrega.destinoId === objetivo.alvo ||
        entrega.itemId === objetivo.alvo;

      if (destinoOk) {
        objetivo.progressoAtual += entrega.quantidade || 1;
      }
    }

    const meta = objetivo.quantidade || 1;
    if (objetivo.progressoAtual >= meta) {
      objetivo.concluido = true;
    }
    return Boolean(objetivo.concluido);
  }
}
