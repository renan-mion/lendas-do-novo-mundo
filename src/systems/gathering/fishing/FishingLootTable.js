/**
 * Sorteia exclusivamente entre as espécies autorizadas para aquele ponto de pesca,
 * calculando tamanho em centímetros e valor nutricional proporcional.
 */
export class FishingLootTable {
  constructor(spotRegistry) {
    this.spotRegistry = spotRegistry;
  }

  sortearCaptura(ponto, rng = Math.random) {
    const entradas = (ponto.especiesDisponiveis || [])
      .map((entry) => {
        const def = this.spotRegistry.obterEspecie(entry.especieId);
        return def ? { def, peso: entry.peso || 10 } : null;
      })
      .filter(Boolean);

    if (entradas.length === 0) return null;

    const somaPesos = entradas.reduce((acc, e) => acc + e.peso, 0);
    let alvo = rng() * somaPesos;
    let escolhida = entradas[0].def;

    for (const item of entradas) {
      alvo -= item.peso;
      if (alvo <= 0) {
        escolhida = item.def;
        break;
      }
    }

    const minCm = escolhida.tamanhoMinCm || 20;
    const maxCm = escolhida.tamanhoMaxCm || 50;
    const fatorTamanho = rng();
    const tamanhoCm = Math.round(minCm + fatorTamanho * (maxCm - minCm));
    const bonusNutricaoTamanho = fatorTamanho > 0.75 ? 1.2 : 1.0;
    const valorNutricionalFinal = Math.round(
      (escolhida.valorNutricional || 12) * bonusNutricaoTamanho
    );

    return {
      especieId: escolhida.id,
      itemId: escolhida.itemId,
      nome: escolhida.nome,
      raridade: escolhida.raridade,
      tamanhoCm,
      valorNutricional: valorNutricionalFinal,
      xp: escolhida.xp || 15
    };
  }
}
