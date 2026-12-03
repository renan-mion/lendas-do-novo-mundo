import { BaseQuestObjective } from './BaseQuestObjective.js';

/**
 * Objetivo de coletar ingredientes, materiais, cargas navais, documentos ou preparar pratos.
 */
export class CollectResourceObjective extends BaseQuestObjective {
  constructor() {
    super('coletar_recurso');
  }

  avaliar(objetivo, contexto) {
    if (typeof objetivo.progressoAtual !== 'number') {
      objetivo.progressoAtual = 0;
    }

    if (contexto.recursoColetado && contexto.recursoColetado.itemId === objetivo.alvo) {
      objetivo.progressoAtual += contexto.recursoColetado.quantidade || 1;
    }

    if (contexto.pratoPreparado && contexto.pratoPreparado.itemId === objetivo.alvo) {
      objetivo.progressoAtual += contexto.pratoPreparado.quantidade || 1;
    }

    if (Array.isArray(contexto.inventarioJogador)) {
      const noInv = contexto.inventarioJogador.find((i) => i.id === objetivo.alvo);
      if (noInv && noInv.quantidade > objetivo.progressoAtual) {
        objetivo.progressoAtual = noInv.quantidade;
      }
    }

    const meta = objetivo.quantidade || 1;
    if (objetivo.progressoAtual >= meta) {
      objetivo.concluido = true;
    }
    return Boolean(objetivo.concluido);
  }
}
