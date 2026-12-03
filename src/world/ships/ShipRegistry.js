import shipModelsData from '../../data/world/ships/ship_models.json';

/**
 * Registro central dos modelos de embarcações configurados por dados.
 */
export class ShipRegistry {
  constructor(modelosExtras = []) {
    this.modelos = new Map();
    const lista = [...shipModelsData, ...(modelosExtras || [])];
    lista.forEach((m) => this.registrar(m));
  }

  registrar(modelo) {
    if (!modelo?.id) throw new Error('Modelo de embarcação sem id.');
    this.modelos.set(modelo.id, structuredClone(modelo));
    return true;
  }

  obter(modeloId) {
    const m = this.modelos.get(modeloId);
    return m ? structuredClone(m) : null;
  }

  listarTodos() {
    return this.listar();
  }

  listar(filtro = {}) {
    return [...this.modelos.values()]
      .filter((m) => {
        if (filtro.tipo && m.tipo !== filtro.tipo) return false;
        if (filtro.faccao && m.faccaoPadrao !== filtro.faccao) return false;
        return true;
      })
      .map((m) => structuredClone(m));
  }
}
