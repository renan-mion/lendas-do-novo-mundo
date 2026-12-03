import { FoodRegistry } from './FoodRegistry.js';
import { FoodNutritionResolver } from './FoodNutritionResolver.js';
import { FoodPreparationService } from './FoodPreparationService.js';
import { FoodConsumptionService } from './FoodConsumptionService.js';
import { CrewFoodManager } from './CrewFoodManager.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';

/**
 * Orquestrador unificado de recursos alimentares, receitas, preparo,
 * efeitos temporários e alimentação da tripulação.
 */
export class SupplyManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.foodRegistry = opcoes.foodRegistry || new FoodRegistry(opcoes.dadosCustom);
    this.nutritionResolver = new FoodNutritionResolver(this.foodRegistry);
    this.inventorySystem = opcoes.inventorySystem || null;
    this.questManager = opcoes.questManager || null;
    this.playerService = opcoes.playerService || null;
    this.crewSystem = opcoes.crewSystem || null;
    this.shipService = opcoes.shipService || null;

    this.preparationService = new FoodPreparationService(this.foodRegistry, this.inventorySystem);
    this.consumptionService = new FoodConsumptionService(
      this.foodRegistry,
      this.nutritionResolver,
      this.inventorySystem
    );
    this.crewFoodManager = new CrewFoodManager(
      this.foodRegistry,
      this.nutritionResolver,
      this.consumptionService
    );

    this.receitasDesbloqueadas = new Set(
      this.foodRegistry
        .listarReceitas()
        .filter((r) => r.desbloqueadaPorPadrao)
        .map((r) => r.id)
    );
  }

  vincularServicos({ inventorySystem, questManager, playerService, crewSystem, shipService }) {
    if (inventorySystem) {
      this.inventorySystem = inventorySystem;
      this.preparationService.inventorySystem = inventorySystem;
      this.consumptionService.inventorySystem = inventorySystem;
    }
    if (questManager) this.questManager = questManager;
    if (playerService) this.playerService = playerService;
    if (crewSystem) this.crewSystem = crewSystem;
    if (shipService) this.shipService = shipService;
  }

  desbloquearReceita(receitaId) {
    if (!this.foodRegistry.obterReceita(receitaId)) return false;
    this.receitasDesbloqueadas.add(receitaId);
    return true;
  }

  listarReceitasComStatus(jogador, contexto = {}) {
    return this.foodRegistry.listarReceitas().map((receita) => {
      const check = this.preparationService.podePreparar(
        jogador,
        receita,
        this.receitasDesbloqueadas,
        contexto
      );
      return {
        receita,
        desbloqueada: receita.desbloqueadaPorPadrao || this.receitasDesbloqueadas.has(receita.id),
        podePreparar: check.ok,
        motivo: check.motivo
      };
    });
  }

  prepararAlimento(jogador, receitaId, contexto = {}) {
    const res = this.preparationService.preparar(
      jogador,
      receitaId,
      this.receitasDesbloqueadas,
      contexto
    );
    if (!res.ok) return res;

    if (this.questManager && this.playerService && res.prato) {
      this.questManager.avaliarProgresso(
        {
          pratoPreparado: { itemId: res.prato.id, quantidade: res.quantidade },
          recursoColetado: { itemId: res.prato.id, quantidade: res.quantidade },
          inventarioJogador: jogador.inventario,
          nivelJogador: jogador.nivel
        },
        this.playerService,
        this.inventorySystem,
        null
      );
    }

    this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.mensagem });
    return res;
  }

  alimentarBando(jogador, itemId) {
    const res = this.crewFoodManager.alimentarTripulacao(
      jogador,
      itemId,
      this.crewSystem,
      this.shipService
    );
    if (res.ok) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.mensagem });
    }
    return res;
  }

  entregarSuprimentos(jogador, destinoId, itemId, quantidade = 1) {
    const inv = jogador?.inventario || [];
    const noInv = inv.find((i) => i.id === itemId);
    if (!noInv || (noInv.quantidade || 0) < quantidade) {
      return { ok: false, motivo: 'Quantidade insuficiente no estoque para entregar.' };
    }

    if (this.inventorySystem) {
      this.inventorySystem.removerItem(jogador, itemId, quantidade);
    } else {
      noInv.quantidade -= quantidade;
      if (noInv.quantidade <= 0) jogador.inventario = inv.filter((i) => i.id !== itemId);
    }

    if (this.questManager && this.playerService) {
      this.questManager.avaliarProgresso(
        {
          suprimentosEntregues: { destinoId, itemId, quantidade },
          inventarioJogador: jogador.inventario,
          nivelJogador: jogador.nivel
        },
        this.playerService,
        this.inventorySystem,
        null
      );
    }

    return {
      ok: true,
      mensagem: `📦 Entrega concluída (${quantidade}x ${noInv.nome}) para ${destinoId}!`
    };
  }

  obterResumoEstoque(jogador) {
    return this.crewFoodManager.listarEstoqueAlimentos(jogador);
  }

  serializar() {
    return {
      receitasDesbloqueadas: [...this.receitasDesbloqueadas],
      crewFood: this.crewFoodManager.serializar()
    };
  }

  restaurar(dados) {
    const base = this.foodRegistry
      .listarReceitas()
      .filter((r) => r.desbloqueadaPorPadrao)
      .map((r) => r.id);
    this.receitasDesbloqueadas = new Set([
      ...base,
      ...(Array.isArray(dados?.receitasDesbloqueadas) ? dados.receitasDesbloqueadas : [])
    ]);
    if (dados?.crewFood) {
      this.crewFoodManager.restaurar(dados.crewFood);
    }
  }
}
