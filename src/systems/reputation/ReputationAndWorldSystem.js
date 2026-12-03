import { EVENTOS_JOGO } from '../../core/EventBus.js';

/**
 * Gerencia recompensas (Bounty), fama nos mares, relação com a Marinha,
 * caçadores de recompensas e eventos mundiais.
 */
export class ReputationAndWorldSystem {
  constructor(bus = null, bountyManager = null) {
    this.bus = bus;
    this.bountyManager = bountyManager;
    this.estado = this.criarEstadoPadrao();
  }

  definirBountyManager(bountyManager) {
    this.bountyManager = bountyManager;
  }

  criarEstadoPadrao() {
    return {
      recompensaBerries: 0,
      patenteMarinha: 'Recruta',
      fama: 0,
      relacaoMarinha: 0, // -100 (Procurado) a +100 (Herói da Marinha)
      nivelAmeacaCacadores: 0,
      eventosMundiais: []
    };
  }

  obterEstado() {
    return structuredClone(this.estado);
  }

  definirEstado(estadoSalvo) {
    this.estado = {
      ...this.criarEstadoPadrao(),
      ...(estadoSalvo || {})
    };
  }

  inicializarParaFaccao(faccao) {
    this.estado = this.criarEstadoPadrao();
    if (faccao === 'pirata') {
      const inicial = this.bountyManager ? this.bountyManager.obterRecompensaCapitao() : 3000000;
      this.estado.recompensaBerries = inicial;
      this.estado.relacaoMarinha = -20;
      this.estado.fama = 10;
    } else {
      this.estado.patenteMarinha = 'Marinheiro de 3ª Classe';
      this.estado.relacaoMarinha = 35;
      this.estado.fama = 10;
    }
    this.notificar();
  }

  registrarFeito(faccao, pontosFama, descricaoEvento = null) {
    this.estado.fama += pontosFama;

    if (faccao === 'pirata') {
      if (this.bountyManager) {
        this.estado.recompensaBerries = this.bountyManager.obterRecompensaCapitao();
      } else {
        this.estado.recompensaBerries += pontosFama * 500000;
      }
      this.estado.relacaoMarinha = Math.max(-100, this.estado.relacaoMarinha - Math.ceil(pontosFama / 2));
      this.estado.nivelAmeacaCacadores = Math.min(5, Math.floor(this.estado.recompensaBerries / 10000000));
    } else {
      this.estado.relacaoMarinha = Math.min(100, this.estado.relacaoMarinha + pontosFama);
      this.atualizarPatenteMarinha();
    }

    if (descricaoEvento) {
      this.estado.eventosMundiais.unshift({
        data: new Date().toISOString(),
        descricao: descricaoEvento
      });
    }

    this.notificar();
  }

  atualizarPatenteMarinha() {
    const f = this.estado.fama;
    if (f >= 200) this.estado.patenteMarinha = 'Contra-Almirante';
    else if (f >= 100) this.estado.patenteMarinha = 'Capitão';
    else if (f >= 45) this.estado.patenteMarinha = 'Tenente';
    else this.estado.patenteMarinha = 'Marinheiro de 3ª Classe';
  }

  notificar() {
    this.bus?.emit(EVENTOS_JOGO.REPUTACAO_ATUALIZADA, this.obterEstado());
  }
}
