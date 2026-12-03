import encounterSettings from '../../data/world/events/encounter_settings.json';

/**
 * Catálogo de configurações de encontros terrestres (emboscadas e roubos)
 * por ilha e parâmetros globais.
 */
export class WorldEventRegistry {
  constructor(configCustom = null) {
    this.config = structuredClone(configCustom || encounterSettings);
  }

  obterConfigPadrao() {
    return structuredClone(this.config.padrao || {});
  }

  obterConfigIlha(ilhaId) {
    const padrao = this.obterConfigPadrao();
    const especifica = this.config.ilhas?.[ilhaId] || {};
    return {
      ...padrao,
      ...especifica,
      gruposPossiveis: structuredClone(especifica.gruposPossiveis || [])
    };
  }
}
