import { STATUS_ROTA } from './RouteRegistry.js';

/**
 * Regras e permissões de cada rota, lidas dos dados (data/routes/*.json).
 * Centraliza decisões que de outra forma virariam "if (rota === ...)" espalhados.
 */
export class RouteRules {
  constructor(registry) {
    this.registry = registry;
  }

  estaDisponivelNaCriacao(rotaId) {
    const rota = this.registry.obter(rotaId);
    return Boolean(rota) && rota.status === STATUS_ROTA.JOGAVEL;
  }

  obterFaccaoLegada(rotaId) {
    return this.registry.obter(rotaId)?.faccaoLegada || null;
  }

  obterAcessorioPadrao(rotaId) {
    return this.registry.obter(rotaId)?.aparencia?.acessorioPadrao || null;
  }

  permiteEquipamento(rotaId, item) {
    const bloqueios = this.registry.obter(rotaId)?.regras?.equipamentos;
    if (!bloqueios || !item) return true;
    if ((bloqueios.itensBloqueados || []).includes(item.id)) return false;
    return !(bloqueios.categoriasBloqueadas || []).includes(item.categoria);
  }

  permiteAtividade(rotaId, atividadeId) {
    const bloqueadas = this.registry.obter(rotaId)?.regras?.atividades?.bloqueadas || [];
    return !bloqueadas.includes(atividadeId);
  }
}
