/**
 * Persiste o estado dos chefes principais e mini chefes derrotados em cada ilha.
 */
export class BossStateManager {
  constructor() {
    this.miniChefesDerrotados = new Set();
    this.chefesPrincipaisDerrotados = new Set();
  }

  marcarMiniChefeDerrotado(miniChefeId) {
    this.miniChefesDerrotados.add(miniChefeId);
  }

  ehMiniChefeDerrotado(miniChefeId) {
    return this.miniChefesDerrotados.has(miniChefeId);
  }

  marcarChefePrincipalDerrotado(chefeId) {
    this.chefesPrincipaisDerrotados.add(chefeId);
  }

  ehChefePrincipalDerrotado(chefeId) {
    return this.chefesPrincipaisDerrotados.has(chefeId);
  }

  serializar() {
    return {
      miniChefesDerrotados: [...this.miniChefesDerrotados],
      chefesPrincipaisDerrotados: [...this.chefesPrincipaisDerrotados]
    };
  }

  restaurar(dadosSalvos) {
    this.miniChefesDerrotados = new Set(dadosSalvos?.miniChefesDerrotados || []);
    this.chefesPrincipaisDerrotados = new Set(dadosSalvos?.chefesPrincipaisDerrotados || []);
  }
}
