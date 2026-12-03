/**
 * Resolve as vantagens concedidas pelos mini chefes ainda ativos ao chefe principal
 * (reforços no combate, aumento de atributos, habilidades extras, recuperação e suporte)
 * e remove automaticamente a contribuição daqueles que já foram derrotados.
 */
export class BossSupportResolver {
  resolverSuportesAtivos(miniChefesDaIlha, bossStateManager) {
    const ativos = (miniChefesDaIlha || []).filter(
      (mc) => !bossStateManager.ehMiniChefeDerrotado(mc.id)
    );

    const resultado = {
      miniChefesAtivos: ativos,
      bonusAtributos: { hpMax: 0, danoBase: 0, defesa: 0 },
      reforcosUnidades: [],
      habilidadesExtras: [],
      recuperacaoPorTurno: 0,
      descricoesVantagens: []
    };

    for (const mc of ativos) {
      const sup = mc.suporteAoChefe;
      if (!sup) continue;

      resultado.descricoesVantagens.push(`${mc.nome}: ${sup.descricao}`);

      if (sup.bonusAtributos) {
        resultado.bonusAtributos.hpMax += sup.bonusAtributos.hpMax || 0;
        resultado.bonusAtributos.danoBase += sup.bonusAtributos.danoBase || 0;
        resultado.bonusAtributos.defesa += sup.bonusAtributos.defesa || 0;
      }

      if (sup.reforcoUnidade) {
        resultado.reforcosUnidades.push({
          ...structuredClone(sup.reforcoUnidade),
          origemMiniChefeId: mc.id
        });
      }

      if (sup.habilidadeExtra) {
        resultado.habilidadesExtras.push(structuredClone(sup.habilidadeExtra));
      }

      if (typeof sup.recuperacaoPorTurno === 'number') {
        resultado.recuperacaoPorTurno += sup.recuperacaoPorTurno;
      }
    }

    return resultado;
  }
}
