import { AbilityRegistry } from './AbilityRegistry.js';
import { AbilityValidator } from './AbilityValidator.js';
import { AbilityUnlockService } from './AbilityUnlockService.js';

/**
 * Fachada do sistema de habilidades: combina registro, validação e desbloqueio
 * sem concentrar as regras em uma única classe.
 */
export class AbilityManager {
  constructor(catalogos = {}, bus = null) {
    this.validator = new AbilityValidator();
    this.registry = new AbilityRegistry(this.validator);
    this.registry.registrarRacasEClasses(catalogos.racasClasses);
    this.registry.registrarConvencionais(catalogos.habilidadesConvencionais?.habilidades || []);
    this.unlockService = new AbilityUnlockService(this.registry, this.validator, bus);
  }

  habilidadesIniciais(raca, classe) {
    return this.unlockService.habilidadesIniciais(raca, classe);
  }

  listarDoJogador(jogador, { tipo = null } = {}) {
    return (jogador?.habilidades || []).filter((h) => !tipo || h.tipo === tipo);
  }

  listarDisponiveisParaAprender(jogador, rotaId = null) {
    return this.registry
      .listar()
      .filter((def) => this.validator.validarDesbloqueio(jogador, def, rotaId).ok);
  }

  desbloquear(jogador, habilidadeId, rotaId = null) {
    return this.unlockService.desbloquear(jogador, habilidadeId, rotaId);
  }

  desbloquearPorNivel(jogador, rotaId = null) {
    return this.unlockService.desbloquearPorNivel(jogador, rotaId);
  }

  concederAkumaNoMi(jogador, frutaId, akumaSystem) {
    return this.unlockService.concederAkumaNoMi(jogador, frutaId, akumaSystem);
  }

  despertarHaki(jogador, hakiId, hakiSystem) {
    return this.unlockService.despertarHaki(jogador, hakiId, hakiSystem);
  }
}
