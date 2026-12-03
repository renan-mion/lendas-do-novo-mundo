import { EVENTOS_AKUMA } from '../DevilFruitEvents.js';

/**
 * Gerencia venda e compra de Akuma no Mi em mercadores especializados.
 * Impede venda em lojas comuns e calcula preço conforme categoria, raridade,
 * configuração do vendedor e modificadores do mundo.
 */
export class FruitPurchaseService {
  constructor(registry, lootResolver, inventorySystem = null, bus = null) {
    this.registry = registry;
    this.lootResolver = lootResolver;
    this.inventorySystem = inventorySystem;
    this.bus = bus;
  }

  calcularPrecoVenda(fruta, vendedorConfig = {}, modificadorMundo = 1.0) {
    const rar = this.registry.obterRaridade(fruta.raridade);
    const multRaridade = rar?.multiplicadorValor ?? 1.0;
    const multVendedor = vendedorConfig.multiplicadorPreco ?? 1.0;
    const base = fruta.valorComercio || 15000;
    return Math.round((base * multRaridade * multVendedor * modificadorMundo) / 100) * 100;
  }

  listarOfertasVendedor(vendedorConfig = {}, frutasJaObtidas = new Set(), modificadorMundo = 1.0) {
    if (!vendedorConfig.mercadorEspecializadoAkuma) {
      return [];
    }

    const idsPermitidos = vendedorConfig.estoqueFrutasIds || [];
    const ofertas = [];

    for (const fId of idsPermitidos) {
      if (frutasJaObtidas.has(fId)) continue;
      const fruta = this.registry.obterFruta(fId);
      if (!fruta) continue;

      const rar = this.registry.obterRaridade(fruta.raridade);
      if (!rar?.regrasObtencao?.mercadoresEspecializados) continue;
      if (!fruta.metodosAquisicao?.includes('comercio_npc')) continue;

      ofertas.push({
        fruta,
        precoFinal: this.calcularPrecoVenda(fruta, vendedorConfig, modificadorMundo)
      });
    }

    return ofertas;
  }

  comprarFruta(jogador, frutaId, vendedorConfig = {}, frutasJaObtidas = new Set(), modificadorMundo = 1.0) {
    if (!vendedorConfig.mercadorEspecializadoAkuma) {
      return { ok: false, motivo: 'Lojas comuns não comercializam Akuma no Mi.' };
    }
    const ofertas = this.listarOfertasVendedor(vendedorConfig, frutasJaObtidas, modificadorMundo);
    const oferta = ofertas.find((o) => o.fruta.id === frutaId);
    if (!oferta) {
      return { ok: false, motivo: 'Esta Akuma no Mi não está disponível com este vendedor.' };
    }
    if ((jogador.berries || 0) < oferta.precoFinal) {
      return {
        ok: false,
        motivo: `Berries insuficientes (requer ฿ ${oferta.precoFinal.toLocaleString('pt-BR')}).`
      };
    }

    jogador.berries -= oferta.precoFinal;
    const item = this.lootResolver.criarItemInventarioFruta(oferta.fruta);

    if (this.inventorySystem) {
      this.inventorySystem.adicionarItem(jogador, item, 1);
    } else {
      if (!Array.isArray(jogador.inventario)) jogador.inventario = [];
      jogador.inventario.push({ ...item, quantidade: 1 });
    }

    this.bus?.emit(EVENTOS_AKUMA.FRUTA_COMPRADA, {
      frutaId: oferta.fruta.id,
      nome: oferta.fruta.nome,
      precoPago: oferta.precoFinal
    });

    return {
      ok: true,
      fruta: oferta.fruta,
      item,
      precoPago: oferta.precoFinal,
      mensagem: `🍎 Você adquiriu ${oferta.fruta.nome} por ฿ ${oferta.precoFinal.toLocaleString('pt-BR')}!`
    };
  }
}
