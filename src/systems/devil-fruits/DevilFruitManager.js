import { DevilFruitRegistry } from './DevilFruitRegistry.js';
import { DevilFruitValidator } from './DevilFruitValidator.js';
import { DevilFruitConsumptionService } from './DevilFruitConsumptionService.js';
import { DevilFruitAbilityResolver } from './DevilFruitAbilityResolver.js';
import { DevilFruitEffectManager } from './DevilFruitEffectManager.js';
import { DevilFruitWeaknessManager } from './DevilFruitWeaknessManager.js';
import { FruitAcquisitionManager } from './acquisition/FruitAcquisitionManager.js';
import { FruitAbilityRegistry } from './abilities/FruitAbilityRegistry.js';
import { FruitAbilityValidator } from './abilities/FruitAbilityValidator.js';
import { FruitAbilityExecutor } from './abilities/FruitAbilityExecutor.js';
import { FruitTransformationManager } from './abilities/FruitTransformationManager.js';
import { FruitPassiveEffectManager } from './abilities/FruitPassiveEffectManager.js';

/**
 * Orquestrador central do Sistema de Akuma no Mi, Aquisição, Raridade,
 * Consumo, Transformações e Persistência.
 */
export class DevilFruitManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.registry = opcoes.registry || new DevilFruitRegistry(opcoes.frutasExtras || []);
    this.validator = new DevilFruitValidator(this.registry);
    this.abilityResolver = new DevilFruitAbilityResolver(opcoes.abilityManager || null);
    this.effectManager = new DevilFruitEffectManager();
    this.weaknessManager = new DevilFruitWeaknessManager();

    this.fruitAbilityRegistry = new FruitAbilityRegistry(this.registry);
    this.fruitAbilityValidator = new FruitAbilityValidator(this.fruitAbilityRegistry);
    this.transformationManager = new FruitTransformationManager(this.bus);
    this.passiveEffectManager = new FruitPassiveEffectManager();
    this.abilityExecutor = new FruitAbilityExecutor(
      this.fruitAbilityRegistry,
      this.fruitAbilityValidator,
      this.transformationManager
    );

    this.acquisitionManager = new FruitAcquisitionManager(
      this.registry,
      opcoes.inventorySystem || null,
      this.bus
    );

    this.consumptionService = new DevilFruitConsumptionService({
      registry: this.registry,
      validator: this.validator,
      abilityResolver: this.abilityResolver,
      effectManager: this.effectManager,
      weaknessManager: this.weaknessManager,
      transformationManager: this.transformationManager,
      inventorySystem: opcoes.inventorySystem || null,
      bus: this.bus
    });
  }

  vincularServicos({ abilityManager, inventorySystem }) {
    if (abilityManager) {
      this.abilityResolver.abilityManager = abilityManager;
    }
    if (inventorySystem) {
      this.consumptionService.inventorySystem = inventorySystem;
      this.acquisitionManager.inventorySystem = inventorySystem;
      this.acquisitionManager.purchaseService.inventorySystem = inventorySystem;
      this.acquisitionManager.rewardService.inventorySystem = inventorySystem;
    }
  }

  consumirFruta(jogador, frutaId, opcoes = {}) {
    return this.consumptionService.consumir(jogador, frutaId, opcoes);
  }

  alternarTransformacao(jogador) {
    return this.transformationManager.alternarTransformacao(jogador);
  }

  atualizarDominioFruta(jogador, nivelDominio) {
    if (!jogador?.akumaNoMi) {
      return { ok: false, motivo: 'Jogador não possui Akuma no Mi ativa.' };
    }
    if (!jogador.akumaNoMi.dominio) {
      jogador.akumaNoMi.dominio = { nivelAtual: 1, nivelMaximo: 5, xpAtual: 0, xpPorNivel: 100 };
    }
    const maxNv = jogador.akumaNoMi.dominio.nivelMaximo || 5;
    const nv = Math.max(1, Math.min(maxNv, Number(nivelDominio) || 1));
    jogador.akumaNoMi.dominio.nivelAtual = nv;
    const sync = this.abilityResolver.sincronizarTecnicasPorDominio(jogador, jogador.akumaNoMi);
    return { ok: true, nivelDominio: nv, ...sync };
  }

  serializar() {
    return {
      historicoAquisicoes: this.acquisitionManager.serializar()
    };
  }

  restaurar(dadosSalvos, jogador = null) {
    if (dadosSalvos?.historicoAquisicoes) {
      this.acquisitionManager.restaurar(dadosSalvos.historicoAquisicoes);
    }
    if (jogador?.akumaNoMi) {
      this.weaknessManager.aplicarFraquezas(jogador, jogador.akumaNoMi);
      this.effectManager.aplicarEfeitosPassivos(jogador, jogador.akumaNoMi);
      this.abilityResolver.sincronizarTecnicasPorDominio(jogador, jogador.akumaNoMi);
    }
  }
}
