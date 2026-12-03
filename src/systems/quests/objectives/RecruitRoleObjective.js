import { BaseQuestObjective } from './BaseQuestObjective.js';

const ALIASES_FUNCAO = Object.freeze({
  atirador: ['atirador', 'artilheiro'],
  artilheiro: ['atirador', 'artilheiro'],
  combatente: ['combatente', 'espadachim', 'lutador'],
  navegador: ['navegador'],
  cozinheiro: ['cozinheiro'],
  medico: ['medico'],
  carpinteiro: ['carpinteiro']
});

/**
 * Objetivo individual de recrutar um companheiro para uma função específica da tripulação.
 * Garante que múltiplos tripulantes com a mesma função contem apenas para aquela função.
 */
export class RecruitRoleObjective extends BaseQuestObjective {
  constructor() {
    super('recrutar_funcao');
  }

  normalizarFuncao(funcao) {
    return String(funcao || '').trim().toLowerCase();
  }

  correspondeFuncao(funcaoAlvo, funcaoMembro) {
    const alvo = this.normalizarFuncao(funcaoAlvo);
    const membro = this.normalizarFuncao(funcaoMembro);
    if (!alvo || !membro) return false;
    const equivalentes = ALIASES_FUNCAO[alvo] || [alvo];
    return equivalentes.includes(membro);
  }

  avaliar(objetivo, contexto = {}) {
    if (objetivo.concluido) return true;

    const membros = Array.isArray(contexto.membrosTripulacao)
      ? contexto.membrosTripulacao
      : contexto.membroRecrutado
      ? [contexto.membroRecrutado]
      : [];

    const encontrado = membros.find((m) => this.correspondeFuncao(objetivo.alvo, m.funcao));
    if (encontrado) {
      objetivo.concluido = true;
      objetivo.progressoAtual = 1;
      objetivo.membroIdConcluinte = encontrado.id;
      return true;
    }

    return false;
  }
}
