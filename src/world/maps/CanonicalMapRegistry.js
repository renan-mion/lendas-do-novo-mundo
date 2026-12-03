import fooshaVillageJson from '../../data/islands/foosha_village.json';

export const TIPOS_MAPA = Object.freeze({
  CANONICO: 'canonico',
  PROCEDURAL: 'procedural'
});

/**
 * Registro oficial de Mapas Canônicos (construídos manualmente com identidade
 * geográfica e arquitetônica fiel a One Piece), compartilhando exatamente a mesma
 * estrutura de renderização, colisão e interação dos Mapas Procedurais.
 *
 * A Vila Foosha é o primeiro mapa canônico da validação visual.
 */
export class CanonicalMapRegistry {
  constructor(mapasExtras = {}) {
    this.mapas = new Map();
    this.registrar('foosha_village', {
      ...structuredClone(fooshaVillageJson),
      tipoMapa: TIPOS_MAPA.CANONICO
    });

    for (const [id, def] of Object.entries(mapasExtras)) {
      this.registrar(id, def);
    }
  }

  registrar(id, definicao) {
    if (!id || !definicao) return false;
    this.mapas.set(id, {
      ...structuredClone(definicao),
      id,
      tipoMapa: TIPOS_MAPA.CANONICO
    });
    return true;
  }

  ehCanonico(id) {
    return this.mapas.has(id);
  }

  obter(id) {
    const def = this.mapas.get(id);
    return def ? structuredClone(def) : null;
  }

  listarIds() {
    return [...this.mapas.keys()];
  }

  /**
   * Valida se uma definição de mapa canônico cumpre o contrato unificado
   * exigido por MapRenderer, CollisionManager e InteractionManager.
   */
  validarDefinicaoCanonica(definicao) {
    const erros = [];
    if (!definicao?.id) erros.push('Mapa canônico sem "id".');
    if (!definicao?.bioma) erros.push('Mapa canônico sem "bioma".');
    if (typeof definicao?.largura !== 'number' || typeof definicao?.altura !== 'number') {
      erros.push('Mapa canônico precisa declarar largura e altura numéricas.');
    }
    if (!definicao?.pontosEntrada?.padrao) {
      erros.push('Mapa canônico precisa de pontosEntrada.padrao.');
    }
    if (!Array.isArray(definicao?.construcoesMultitile)) {
      erros.push('Mapa canônico precisa declarar array construcoesMultitile.');
    }
    return { valido: erros.length === 0, erros };
  }
}
