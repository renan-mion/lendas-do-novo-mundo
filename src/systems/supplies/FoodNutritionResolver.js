/**
 * Calcula valor nutricional, recuperação de HP/Energia/Suprimentos
 * e regras de efeitos temporários não-cumulativos indefinidamente.
 */
export class FoodNutritionResolver {
  constructor(foodRegistry) {
    this.foodRegistry = foodRegistry;
  }

  calcularBeneficios(itemId, tamanhoTripulacao = 1) {
    const item = this.foodRegistry.obterItemAlimentar(itemId);
    if (!item) return null;

    const nutricao = item.valorNutricional || 10;
    const rec = item.recuperacao || {
      hp: Math.max(4, Math.round(nutricao * 0.4)),
      energia: Math.max(4, Math.round(nutricao * 0.4)),
      suprimentosTripulacao: Math.max(5, Math.round(nutricao * 0.5)),
      moralTripulacao: 1
    };

    // Quanto maior a tripulação, maior o consumo relativo de suprimentos por refeição,
    // mas sem tornar a administração punitiva.
    const fatorTripulacao = Math.max(1, 1 + (Math.max(1, tamanhoTripulacao) - 1) * 0.15);
    const suprimentosPorPessoa = Math.max(
      4,
      Math.round((rec.suprimentosTripulacao || 10) / fatorTripulacao)
    );

    return {
      itemId: item.id,
      nome: item.nome,
      categoria: item.categoria,
      valorNutricional: nutricao,
      hp: rec.hp || 0,
      energia: rec.energia || 0,
      suprimentosTripulacao: suprimentosPorPessoa,
      moralTripulacao: rec.moralTripulacao || 0,
      efeitoTemporario: item.efeitoTemporario ? structuredClone(item.efeitoTemporario) : null
    };
  }
}
