/**
 * Registro de Pontos de Interesse (baús, tesouros, documentos, recursos, passagens secretas)
 * associados às ilhas e regiões, sincronizado com o estado persistente do mundo.
 */
export class POIRegistry {
  constructor(worldStateManager = null) {
    this.worldStateManager = worldStateManager;
    this.poisPorIlha = new Map();
  }

  registrarMapa(mapaDados) {
    if (!mapaDados?.id) return;
    const lista = (mapaDados.pontosInteresse || []).map((p) => ({
      ...structuredClone(p),
      ilhaId: mapaDados.id,
      coletado: Boolean(
        p.coletado || this.worldStateManager?.foiObjetoColetado(mapaDados.id, p.id)
      )
    }));
    this.poisPorIlha.set(mapaDados.id, lista);
  }

  listarPorIlha(ilhaId) {
    return (this.poisPorIlha.get(ilhaId) || []).map((p) => ({
      ...structuredClone(p),
      coletado: Boolean(
        p.coletado || this.worldStateManager?.foiObjetoColetado(ilhaId, p.id)
      )
    }));
  }

  listarPorRegiao(ilhaId, regiaoId) {
    return this.listarPorIlha(ilhaId).filter((p) => p.regiaoId === regiaoId);
  }

  marcarConcluido(ilhaId, poiId) {
    this.worldStateManager?.marcarObjetoColetado(ilhaId, poiId);
    const lista = this.poisPorIlha.get(ilhaId) || [];
    const item = lista.find((p) => p.id === poiId);
    if (item) item.coletado = true;
  }
}
