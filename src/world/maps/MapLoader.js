import { IslandMapGenerator } from './IslandMapGenerator.js';
import { CanonicalMapRegistry, TIPOS_MAPA } from './CanonicalMapRegistry.js';

/**
 * Carrega mapas de ilhas unificando dois modos oficiais sob o mesmo contrato:
 * 1. Mapas Canônicos (ex.: Vila Foosha) — definidos manualmente e registrados em CanonicalMapRegistry
 * 2. Mapas Procedurais — construídos automaticamente por IslandMapGenerator com regras de bioma
 *
 * Ambos compartilham o mesmo MapRenderer, CollisionManager e InteractionManager.
 */
export class MapLoader {
  constructor(
    gerador = new IslandMapGenerator(),
    canonicalRegistry = new CanonicalMapRegistry()
  ) {
    this.gerador = gerador;
    this.canonicalRegistry = canonicalRegistry;
    this.cache = new Map();
  }

  ehMapaCanonico(id) {
    return this.canonicalRegistry.ehCanonico(id);
  }

  registrarMapaCanonico(id, definicao) {
    this.cache.delete(id);
    return this.canonicalRegistry.registrar(id, definicao);
  }

  carregarMapaIlha(ilhaConfig = {}) {
    const id = ilhaConfig.id || 'foosha_village';

    if (this.cache.has(id)) {
      return structuredClone(this.cache.get(id));
    }

    const definicaoCanonica = this.canonicalRegistry.obter(id);
    const tipoMapa = definicaoCanonica ? TIPOS_MAPA.CANONICO : TIPOS_MAPA.PROCEDURAL;
    const definicaoBase = definicaoCanonica
      ? { ...definicaoCanonica, ...ilhaConfig, tipoMapa }
      : { ...ilhaConfig, id, tipoMapa };

    const mapaEstruturado = this.gerador.construir(definicaoBase);
    mapaEstruturado.tipoMapa = tipoMapa;
    this.cache.set(id, mapaEstruturado);

    return structuredClone(mapaEstruturado);
  }

  limparCache() {
    this.cache.clear();
  }
}
