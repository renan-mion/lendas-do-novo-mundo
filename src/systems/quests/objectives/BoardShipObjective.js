import { BaseQuestObjective } from './BaseQuestObjective.js';

/**
 * Objetivo de abordar embarcações inimigas com sucesso, sem duplicar contagem do mesmo navio.
 */
export class BoardShipObjective extends BaseQuestObjective {
  constructor() {
    super('abordar_navio');
  }

  avaliar(objetivo, contexto) {
    if (!Array.isArray(objetivo.naviosAbordados)) {
      objetivo.naviosAbordados = [];
    }

    const abordado = contexto.navioAbordado;
    if (abordado) {
      const uid = abordado.id || abordado.navioId;
      if (uid && !objetivo.naviosAbordados.includes(uid)) {
        const alvoOk =
          !objetivo.alvo ||
          objetivo.alvo === 'qualquer' ||
          abordado.modeloId === objetivo.alvo ||
          abordado.patrulhaId === objetivo.alvo ||
          abordado.tipo === objetivo.alvo;

        if (alvoOk) {
          objetivo.naviosAbordados.push(uid);
          objetivo.progressoAtual = objetivo.naviosAbordados.length;
        }
      }
    }

    const meta = objetivo.quantidade || 1;
    if ((objetivo.progressoAtual || 0) >= meta) {
      objetivo.concluido = true;
    }
    return Boolean(objetivo.concluido);
  }
}
