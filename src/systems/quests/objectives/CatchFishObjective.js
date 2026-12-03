import { BaseQuestObjective } from './BaseQuestObjective.js';

/**
 * Objetivo de pescar peixes (espécie específica ou qualquer peixe).
 */
export class CatchFishObjective extends BaseQuestObjective {
  constructor() {
    super('pescar_peixe');
  }

  avaliar(objetivo, contexto) {
    if (typeof objetivo.progressoAtual !== 'number') {
      objetivo.progressoAtual = 0;
    }

    const peixe = contexto.peixePescado;
    if (peixe) {
      const match =
        !objetivo.alvo ||
        objetivo.alvo === 'qualquer' ||
        peixe.especieId === objetivo.alvo ||
        peixe.itemId === objetivo.alvo;

      if (match) {
        objetivo.progressoAtual += peixe.quantidade || 1;
      }
    }

    const meta = objetivo.quantidade || 1;
    if (objetivo.progressoAtual >= meta) {
      objetivo.concluido = true;
    }
    return Boolean(objetivo.concluido);
  }
}
