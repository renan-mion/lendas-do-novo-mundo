import { EVENTOS_NAVIOS } from './ShipEvents.js';

/**
 * Gerencia o ciclo de vida e persistência do estado das embarcações do jogador e do mundo.
 */
export class ShipStateManager {
  constructor(factory, statsResolver, bus = null) {
    this.factory = factory;
    this.statsResolver = statsResolver;
    this.bus = bus;
    this.navioJogador = this.factory.criar('caravela_alvorada');
    this.naviosAdquiridos = [];
    this.possuiNavioAdquirido = false;
    this.naviosMundo = new Map();
  }

  obterNavioJogador() {
    return this.navioJogador;
  }

  definirNavioJogador(dadosSalvos) {
    const modeloId = dadosSalvos?.modeloId || 'caravela_alvorada';
    this.navioJogador = this.factory.criar(modeloId, {
      ...dadosSalvos,
      id: dadosSalvos?.id || 'navio_jogador'
    });
    this.notificarAtualizacaoJogador();
    return this.navioJogador;
  }

  sincronizarComShipService(shipService) {
    if (!shipService) return this.navioJogador;
    const est = shipService.obterEstado();
    if (!est) return this.navioJogador;

    this.navioJogador.nome = est.nome || this.navioJogador.nome;
    this.navioJogador.posicao = { ...(est.posicao || this.navioJogador.posicao) };
    this.navioJogador.direcao = est.direcao || this.navioJogador.direcao;
    this.navioJogador.suprimentos = est.suprimentos ?? this.navioJogador.suprimentos;
    this.navioJogador.eternalPoseIlhaId = est.eternalPoseIlhaId ?? this.navioJogador.eternalPoseIlhaId;
    if (est.aparencia) {
      this.navioJogador.aparencia = { ...this.navioJogador.aparencia, ...est.aparencia };
    }
    if (est.melhorias) {
      this.navioJogador.melhorias = { ...this.navioJogador.melhorias, ...est.melhorias };
    }
    if (typeof est.cascoAtual === 'number') {
      this.navioJogador.cascoAtual = Math.min(this.navioJogador.cascoMax, est.cascoAtual);
    }
    this.recalcularAtributosJogador();
    return this.navioJogador;
  }

  aplicarNoShipService(shipService) {
    if (!shipService) return;
    const est = shipService.obterEstado();
    est.nome = this.navioJogador.nome;
    est.modeloId = this.navioJogador.modeloId;
    est.posicao = { ...this.navioJogador.posicao };
    est.direcao = this.navioJogador.direcao;
    est.cascoMax = this.navioJogador.cascoMax;
    est.cascoAtual = this.navioJogador.cascoAtual;
    est.velocidadeBase = this.navioJogador.velocidadeEfetiva;
    est.capacidadeSuprimentos = this.navioJogador.capacidadeSuprimentos;
    est.suprimentos = this.navioJogador.suprimentos;
    est.melhorias = { ...this.navioJogador.melhorias };
    est.armamentos = structuredClone(this.navioJogador.armamentos);
    shipService.notificarAtualizacao();
  }

  recalcularAtributosJogador() {
    const modelo = this.factory.registry.obter(this.navioJogador.modeloId);
    const stats = this.statsResolver.resolverAtributos(this.navioJogador, modelo);
    this.navioJogador.cascoMax = stats.cascoMax;
    this.navioJogador.cascoAtual = Math.min(stats.cascoMax, this.navioJogador.cascoAtual);
    this.navioJogador.velocidadeEfetiva = stats.velocidadeEfetiva;
    this.navioJogador.armaduraEfetiva = stats.armaduraEfetiva;
  }

  aplicarMelhoria(chaveMelhoria) {
    if (!this.navioJogador.melhorias) this.navioJogador.melhorias = {};
    this.navioJogador.melhorias[chaveMelhoria] = true;
    const antesMax = this.navioJogador.cascoMax;
    this.recalcularAtributosJogador();
    const ganhoCasco = Math.max(0, this.navioJogador.cascoMax - antesMax);
    this.navioJogador.cascoAtual = Math.min(
      this.navioJogador.cascoMax,
      this.navioJogador.cascoAtual + ganhoCasco
    );
    this.bus?.emit(EVENTOS_NAVIOS.NAVIO_MELHORADO, {
      navioId: this.navioJogador.id,
      melhoria: chaveMelhoria
    });
    this.notificarAtualizacaoJogador();
    return this.navioJogador;
  }

  registrarNavioMundo(navio) {
    this.naviosMundo.set(navio.id, navio);
    return navio;
  }

  obterNavioMundo(id) {
    return this.naviosMundo.get(id) || null;
  }

  removerNavioMundo(id) {
    return this.naviosMundo.delete(id);
  }

  notificarAtualizacaoJogador() {
    this.bus?.emit(EVENTOS_NAVIOS.NAVIO_ATUALIZADO, {
      navio: structuredClone(this.navioJogador)
    });
  }

  registrarAquisicao(modeloId) {
    if (modeloId && !this.naviosAdquiridos.includes(modeloId)) {
      this.naviosAdquiridos.push(modeloId);
    }
    this.possuiNavioAdquirido = this.naviosAdquiridos.length > 0;
  }

  resetarParaNovaCampanha() {
    this.naviosAdquiridos = [];
    this.possuiNavioAdquirido = false;
  }

  serializar() {
    return {
      navioJogador: structuredClone(this.navioJogador),
      naviosAdquiridos: [...this.naviosAdquiridos],
      possuiNavioAdquirido: this.possuiNavioAdquirido
    };
  }

  restaurar(dadosSalvos) {
    if (dadosSalvos?.navioJogador) {
      this.definirNavioJogador(dadosSalvos.navioJogador);
    }
    if (Array.isArray(dadosSalvos?.naviosAdquiridos)) {
      this.naviosAdquiridos = [...new Set(dadosSalvos.naviosAdquiridos)];
      this.possuiNavioAdquirido =
        dadosSalvos.possuiNavioAdquirido !== undefined
          ? Boolean(dadosSalvos.possuiNavioAdquirido)
          : this.naviosAdquiridos.length > 0;
    } else if (dadosSalvos?.navioJogador?.modeloId) {
      // Migração transparente de saves antigos que já possuíam um navio salvo
      this.naviosAdquiridos = [dadosSalvos.navioJogador.modeloId];
      this.possuiNavioAdquirido = true;
    }
  }
}
