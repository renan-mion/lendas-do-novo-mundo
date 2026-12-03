import { EVENTOS_AKUMA } from '../DevilFruitEvents.js';

/**
 * Concede Akuma no Mi como recompensa de missões especiais, chefes ou eventos raros.
 */
export class FruitRewardService {
  constructor(registry, lootResolver, inventorySystem = null, bus = null) {
    this.registry = registry;
    this.lootResolver = lootResolver;
    this.inventorySystem = inventorySystem;
    this.bus = bus;
  }

  concederFrutaComoRecompensa(jogador, frutaId, origem = 'recompensa_missao', frutasJaObtidas = new Set()) {
    const fruta = this.registry.obterFruta(frutaId);
    if (!fruta) {
      return { ok: false, motivo: `Fruta não encontrada: "${frutaId}".` };
    }
    if (frutasJaObtidas.has(fruta.id)) {
      return { ok: false, motivo: `${fruta.nome} já foi obtida anteriormente nesta aventura.` };
    }

    const item = this.lootResolver.criarItemInventarioFruta(fruta);
    if (this.inventorySystem) {
      this.inventorySystem.adicionarItem(jogador, item, 1);
    } else {
      if (!Array.isArray(jogador.inventario)) jogador.inventario = [];
      jogador.inventario.push({ ...item, quantidade: 1 });
    }

    this.bus?.emit(EVENTOS_AKUMA.FRUTA_OBTIDA, {
      frutaId: fruta.id,
      nome: fruta.nome,
      origem
    });

    return {
      ok: true,
      fruta,
      item,
      mensagem: `🎁 Você recebeu a ${fruta.nome} (${origem})!`
    };
  }
}
