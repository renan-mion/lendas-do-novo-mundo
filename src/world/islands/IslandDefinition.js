/**
 * Valida e normaliza a definição estrutural de uma ilha, suas regiões,
 * mini chefes e seu chefe principal único.
 */
export class IslandDefinition {
  constructor(dados, sizeResolver) {
    this.validar(dados, sizeResolver);
    const cat = sizeResolver.obterCategoria(dados.categoriaTamanho);
    const nivelChefe = sizeResolver.resolverNivelChefe(
      cat.id,
      dados.chefePrincipal?.nivel ?? dados.nivelChefe ?? null
    );

    this.id = dados.id;
    this.nome = dados.nome;
    this.mar = dados.mar || 'east_blue';
    this.bioma = dados.bioma || 'tropical';
    this.categoriaTamanho = cat.id;
    this.faccaoDominante = dados.faccaoDominante || 'marinheiro';
    this.nivelChefe = nivelChefe;
    this.multiplicadorDificuldade = dados.multiplicadorDificuldade ?? 1.0;
    this.mapaId = dados.mapaId || dados.id;
    this.areaConfrontoFinal = structuredClone(dados.areaConfrontoFinal || null);
    this.pontosInteresse = structuredClone(dados.pontosInteresse || []);
    this.locaisImportantes = structuredClone(dados.locaisImportantes || []);
    this.regioes = structuredClone(dados.regioes || []);
    this.miniChefes = structuredClone(dados.miniChefes || []);
    this.chefePrincipal = {
      ...structuredClone(dados.chefePrincipal),
      nivel: nivelChefe,
      ilhaId: dados.id
    };
    this.recompensasConquista = structuredClone(dados.recompensasConquista || cat.recompensasBase);
    this.reacoesNpcs = structuredClone(dados.reacoesNpcs || {});
  }

  validar(dados, sizeResolver) {
    if (!dados || typeof dados !== 'object') {
      throw new Error('Definição de ilha inválida.');
    }
    if (!dados.id || !dados.nome) {
      throw new Error('Ilha deve possuir id e nome.');
    }
    if (!dados.categoriaTamanho || !sizeResolver) {
      throw new Error(`Ilha "${dados.id}" deve possuir categoriaTamanho válida.`);
    }
    const cat = sizeResolver.obterCategoria(dados.categoriaTamanho);
    if (!Array.isArray(dados.regioes) || dados.regioes.length === 0) {
      throw new Error(`Ilha "${dados.id}" deve definir ao menos uma região.`);
    }
    if (!dados.chefePrincipal || !dados.chefePrincipal.id || !dados.chefePrincipal.nome) {
      throw new Error(`Ilha "${dados.id}" deve definir exatamente um chefePrincipal válido.`);
    }
    if (Array.isArray(dados.chefePrincipal)) {
      throw new Error(`Ilha "${dados.id}" não pode possuir múltiplos chefes principais.`);
    }
    const nivel = dados.chefePrincipal.nivel ?? dados.nivelChefe;
    if (typeof nivel === 'number' && (nivel < cat.nivelChefeMin || nivel > cat.nivelChefeMax)) {
      throw new Error(
        `Nível do chefe (${nivel}) fora da faixa da categoria "${cat.nome}" (${cat.nivelChefeMin}-${cat.nivelChefeMax}).`
      );
    }
  }
}
