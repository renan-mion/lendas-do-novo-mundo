import { HakiRegistry } from './HakiRegistry.js';
import { HakiValidator } from './HakiValidator.js';
import { HakiUnlockResolver } from './HakiUnlockResolver.js';
import { HakiProgressionManager } from './HakiProgressionManager.js';
import { HakiAbilityResolver } from './HakiAbilityResolver.js';
import { HakiTrainingService } from './HakiTrainingService.js';
import { KingHakiAwakeningManager } from './king/KingHakiAwakeningManager.js';

/**
 * Orquestrador principal do Sistema de Haki, Treinamento e Despertar do Haki do Rei.
 * Coordena os três tipos distintos (Observação, Armamento e Rei),
 * evolução de domínio, habilidades associadas, treinamentos e persistência.
 */
export class HakiManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.registry = opcoes.registry || new HakiRegistry(opcoes);
    this.validator = opcoes.validator || new HakiValidator(this.registry);
    this.unlockResolver =
      opcoes.unlockResolver || new HakiUnlockResolver(this.registry, this.validator, this.bus);
    this.progressionManager =
      opcoes.progressionManager || new HakiProgressionManager(this.registry, this.bus);
    this.abilityResolver =
      opcoes.abilityResolver ||
      new HakiAbilityResolver(this.registry, this.validator, opcoes.abilityManager || null, this.bus);

    this.trainingService =
      opcoes.trainingService ||
      new HakiTrainingService({
        validator: this.validator,
        unlockResolver: this.unlockResolver,
        progressionManager: this.progressionManager,
        abilityResolver: this.abilityResolver,
        bus: this.bus
      });

    this.kingAwakeningManager =
      opcoes.kingAwakeningManager ||
      new KingHakiAwakeningManager({
        unlockResolver: this.unlockResolver,
        abilityResolver: this.abilityResolver,
        bus: this.bus
      });
  }

  vincularAbilityManager(abilityManager) {
    if (!abilityManager) return;
    this.abilityResolver.abilityManager = abilityManager;
    this.abilityResolver.sincronizarCatalogoNoAbilityRegistry();
  }

  listarTipos() {
    return this.registry.listarTipos();
  }

  obterDefinicao(hakiId) {
    return this.registry.obterTipo(hakiId);
  }

  possuiHaki(jogador, hakiId = null) {
    return this.validator.possuiHaki(jogador, hakiId);
  }

  obterHakiJogador(jogador, hakiId) {
    return this.validator.obterHakiJogador(jogador, hakiId);
  }

  treinar(jogador, sessaoId, contexto = {}) {
    return this.trainingService.executarTreinamento(jogador, sessaoId, contexto);
  }

  despertarPorTreinamento(jogador, hakiId, origem = 'treinamento_manual', extras = {}) {
    const res = this.unlockResolver.desbloquear(jogador, hakiId, {
      viaTreinamento: true,
      origem,
      ...extras
    });
    if (res.ok) {
      this.abilityResolver.desbloquearHabilidadesDisponiveis(jogador);
    }
    return res;
  }

  evoluirHaki(jogador, hakiId, xp = 50) {
    const res = this.progressionManager.evoluir(jogador, hakiId, xp);
    if (res.ok) {
      this.abilityResolver.desbloquearHabilidadesDisponiveis(jogador);
    }
    return res;
  }

  avaliarDespertarHakiDoRei(jogador, contexto = {}) {
    return this.kingAwakeningManager.avaliarTentativaDespertar(jogador, contexto);
  }

  calcularModificadoresCombate(unidade) {
    return this.progressionManager.calcularModificadoresUnidade(unidade);
  }

  serializar() {
    return {
      treinamentosRealizados: this.trainingService.serializar(),
      despertarHakiRei: this.kingAwakeningManager.serializar()
    };
  }

  restaurar(dadosSalvos, jogador = null) {
    if (dadosSalvos?.treinamentosRealizados) {
      this.trainingService.restaurar(dadosSalvos.treinamentosRealizados);
    }
    if (dadosSalvos?.despertarHakiRei || jogador) {
      this.kingAwakeningManager.restaurar(dadosSalvos?.despertarHakiRei || {}, jogador);
    }
    if (jogador) {
      this.abilityResolver.desbloquearHabilidadesDisponiveis(jogador);
    }
  }
}
