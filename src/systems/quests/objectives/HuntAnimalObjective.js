import { BaseQuestObjective } from './BaseQuestObjective.js';

/**
 * Objetivo de caçar animais nas ilhas (espécie específica ou qualquer animal).
 */
export class HuntAnimalObjective extends BaseQuestObjective {
  constructor() {
    super('cacar_animal');
  }

  avaliar(objetivo, contexto) {
    if (typeof objetivo.progressoAtual !== 'number') {
      objetivo.progressoAtual = 0;
    }

    const animal = contexto.animalCacado;
    if (animal) {
      const match =
        !objetivo.alvo ||
        objetivo.alvo === 'qualquer' ||
        animal.animalId === objetivo.alvo ||
        animal.id === objetivo.alvo;

      if (match) {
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
