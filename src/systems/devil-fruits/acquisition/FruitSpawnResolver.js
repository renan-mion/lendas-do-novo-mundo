/**
 * Resolve quais Akuma no Mi podem aparecer em determinada ilha ou região,
 * ponderando pela ordem de raridade e pelos parâmetros de distribuição do mundo.
 */
export class FruitSpawnResolver {
  constructor(registry) {
    this.registry = registry;
  }

  listarElegiveisParaContexto({ ilhaId = null, marId = null, nivelIlha = 1, metodo = null } = {}) {
    return this.registry.listarTodas().filter((fruta) => {
      const rar = this.registry.obterRaridade(fruta.raridade);
      const dist = rar?.distribuicaoMundo || {};

      if (nivelIlha < (dist.nivelMinimoIlha || 1)) return false;
      if (marId && Array.isArray(dist.maresPermitidos) && !dist.maresPermitidos.includes(marId)) {
        return false;
      }
      if (metodo && Array.isArray(fruta.metodosAquisicao) && !fruta.metodosAquisicao.includes(metodo)) {
        return false;
      }
      if (ilhaId && Array.isArray(fruta.ilhasDistribuicao) && fruta.ilhasDistribuicao.length > 0) {
        return fruta.ilhasDistribuicao.includes(ilhaId);
      }
      return true;
    });
  }

  sortearFrutaParaContexto(contexto = {}, rng = Math.random) {
    const elegiveis = this.listarElegiveisParaContexto(contexto);
    if (elegiveis.length === 0) return null;

    const ponderadas = elegiveis.map((f) => {
      const rar = this.registry.obterRaridade(f.raridade);
      const peso = (rar?.distribuicaoMundo?.pesoBaseSpawn ?? 10) * (rar?.multiplicadorProbabilidade ?? 1);
      return { fruta: f, peso: Math.max(0.1, peso) };
    });

    const somaTotal = ponderadas.reduce((acc, p) => acc + p.peso, 0);
    let alvo = rng() * somaTotal;
    for (const item of ponderadas) {
      alvo -= item.peso;
      if (alvo <= 0) return structuredClone(item.fruta);
    }
    return structuredClone(ponderadas[0].fruta);
  }
}
