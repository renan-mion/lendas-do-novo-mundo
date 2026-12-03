import raritiesData from '../../data/powers/devil-fruit-rarities.json';
import logiaFruits from '../../data/powers/devil-fruits/logia.json';
import parameciaFruits from '../../data/powers/devil-fruits/paramecia.json';
import zoanFruits from '../../data/powers/devil-fruits/zoan.json';

/**
 * Catálogo centralizado de Akuma no Mi e raridades.
 * Extensível por dados sem exigir alterações na lógica central.
 */
export class DevilFruitRegistry {
  constructor(frutasExtras = [], raridadesCustom = null) {
    this.raridades = structuredClone(raridadesCustom || raritiesData.raridades || {});
    this.frutas = new Map();

    const iniciais = [
      ...structuredClone(logiaFruits),
      ...structuredClone(parameciaFruits),
      ...structuredClone(zoanFruits),
      ...structuredClone(frutasExtras)
    ];

    for (const f of iniciais) {
      this.registrarFruta(f);
    }
  }

  registrarFruta(definicao) {
    if (!definicao?.id || !definicao?.nome) {
      throw new Error('DevilFruitRegistry.registrarFruta requer id e nome.');
    }
    const raridadeId = definicao.raridade || this.inferirRaridade(definicao);
    if (!this.raridades[raridadeId]) {
      throw new Error(`Raridade desconhecida "${raridadeId}" para fruta "${definicao.id}".`);
    }
    this.frutas.set(definicao.id, {
      ...structuredClone(definicao),
      raridade: raridadeId
    });
    return true;
  }

  inferirRaridade(def) {
    const cat = (def.categoria || '').toLowerCase();
    const nome = (def.nome || '').toLowerCase();
    if (cat === 'logia') return 'logia';
    if (cat === 'paramecia') return 'paramecia';
    if (nome.includes('mítica') || nome.includes('mitica')) return 'zoan_mitica';
    if (nome.includes('ancestral')) return 'zoan_ancestral';
    return 'zoan';
  }

  obterFruta(frutaId) {
    const f = this.frutas.get(frutaId);
    return f ? structuredClone(f) : null;
  }

  obterRaridade(raridadeId) {
    const r = this.raridades[raridadeId];
    return r ? structuredClone(r) : null;
  }

  listarRaridadesOrdenadas() {
    return Object.values(this.raridades)
      .sort((a, b) => a.ordemRaridade - b.ordemRaridade)
      .map((r) => structuredClone(r));
  }

  listarTodas() {
    return [...this.frutas.values()].map((f) => structuredClone(f));
  }

  listarPorCategoria(categoria) {
    return this.listarTodas().filter(
      (f) => f.categoria?.toLowerCase() === String(categoria).toLowerCase()
    );
  }

  listarPorRaridade(raridadeId) {
    return this.listarTodas().filter((f) => f.raridade === raridadeId);
  }
}
