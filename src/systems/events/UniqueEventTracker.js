/**
 * Controla a conclusão única de eventos por local (marítimos ou terrestres)
 * utilizando identificadores estáveis (`localId` + `eventoId` + `tipoInteracao`),
 * impedindo repetição infinita de recompensas e suportando múltiplos eventos
 * independentes no mesmo local, bem como eventos explicitamente configurados como recorrentes.
 */
export class UniqueEventTracker {
  constructor(bus = null) {
    this.bus = bus;
    this.registros = new Map();
  }

  criarChave(localId, eventoId) {
    return `${String(localId || 'global').trim()}::${String(eventoId || 'evento').trim()}`;
  }

  estaConcluido(localId, eventoId) {
    const reg = this.registros.get(this.criarChave(localId, eventoId));
    return Boolean(reg && reg.concluido && !reg.recorrente);
  }

  podeExecutar(localId, eventoId, configRecorrencia = null, agoraMs = Date.now()) {
    const chave = this.criarChave(localId, eventoId);
    const reg = this.registros.get(chave);
    if (!reg) return { permitido: true, motivo: null };

    if (!configRecorrencia?.recorrente && !reg.recorrente) {
      return {
        permitido: false,
        motivo: 'Este evento único já foi concluído neste local e não pode ser repetido.'
      };
    }

    const limite = configRecorrencia?.limiteMaximo ?? reg.limiteMaximo ?? Infinity;
    if (reg.execucoes >= limite) {
      return {
        permitido: false,
        motivo: 'Limite máximo de execuções para este evento atingido.'
      };
    }

    const intervaloMs = configRecorrencia?.intervaloMs ?? reg.intervaloMs ?? 0;
    if (intervaloMs > 0 && agoraMs - reg.ultimaExecucaoMs < intervaloMs) {
      return {
        permitido: false,
        motivo: 'Este evento recorrente ainda está em período de renovação.'
      };
    }

    return { permitido: true, motivo: null };
  }

  registrarConclusao({
    localId,
    eventoId,
    tipoInteracao = 'evento',
    resumo = '',
    decisao = 'concluido',
    recorrente = false,
    intervaloMs = 0,
    limiteMaximo = null,
    agoraMs = Date.now()
  }) {
    const chave = this.criarChave(localId, eventoId);
    const anterior = this.registros.get(chave);

    if (anterior && !recorrente && !anterior.recorrente) {
      return { ok: false, jaConcluido: true, registro: anterior };
    }

    const registro = {
      chave,
      localId,
      eventoId,
      tipoInteracao,
      resumo,
      decisao,
      concluido: true,
      recorrente: Boolean(recorrente),
      intervaloMs: Number(intervaloMs) || 0,
      limiteMaximo: limiteMaximo ?? null,
      execucoes: (anterior?.execucoes || 0) + 1,
      primeiraExecucaoEm: anterior?.primeiraExecucaoEm || new Date(agoraMs).toISOString(),
      ultimaExecucaoMs: agoraMs
    };

    this.registros.set(chave, registro);
    this.bus?.emit('eventos:unico_concluido', { registro: structuredClone(registro) });
    return { ok: true, jaConcluido: false, registro };
  }

  listarConcluidos(filtroTipo = null) {
    return [...this.registros.values()]
      .filter((r) => !filtroTipo || r.tipoInteracao === filtroTipo)
      .map((r) => structuredClone(r));
  }

  obterEventosDoLocal(localId) {
    return [...this.registros.values()]
      .filter((r) => r.localId === localId)
      .map((r) => structuredClone(r));
  }

  limpar() {
    this.registros.clear();
  }

  serializar() {
    const itens = {};
    for (const [chave, reg] of this.registros.entries()) {
      itens[chave] = structuredClone(reg);
    }
    return { itens };
  }

  restaurar(dadosSalvos) {
    this.registros.clear();
    if (dadosSalvos?.itens && typeof dadosSalvos.itens === 'object') {
      for (const [chave, reg] of Object.entries(dadosSalvos.itens)) {
        this.registros.set(chave, structuredClone(reg));
      }
    }
  }
}
