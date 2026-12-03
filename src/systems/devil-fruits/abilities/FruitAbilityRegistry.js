/**
 * Registro independente de habilidades concedidas por Akuma no Mi.
 */
export class FruitAbilityRegistry {
  constructor(devilFruitRegistry) {
    this.devilFruitRegistry = devilFruitRegistry;
    this.habilidades = new Map();
    this.sincronizarComCatalogoFrutas();
  }

  sincronizarComCatalogoFrutas() {
    for (const fruta of this.devilFruitRegistry.listarTodas()) {
      for (const tec of fruta.tecnicas || []) {
        this.registrar({
          ...structuredClone(tec),
          frutaId: fruta.id,
          frutaNome: fruta.nome,
          categoriaFruta: fruta.categoria,
          raridadeFruta: fruta.raridade
        });
      }
    }
  }

  registrar(habilidade) {
    if (!habilidade?.id) return false;
    this.habilidades.set(habilidade.id, structuredClone(habilidade));
    return true;
  }

  obter(habilidadeId) {
    const h = this.habilidades.get(habilidadeId);
    return h ? structuredClone(h) : null;
  }

  listarPorFruta(frutaId) {
    return [...this.habilidades.values()]
      .filter((h) => h.frutaId === frutaId)
      .map((h) => structuredClone(h));
  }
}
