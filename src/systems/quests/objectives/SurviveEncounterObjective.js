import { BaseQuestObjective } from './BaseQuestObjective.js';

/**
 * Objetivo de escapar ou sobreviver a um encontro naval ou perseguição da Marinha.
 */
export class SurviveEncounterObjective extends BaseQuestObjective {
  constructor() {
    super('sobreviver_encontro');
  }

  avaliar(objetivo, contexto) {
    if (typeof objetivo.progressoAtual !== 'number') {
      objetivo.progressoAtual = 0;
    }

    const enc = contexto.encontroSobrevivido;
    if (enc) {
      const alvoOk =
        !objetivo.alvo ||
        objetivo.alvo === 'qualquer' ||
        enc.tipo === objetivo.alvo ||
        enc.patrulhaId === objetivo.alvo ||
        enc.regiao === objetivo.alvo;

      if (alvoOk) {
        objetivo.progressoAtual += 1;
      }
    }

    const meta = objetivo.quantidade || 1;
    if (objetivo.progressoAtual >= meta) {
      objetivo.concluido = true;
    }
    return Boolean(objetivo.concluido);
  }
}
