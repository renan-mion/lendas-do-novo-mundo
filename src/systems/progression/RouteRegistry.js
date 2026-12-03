import pirateRoute from '../../data/routes/pirate.json';
import marineRoute from '../../data/routes/marine.json';
import bountyHunterRoute from '../../data/routes/bounty_hunter.json';

export const STATUS_ROTA = Object.freeze({ JOGAVEL: 'jogavel', FUTURA: 'futura' });

export const ROTAS_PADRAO = Object.freeze([pirateRoute, marineRoute, bountyHunterRoute]);

/**
 * Registra as rotas disponíveis no jogo (Pirata jogável; Marinheiro e
 * Caçador de Recompensas apenas como estrutura futura).
 */
export class RouteRegistry {
  constructor(rotasExtras = []) {
    this.rotas = new Map();
    [...ROTAS_PADRAO, ...rotasExtras].forEach((rota) => this.registrar(rota));
  }

  validarDefinicao(rota) {
    const erros = [];
    if (!rota || typeof rota.id !== 'string' || !rota.id) erros.push('Rota sem id.');
    if (!rota?.nome) erros.push(`Rota ${rota?.id || '?'} sem nome.`);
    if (!Object.values(STATUS_ROTA).includes(rota?.status)) {
      erros.push(`Rota ${rota?.id || '?'} com status inválido.`);
    }
    if (!rota?.faccaoLegada) erros.push(`Rota ${rota?.id || '?'} sem faccaoLegada.`);
    return { valido: erros.length === 0, erros };
  }

  registrar(rota) {
    const { valido, erros } = this.validarDefinicao(rota);
    if (!valido) throw new Error(erros.join(' '));
    if (this.rotas.has(rota.id)) return false;
    this.rotas.set(rota.id, structuredClone(rota));
    return true;
  }

  existe(rotaId) {
    return this.rotas.has(rotaId);
  }

  obter(rotaId) {
    const rota = this.rotas.get(rotaId);
    return rota ? structuredClone(rota) : null;
  }

  listar() {
    return [...this.rotas.values()].map((r) => structuredClone(r));
  }

  listarJogaveis() {
    return this.listar().filter((r) => r.status === STATUS_ROTA.JOGAVEL);
  }

  obterPorFaccaoLegada(faccao) {
    return this.listar().find((r) => r.faccaoLegada === faccao) || null;
  }
}
