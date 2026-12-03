import { BaseQuestObjective } from './BaseQuestObjective.js';

/**
 * Objetivo de derrotar ou destruir embarcações inimigas (por modelo, patrulha ou quantidade),
 * contabilizando cada navio único apenas uma vez.
 */
export class DefeatShipObjective extends BaseQuestObjective {
  constructor() {
    super('derrotar_navio');
  }

  avaliar(objetivo, contexto, stateManager) {
    if (!Array.isArray(objetivo.naviosContabilizados)) {
      objetivo.naviosContabilizados = [];
    }

    const eventosNavios = Array.isArray(contexto.naviosDerrotados)
      ? contexto.naviosDerrotados
      : contexto.navioDerrotado
      ? [contexto.navioDerrotado]
      : [];

    for (const navio of eventosNavios) {
      const uid = navio.id || navio.navioId;
      if (!uid || objetivo.naviosContabilizados.includes(uid)) continue;

      const alvoOk =
        !objetivo.alvo ||
        objetivo.alvo === 'qualquer' ||
        navio.modeloId === objetivo.alvo ||
        navio.patrulhaId === objetivo.alvo ||
        navio.tipo === objetivo.alvo ||
        navio.comandanteId === objetivo.alvo;

      if (alvoOk) {
        objetivo.naviosContabilizados.push(uid);
        objetivo.progressoAtual = objetivo.naviosContabilizados.length;
      }
    }

    const meta = objetivo.quantidade || 1;
    if ((objetivo.progressoAtual || 0) >= meta) {
      objetivo.concluido = true;
    }
    return Boolean(objetivo.concluido);
  }
}
