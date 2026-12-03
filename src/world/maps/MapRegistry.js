/**
 * Registro centralizado de definições e instâncias de mapas (exteriores e interiores).
 * Evita acoplamento direto com arquivos JSON isolados e suporta mapas de qualquer dimensão.
 */
export class MapRegistry {
  constructor() {
    this.definicoes = new Map();
    this.instanciasAtivas = new Map();
  }

  registrarDefinicao(id, definicao) {
    if (!id || !definicao) {
      throw new Error('MapRegistry.registrarDefinicao requer id e definição válidos.');
    }
    this.definicoes.set(id, structuredClone(definicao));
  }

  possuiDefinicao(id) {
    return this.definicoes.has(id);
  }

  obterDefinicao(id) {
    const def = this.definicoes.get(id);
    return def ? structuredClone(def) : null;
  }

  listarDefinicoes() {
    return [...this.definicoes.keys()];
  }

  registrarInstanciaAtiva(id, mapaEstruturado) {
    this.instanciasAtivas.set(id, mapaEstruturado);
  }

  obterInstanciaAtiva(id) {
    return this.instanciasAtivas.get(id) || null;
  }

  removerInstanciaAtiva(id) {
    return this.instanciasAtivas.delete(id);
  }

  limparInstancias() {
    this.instanciasAtivas.clear();
  }
}
