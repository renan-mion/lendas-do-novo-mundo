import { FruitSpawnResolver } from './FruitSpawnResolver.js';
import { FruitLootResolver } from './FruitLootResolver.js';
import { FruitPurchaseService } from './FruitPurchaseService.js';
import { FruitRewardService } from './FruitRewardService.js';

/**
 * Coordena todos os canais de obtenção de Akuma no Mi no mundo
 * (baús especiais, locais secretos, recompensas de missão, eventos e comércio especializado),
 * mantendo histórico persistente de frutas já obtidas.
 */
export class FruitAcquisitionManager {
  constructor(registry, inventorySystem = null, bus = null) {
    this.registry = registry;
    this.inventorySystem = inventorySystem;
    this.bus = bus;
    this.spawnResolver = new FruitSpawnResolver(registry);
    this.lootResolver = new FruitLootResolver(registry, this.spawnResolver);
    this.purchaseService = new FruitPurchaseService(registry, this.lootResolver, inventorySystem, bus);
    this.rewardService = new FruitRewardService(registry, this.lootResolver, inventorySystem, bus);
    this.historicoAquisicoes = [];
  }

  obterIdsJaObtidos() {
    return new Set(this.historicoAquisicoes.map((h) => h.frutaId));
  }

  registrarAquisicao(frutaId, metodo, detalhe = '') {
    this.historicoAquisicoes.push({
      frutaId,
      metodo,
      detalhe,
      data: new Date().toISOString()
    });
  }

  obterDeBauOuSegredo(jogador, contexto = {}, rng = Math.random) {
    const res = this.lootResolver.resolverTesouroEspecial(contexto, this.obterIdsJaObtidos(), rng);
    if (!res) return null;

    if (this.inventorySystem) {
      this.inventorySystem.adicionarItem(jogador, res.itemInventario, 1);
    } else {
      if (!Array.isArray(jogador.inventario)) jogador.inventario = [];
      jogador.inventario.push({ ...res.itemInventario, quantidade: 1 });
    }

    this.registrarAquisicao(res.fruta.id, contexto.metodo || 'bau_especial', contexto.origem || '');
    return res;
  }

  comprarDeVendedor(jogador, frutaId, vendedorConfig, modificadorMundo = 1.0) {
    const res = this.purchaseService.comprarFruta(
      jogador,
      frutaId,
      vendedorConfig,
      this.obterIdsJaObtidos(),
      modificadorMundo
    );
    if (res.ok) {
      this.registrarAquisicao(frutaId, 'comercio_npc', vendedorConfig.nome || 'Mercador');
    }
    return res;
  }

  concederRecompensa(jogador, frutaId, origem = 'recompensa_missao') {
    const res = this.rewardService.concederFrutaComoRecompensa(
      jogador,
      frutaId,
      origem,
      this.obterIdsJaObtidos()
    );
    if (res.ok) {
      this.registrarAquisicao(frutaId, origem, origem);
    }
    return res;
  }

  serializar() {
    return structuredClone(this.historicoAquisicoes);
  }

  restaurar(lista) {
    this.historicoAquisicoes = Array.isArray(lista) ? structuredClone(lista) : [];
  }
}
