import { BaseQuestObjective } from './BaseQuestObjective.js';

/**
 * Objetivo de adquirir uma embarcação (qualquer modelo ou modelo específico)
 * através do sistema real de navios/estaleiro.
 */
export class AcquireShipObjective extends BaseQuestObjective {
  constructor() {
    super('adquirir_navio');
  }

  avaliar(objetivo, contexto = {}) {
    const navio = contexto.navioAdquirido;
    const naviosPossuidos = Array.isArray(contexto.naviosAdquiridos)
      ? contexto.naviosAdquiridos
      : [];

    const matchModelo = (modeloId) =>
      !objetivo.alvo || objetivo.alvo === 'qualquer' || modeloId === objetivo.alvo;

    if (navio && matchModelo(navio.modeloId || navio.id)) {
      objetivo.progressoAtual = 1;
      objetivo.concluido = true;
      return true;
    }

    if (contexto.possuiNavio && naviosPossuidos.some((id) => matchModelo(id))) {
      objetivo.progressoAtual = 1;
      objetivo.concluido = true;
      return true;
    }

    return Boolean(objetivo.concluido);
  }
}
