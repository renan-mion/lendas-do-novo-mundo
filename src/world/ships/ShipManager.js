import { ShipRegistry } from './ShipRegistry.js';
import { ShipStatsResolver } from './ShipStatsResolver.js';
import { ShipFactory } from './ShipFactory.js';
import { ShipDamageManager } from './ShipDamageManager.js';
import { ShipStateManager } from './ShipStateManager.js';
import { EVENTOS_NAVIOS } from './ShipEvents.js';

/**
 * Coordenador principal do sistema de embarcações (jogador e navios do mundo).
 */
export class ShipManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.registry = opcoes.registry || new ShipRegistry(opcoes.modelosExtras || []);
    this.statsResolver = opcoes.statsResolver || new ShipStatsResolver();
    this.factory = opcoes.factory || new ShipFactory(this.registry, this.statsResolver);
    this.damageManager = opcoes.damageManager || new ShipDamageManager(this.bus);
    this.stateManager =
      opcoes.stateManager || new ShipStateManager(this.factory, this.statsResolver, this.bus);
  }

  obterNavioJogador() {
    return this.stateManager.obterNavioJogador();
  }

  possuiNavioAdquirido() {
    return Boolean(this.stateManager.possuiNavioAdquirido);
  }

  listarNaviosAdquiridos() {
    return [...(this.stateManager.naviosAdquiridos || [])];
  }

  possuiModelo(modeloId) {
    return (this.stateManager.naviosAdquiridos || []).includes(modeloId);
  }

  adquirirNavio(modeloId, overrides = {}) {
    const navio = this.trocarModeloNavioJogador(modeloId, overrides);
    this.stateManager.registrarAquisicao(modeloId);
    this.bus?.emit('navios:navio_adquirido', {
      modeloId,
      navio: structuredClone(navio),
      naviosAdquiridos: this.listarNaviosAdquiridos()
    });
    return navio;
  }

  trocarModeloNavioJogador(modeloId, overrides = {}) {
    const atual = this.obterNavioJogador();
    const novo = this.factory.criar(modeloId, {
      id: 'navio_jogador',
      nome: overrides.nome || undefined,
      posicao: atual.posicao,
      direcao: atual.direcao,
      suprimentos: atual.suprimentos,
      eternalPoseIlhaId: atual.eternalPoseIlhaId,
      tripulacao: atual.tripulacao,
      ...overrides
    });
    this.stateManager.navioJogador = novo;
    this.stateManager.notificarAtualizacaoJogador();
    this.bus?.emit(EVENTOS_NAVIOS.NAVIO_CRIADO, { navio: structuredClone(novo) });
    return novo;
  }

  criarEmbarcacaoMundo(modeloId, overrides = {}) {
    const navio = this.factory.criar(modeloId, overrides);
    this.stateManager.registrarNavioMundo(navio);
    this.bus?.emit(EVENTOS_NAVIOS.NAVIO_CRIADO, { navio: structuredClone(navio) });
    return navio;
  }

  aplicarDano(navio, danoBruto, opcoes = {}) {
    return this.damageManager.aplicarDano(navio, danoBruto, opcoes);
  }

  reparar(navio, quantidade) {
    return this.damageManager.reparar(navio, quantidade);
  }

  serializar() {
    return this.stateManager.serializar();
  }

  restaurar(dadosSalvos) {
    this.stateManager.restaurar(dadosSalvos);
  }
}
