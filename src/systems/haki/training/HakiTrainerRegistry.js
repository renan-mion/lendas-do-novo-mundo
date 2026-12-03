import hakiTrainingData from '../../../data/powers/haki/haki_training.json';

export class HakiTrainerRegistry {
  constructor(opcoes = {}) {
    this.treinadores = new Map();
    this.sessoes = new Map();

    const listaTreinadores = opcoes.treinadores || hakiTrainingData.treinadores || [];
    const listaSessoes = opcoes.sessoes || hakiTrainingData.sessoes || [];

    listaTreinadores.forEach((t) => this.registrarTreinador(t));
    listaSessoes.forEach((s) => this.registrarSessao(s));
  }

  registrarTreinador(treinador) {
    if (!treinador?.id) throw new Error('Treinador de Haki sem id.');
    this.treinadores.set(treinador.id, structuredClone(treinador));
    return true;
  }

  registrarSessao(sessao) {
    if (!sessao?.id) throw new Error('Sessão de treinamento de Haki sem id.');
    this.sessoes.set(sessao.id, structuredClone(sessao));
    return true;
  }

  obterTreinador(treinadorId) {
    const t = this.treinadores.get(treinadorId);
    return t ? structuredClone(t) : null;
  }

  obterTreinadorPorNpc(npcId) {
    for (const t of this.treinadores.values()) {
      if (t.npcId === npcId) return structuredClone(t);
    }
    return null;
  }

  listarTreinadores() {
    return [...this.treinadores.values()].map((t) => structuredClone(t));
  }

  obterSessao(sessaoId) {
    const s = this.sessoes.get(sessaoId);
    return s ? structuredClone(s) : null;
  }

  listarSessoes(filtro = {}) {
    return [...this.sessoes.values()]
      .filter((s) => {
        if (filtro.hakiId && s.hakiId !== filtro.hakiId) return false;
        if (filtro.treinadorId && s.treinadorId !== filtro.treinadorId) return false;
        if (filtro.localId && s.localId !== 'qualquer' && s.localId !== filtro.localId) return false;
        return true;
      })
      .map((s) => structuredClone(s));
  }
}
