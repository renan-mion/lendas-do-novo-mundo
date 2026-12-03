/**
 * Mantém estado persistente de cada NPC (relação com o jogador, interações realizadas,
 * missões já ofertadas/concluídas e posição).
 */
export class NPCStateManager {
  constructor() {
    this.estados = new Map();
  }

  obterOuInicializar(npcDef) {
    if (!this.estados.has(npcDef.id)) {
      this.estados.set(npcDef.id, {
        npcId: npcDef.id,
        relacaoJogador: npcDef.relacaoInicial ?? 0,
        interacoesRealizadas: 0,
        missoesOfertadas: [],
        disponivel: true,
        posicao: { x: npcDef.x, y: npcDef.y, direcao: npcDef.direcao || 'baixo' }
      });
    }
    return this.estados.get(npcDef.id);
  }

  registrarInteracao(npcDef, deltaRelacao = 2) {
    const st = this.obterOuInicializar(npcDef);
    st.interacoesRealizadas += 1;
    st.relacaoJogador = Math.max(-100, Math.min(100, st.relacaoJogador + deltaRelacao));
    return st;
  }

  marcarMissaoOfertada(npcDef, missaoId) {
    const st = this.obterOuInicializar(npcDef);
    if (!st.missoesOfertadas.includes(missaoId)) {
      st.missoesOfertadas.push(missaoId);
    }
  }

  serializar() {
    const obj = {};
    for (const [id, st] of this.estados.entries()) {
      obj[id] = structuredClone(st);
    }
    return obj;
  }

  restaurar(dadosSalvos) {
    this.estados.clear();
    if (!dadosSalvos || typeof dadosSalvos !== 'object') return;
    for (const [id, st] of Object.entries(dadosSalvos)) {
      this.estados.set(id, structuredClone(st));
    }
  }
}
