/**
 * Registro centralizado de chefes principais e mini chefes de todas as ilhas.
 */
export class BossRegistry {
  constructor() {
    this.chefesPrincipais = new Map();
    this.miniChefes = new Map();
  }

  registrarIlha(definicaoIlha) {
    if (definicaoIlha?.chefePrincipal) {
      this.chefesPrincipais.set(definicaoIlha.chefePrincipal.id, {
        ...structuredClone(definicaoIlha.chefePrincipal),
        ilhaId: definicaoIlha.id
      });
    }
    for (const mc of definicaoIlha?.miniChefes || []) {
      this.miniChefes.set(mc.id, {
        ...structuredClone(mc),
        ilhaId: definicaoIlha.id
      });
    }
  }

  obterChefePrincipalPorIlha(ilhaId) {
    for (const chefe of this.chefesPrincipais.values()) {
      if (chefe.ilhaId === ilhaId) return structuredClone(chefe);
    }
    return null;
  }

  obterMiniChefesPorIlha(ilhaId) {
    const lista = [];
    for (const mc of this.miniChefes.values()) {
      if (mc.ilhaId === ilhaId) lista.push(structuredClone(mc));
    }
    return lista;
  }

  obterMiniChefePorId(miniChefeId) {
    const mc = this.miniChefes.get(miniChefeId);
    return mc ? structuredClone(mc) : null;
  }

  obterChefePrincipalPorId(chefeId) {
    const c = this.chefesPrincipais.get(chefeId);
    return c ? structuredClone(c) : null;
  }
}
