import { EVENTOS_ILHA } from './IslandEvents.js';

/**
 * Registro centralizado das definições de ilhas e consulta por id, mar ou categoria.
 */
export class IslandRegistry {
  constructor(bus = null) {
    this.bus = bus;
    this.ilhas = new Map();
  }

  registrar(definicaoIlha) {
    if (!definicaoIlha?.id) {
      throw new Error('IslandRegistry.registrar requer uma IslandDefinition com id.');
    }
    this.ilhas.set(definicaoIlha.id, definicaoIlha);
    this.bus?.emit(EVENTOS_ILHA.ILHA_REGISTRADA, { ilhaId: definicaoIlha.id, nome: definicaoIlha.nome });
    return definicaoIlha;
  }

  possui(ilhaId) {
    return this.ilhas.has(ilhaId);
  }

  obter(ilhaId) {
    return this.ilhas.get(ilhaId) || null;
  }

  listarTodas() {
    return [...this.ilhas.values()];
  }

  listarPorMar(marId) {
    return this.listarTodas().filter((i) => i.mar === marId);
  }

  listarPorCategoria(categoriaId) {
    return this.listarTodas().filter((i) => i.categoriaTamanho === categoriaId);
  }
}
