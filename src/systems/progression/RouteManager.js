import { RouteRegistry } from './RouteRegistry.js';
import { RouteRules } from './RouteRules.js';
import { emitirRotaDefinida, emitirRotaAlterada, emitirRotaRecusada } from './routeEvents.js';

export const ROTA_INICIAL_PADRAO = 'pirate';

/**
 * Gerencia a rota atual do personagem. Único ponto que grava `rotaId` e a
 * facção legada (`faccao`), mantida para compatibilidade com combate, HUD e reputação.
 */
export class RouteManager {
  constructor(bus = null, registry = new RouteRegistry()) {
    this.bus = bus;
    this.registry = registry;
    this.rules = new RouteRules(registry);
  }

  listarRotasJogaveis() {
    return this.registry.listarJogaveis();
  }

  rotaIdDeFaccaoLegada(faccao) {
    return this.registry.obterPorFaccaoLegada(faccao)?.id || ROTA_INICIAL_PADRAO;
  }

  validarEscolhaInicial(rotaId) {
    if (!this.registry.existe(rotaId)) {
      return { ok: false, motivo: `Rota desconhecida: ${rotaId}.` };
    }
    if (!this.rules.estaDisponivelNaCriacao(rotaId)) {
      return { ok: false, motivo: 'Esta rota ainda não está disponível nesta versão.' };
    }
    return { ok: true, motivo: null };
  }

  definirRotaInicial(jogador, rotaId = ROTA_INICIAL_PADRAO) {
    const validacao = this.validarEscolhaInicial(rotaId);
    if (!validacao.ok) {
      emitirRotaRecusada(this.bus, { rotaId, motivo: validacao.motivo });
      return validacao;
    }
    this.aplicarRota(jogador, rotaId);
    emitirRotaDefinida(this.bus, { rotaId, jogadorNome: jogador.nome });
    return { ok: true, rota: this.registry.obter(rotaId) };
  }

  alterarRota(jogador, novaRotaId) {
    const validacao = this.validarEscolhaInicial(novaRotaId);
    if (!validacao.ok) {
      emitirRotaRecusada(this.bus, { rotaId: novaRotaId, motivo: validacao.motivo });
      return validacao;
    }
    const anterior = this.obterRotaId(jogador);
    this.aplicarRota(jogador, novaRotaId);
    emitirRotaAlterada(this.bus, { de: anterior, para: novaRotaId, jogadorNome: jogador.nome });
    return { ok: true, rota: this.registry.obter(novaRotaId) };
  }

  obterRotaId(jogador) {
    if (jogador?.rotaId && this.registry.existe(jogador.rotaId)) return jogador.rotaId;
    return this.rotaIdDeFaccaoLegada(jogador?.faccao);
  }

  obterRota(jogador) {
    return this.registry.obter(this.obterRotaId(jogador));
  }

  aplicarRota(jogador, rotaId) {
    jogador.rotaId = rotaId;
    jogador.faccao = this.rules.obterFaccaoLegada(rotaId);
  }
}
