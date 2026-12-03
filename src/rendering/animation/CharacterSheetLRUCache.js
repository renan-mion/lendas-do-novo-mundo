/**
 * Cache LRU (Least Recently Used) com controle de orçamento de memória em bytes,
 * contagem de referências ativas (protegendo texturas em uso pelo Phaser contra descarte)
 * e invalidação determinística para spritesheets modulares de personagens (Etapa 24.2).
 *
 * Contabilização de memória:
 * Cada spritesheet RGBA em GPU/Canvas ocupa aproximadamente `largura * altura * 4` bytes.
 * Ex.: 1 spritesheet 256x256 RGBA = 262.144 bytes (~256 KB).
 */
export class CharacterSheetLRUCache {
  constructor(opcoes = {}) {
    this.maxEntradas = Math.max(1, opcoes.maxEntradas ?? 32);
    this.maxBytes = Math.max(1024, opcoes.maxBytes ?? 24 * 1024 * 1024); // 24 MB padrão (seguro p/ Android)
    this.onEvict = typeof opcoes.onEvict === 'function' ? opcoes.onEvict : null;
    this.entradas = new Map();
    this.bytesAtuais = 0;
    this.estatisticas = {
      hits: 0,
      misses: 0,
      evictions: 0,
      invalidacoes: 0,
      evictionsBloqueadasPorUso: 0
    };
  }

  /**
   * Calcula chave determinística FNV-1a (64-bit em 2x32-bit hex) a partir de um
   * objeto de assinatura canônico (ordenando chaves recursivamente).
   */
  static serializarCanonico(valor) {
    if (valor === null || valor === undefined) return 'null';
    if (typeof valor !== 'object') return JSON.stringify(valor);
    if (Array.isArray(valor)) {
      return `[${valor.map((item) => CharacterSheetLRUCache.serializarCanonico(item)).join(',')}]`;
    }
    const chaves = Object.keys(valor).sort();
    const pares = chaves
      .filter((k) => valor[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${CharacterSheetLRUCache.serializarCanonico(valor[k])}`);
    return `{${pares.join(',')}}`;
  }

  static gerarChaveDeterministica(payload, prefixo = 'mod_char') {
    const canonico = CharacterSheetLRUCache.serializarCanonico(payload);
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < canonico.length; i++) {
      const c = canonico.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= c + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
    const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
    return `${prefixo}_${hex1}${hex2}`;
  }

  static estimarBytesRGBA(largura, altura) {
    return Math.max(0, Math.round(largura || 0) * Math.round(altura || 0) * 4);
  }

  possui(chave) {
    return this.entradas.has(chave);
  }

  obter(chave) {
    const item = this.entradas.get(chave);
    if (!item) {
      this.estatisticas.misses += 1;
      return null;
    }
    // Move para o fim do Map (mais recentemente usado)
    this.entradas.delete(chave);
    item.ultimoAcessoMs = Date.now();
    this.entradas.set(chave, item);
    this.estatisticas.hits += 1;
    return item.valor;
  }

  definir(chave, valor, opcoes = {}) {
    if (!chave) return false;
    const bytes = Math.max(
      0,
      typeof opcoes.bytes === 'number'
        ? opcoes.bytes
        : CharacterSheetLRUCache.estimarBytesRGBA(valor?.larguraSheet, valor?.alturaSheet)
    );

    if (this.entradas.has(chave)) {
      const anterior = this.entradas.get(chave);
      this.bytesAtuais = Math.max(0, this.bytesAtuais - anterior.bytes);
      this.entradas.delete(chave);
    }

    const registro = {
      chave,
      valor,
      bytes,
      refsAtivas: Math.max(0, opcoes.refsIniciais ?? 0),
      criadoEmMs: Date.now(),
      ultimoAcessoMs: Date.now()
    };

    this.entradas.set(chave, registro);
    this.bytesAtuais += bytes;
    this.aplicarLimites(chave);
    return true;
  }

  /**
   * Marca uma textura/composição como em uso ativo pelo Phaser (impede eviction enquanto refs > 0).
   */
  reter(chave) {
    const item = this.entradas.get(chave);
    if (!item) return 0;
    item.refsAtivas += 1;
    item.ultimoAcessoMs = Date.now();
    return item.refsAtivas;
  }

  liberar(chave) {
    const item = this.entradas.get(chave);
    if (!item) return 0;
    item.refsAtivas = Math.max(0, item.refsAtivas - 1);
    return item.refsAtivas;
  }

  estaEmUso(chave) {
    const item = this.entradas.get(chave);
    return Boolean(item && item.refsAtivas > 0);
  }

  aplicarLimites(chaveProtegida = null) {
    let removidas = 0;
    for (const [chave, item] of [...this.entradas.entries()]) {
      if (this.entradas.size <= this.maxEntradas && this.bytesAtuais <= this.maxBytes) {
        break;
      }
      if (chave === chaveProtegida) continue;
      if (item.refsAtivas > 0) {
        this.estatisticas.evictionsBloqueadasPorUso += 1;
        continue;
      }
      this.removerEntradaInterna(chave, item, 'lru_eviction');
      this.estatisticas.evictions += 1;
      removidas += 1;
    }
    return removidas;
  }

  removerEntradaInterna(chave, item, motivo) {
    this.entradas.delete(chave);
    this.bytesAtuais = Math.max(0, this.bytesAtuais - item.bytes);
    try {
      this.onEvict?.(chave, item.valor, motivo);
    } catch {
      // Liberação de recurso nunca deve lançar exceção não tratada
    }
  }

  /**
   * Invalida uma entrada específica. Por padrão, respeita refsAtivas salvo quando `forcar === true`.
   */
  invalidar(chave, { forcar = false } = {}) {
    const item = this.entradas.get(chave);
    if (!item) return false;
    if (!forcar && item.refsAtivas > 0) {
      this.estatisticas.evictionsBloqueadasPorUso += 1;
      return false;
    }
    this.removerEntradaInterna(chave, item, 'invalidacao_explicita');
    this.estatisticas.invalidacoes += 1;
    return true;
  }

  /**
   * Invalida todas as entradas que satisfaçam um predicado `(chave, valor) => boolean`.
   */
  invalidarPorPredicado(predicadoFn, { forcar = false } = {}) {
    if (typeof predicadoFn !== 'function') return 0;
    let total = 0;
    for (const [chave, item] of [...this.entradas.entries()]) {
      if (!predicadoFn(chave, item.valor)) continue;
      if (!forcar && item.refsAtivas > 0) {
        this.estatisticas.evictionsBloqueadasPorUso += 1;
        continue;
      }
      this.removerEntradaInterna(chave, item, 'invalidacao_predicado');
      this.estatisticas.invalidacoes += 1;
      total += 1;
    }
    return total;
  }

  limpar({ forcar = true } = {}) {
    let removidas = 0;
    for (const [chave, item] of [...this.entradas.entries()]) {
      if (!forcar && item.refsAtivas > 0) continue;
      this.removerEntradaInterna(chave, item, 'limpeza_total');
      removidas += 1;
    }
    return removidas;
  }

  obterMetricas() {
    return {
      totalEntradas: this.entradas.size,
      maxEntradas: this.maxEntradas,
      bytesAtuais: this.bytesAtuais,
      maxBytes: this.maxBytes,
      percentualMemoria: Number(((this.bytesAtuais / Math.max(1, this.maxBytes)) * 100).toFixed(1)),
      entradasEmUso: [...this.entradas.values()].filter((e) => e.refsAtivas > 0).length,
      ...this.estatisticas
    };
  }
}
