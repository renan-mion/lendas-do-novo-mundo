/**
 * Converte uma Akuma no Mi em item de inventário coletável (baús especiais, locais secretos, eventos)
 * evitando duplicação se a fruta já foi obtida anteriormente na campanha.
 */
export class FruitLootResolver {
  constructor(registry, spawnResolver) {
    this.registry = registry;
    this.spawnResolver = spawnResolver;
  }

  criarItemInventarioFruta(fruta) {
    const rar = this.registry.obterRaridade(fruta.raridade);
    return {
      id: `fruit_item_${fruta.id}`,
      frutaId: fruta.id,
      nome: `Akuma no Mi: ${fruta.nome}`,
      categoria: 'akuma_no_mi',
      raridade: fruta.raridade,
      raridadeNome: rar?.nome || fruta.categoria,
      categoriaFruta: fruta.categoria,
      preco: fruta.valorComercio || 20000,
      icone: fruta.icone,
      aparenciaItem: structuredClone(fruta.aparenciaItem || {}),
      descricao: `${fruta.descricao} [${fruta.categoria} • Raridade: ${rar?.nome || fruta.raridade}]`
    };
  }

  resolverTesouroEspecial(contexto = {}, frutasJaObtidas = new Set(), rng = Math.random) {
    const fruta = contexto.frutaIdForcada
      ? this.registry.obterFruta(contexto.frutaIdForcada)
      : this.spawnResolver.sortearFrutaParaContexto({ ...contexto, metodo: 'bau_especial' }, rng);

    if (!fruta || frutasJaObtidas.has(fruta.id)) {
      return null;
    }

    return {
      fruta,
      itemInventario: this.criarItemInventarioFruta(fruta)
    };
  }
}
