import regrasPadrao from '../../data/world/biome_composition_rules.json';

/**
 * Seletor determinístico de assets para geração procedural futura (Etapa 22.2+).
 * Seleciona assets e variações a partir de:
 * - bioma
 * - tipo de terreno
 * - densidade de vegetação
 * - proximidade de caminhos
 * - proximidade de construções
 * - região geográfica
 * - regras de composição e semente determinística.
 *
 * Não altera o algoritmo atual de geração de terreno do IslandMapGenerator;
 * prepara a interface limpa e testável para plugar assets reais na Etapa 22.2.
 */
export class ProceduralAssetSelector {
  constructor(assetRegistry = null, regrasCustom = null) {
    this.assetRegistry = assetRegistry;
    this.regras = structuredClone(regrasCustom || regrasPadrao);
  }

  /**
   * Hash determinístico puro [0, 1) a partir de coordenadas, semente e sal de camada.
   */
  hashDeterministico(x, y, semente = 1, sal = 0) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(semente | 0, 1442695041) + Math.imul(sal | 0, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }

  obterPerfilBioma(bioma = 'tropical') {
    return this.regras.biomas?.[bioma] || this.regras.biomas?.tropical || {
      densidadeVegetacaoPadrao: 0.5,
      distanciaMinimaCaminhoArvore: 2,
      distanciaMinimaConstrucaoArvore: 2,
      regras: {}
    };
  }

  /**
   * Seleciona um asset candidato + variação determinística respeitando o contexto espacial.
   */
  selecionarAsset({
    bioma = 'tropical',
    terreno = 'grama',
    grupoRegra = 'arvores_floresta',
    densidadeVegetacao = null,
    distanciaCaminho = 99,
    distanciaConstrucao = 99,
    regiao = 'campo',
    x = 0,
    y = 0,
    semente = 42
  } = {}) {
    const perfil = this.obterPerfilBioma(bioma);

    // Regras de composição espacial (evita sufocar estradas e fachadas de construções)
    if (grupoRegra === 'arvores_floresta') {
      if (distanciaCaminho < (perfil.distanciaMinimaCaminhoArvore ?? 2)) return null;
      if (distanciaConstrucao < (perfil.distanciaMinimaConstrucaoArvore ?? 2)) return null;
      const limiar = densidadeVegetacao ?? perfil.densidadeVegetacaoPadrao ?? 0.5;
      const rolagemDens = this.hashDeterministico(x, y, semente, 11);
      if (rolagemDens > limiar) return null;
    }

    if (grupoRegra === 'decoracao_vila' && distanciaConstrucao > 5 && distanciaCaminho > 3) {
      return null;
    }

    const candidatosBrutos = perfil.regras?.[grupoRegra] || [];
    const candidatos = candidatosBrutos.filter((c) => {
      if (Array.isArray(c.terrenos) && !c.terrenos.includes(terreno)) return false;
      if (regiao === 'porto' && grupoRegra === 'decoracao_vila' && Array.isArray(c.tags)) {
        return c.tags.includes('porto') || c.tags.includes('vila');
      }
      return true;
    });

    if (candidatos.length === 0) return null;

    const somaPesos = candidatos.reduce((acc, c) => acc + (c.peso || 1), 0);
    let cursor = this.hashDeterministico(x, y, semente, 29) * somaPesos;
    let escolhido = candidatos[0];

    for (const cand of candidatos) {
      cursor -= cand.peso || 1;
      if (cursor <= 0) {
        escolhido = cand;
        break;
      }
    }

    const metadados = this.assetRegistry?.obter?.(escolhido.assetId) || null;
    let variacaoEscolhida = null;

    if (metadados?.variacoes?.length > 0) {
      const idxVar = Math.floor(
        this.hashDeterministico(x, y, semente, 73) * metadados.variacoes.length
      );
      variacaoEscolhida = metadados.variacoes[idxVar];
    }

    return {
      assetId: escolhido.assetId,
      chaveTextura: variacaoEscolhida?.id || escolhido.assetId,
      variacaoId: variacaoEscolhida?.id || null,
      bioma,
      terreno,
      regiao,
      metadados
    };
  }
}
