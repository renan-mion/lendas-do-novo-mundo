/**
 * Gerencia o estado global de ciclo de vida da aplicação multiplataforma:
 * cena ativa, pausa por perda de foco/suspensão, modo de exibição e recuperação.
 */
export class StateManager {
  constructor(bus = null) {
    this.bus = bus;
    this.estado = {
      inicializado: false,
      pausado: false,
      motivoPausa: null,
      cenaAtual: 'BootScene',
      slotAtivo: 'slot_1',
      modoTela: 'janela',
      ultimaSuspensaoEm: null
    };
  }

  obterEstado() {
    return structuredClone(this.estado);
  }

  atualizar(parcial = {}) {
    this.estado = {
      ...this.estado,
      ...parcial
    };
    this.bus?.emit('sistema:estado_global_atualizado', this.obterEstado());
    return this.obterEstado();
  }

  pausar(motivo = 'manual') {
    if (this.estado.pausado) return false;
    this.estado.pausado = true;
    this.estado.motivoPausa = motivo;
    this.estado.ultimaSuspensaoEm = new Date().toISOString();
    this.bus?.emit('sistema:pausado', { motivo, em: this.estado.ultimaSuspensaoEm });
    return true;
  }

  retomar() {
    if (!this.estado.pausado) return false;
    const motivoAnterior = this.estado.motivoPausa;
    this.estado.pausado = false;
    this.estado.motivoPausa = null;
    this.bus?.emit('sistema:retomado', { motivoAnterior });
    return true;
  }
}
