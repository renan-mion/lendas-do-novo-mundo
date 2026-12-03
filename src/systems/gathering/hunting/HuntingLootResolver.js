/**
 * Calcula recursos obtidos após abater um animal na caçada.
 */
export class HuntingLootResolver {
  gerarEspolio(animalDef, rng = Math.random) {
    const obtidos = [];
    for (const regra of animalDef?.recursosObtidos || []) {
      const chance = regra.chance ?? 1.0;
      if (rng() <= chance) {
        const min = regra.quantidadeMin ?? 1;
        const max = regra.quantidadeMax ?? min;
        const qtd = min + Math.floor(rng() * (max - min + 1));
        obtidos.push({
          itemId: regra.itemId,
          quantidade: qtd
        });
      }
    }
    return obtidos;
  }
}
