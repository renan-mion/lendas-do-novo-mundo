import { EVENTOS_HAKI } from './HakiEvents.js';
import { derivarEstadoPoderes } from '../abilities/powerState.js';

/**
 * Resolve e executa o desbloqueio inicial de cada tipo de Haki,
 * garantindo que nenhum tipo seja concedido automaticamente por subida de nível comum.
 */
export class HakiUnlockResolver {
  constructor(registry, validator, bus = null) {
    this.registry = registry;
    this.validator = validator;
    this.bus = bus;
  }

  desbloquear(jogador, hakiId, contexto = {}) {
    if (!Array.isArray(jogador.haki)) jogador.haki = [];
    const validacao = this.validator.validarDesbloqueio(jogador, hakiId, contexto);
    if (!validacao.ok) {
      return validacao;
    }

    const def = this.registry.obterTipo(hakiId);
    const nivelConfig = this.registry.obterConfiguracaoNivel(hakiId, 1);

    const instancia = {
      ...structuredClone(def),
      nivelDominio: 1,
      xpDominio: 0,
      estagioTitulo: nivelConfig.titulo || 'Iniciado',
      atributosAtivos: structuredClone(nivelConfig),
      adquiridoEm: contexto.origem || (contexto.viaDespertarRei ? 'despertar_raro' : 'treinamento')
    };

    jogador.haki.push(instancia);
    jogador.energiaMax = (jogador.energiaMax || 50) + 10;
    jogador.energiaAtual = Math.min(jogador.energiaMax, (jogador.energiaAtual || 0) + 10);
    jogador.poderes = derivarEstadoPoderes(jogador);

    this.bus?.emit(EVENTOS_HAKI.HAKI_DESBLOQUEADO, {
      hakiId,
      nome: def.nome,
      origem: instancia.adquiridoEm
    });

    return { ok: true, haki: instancia };
  }
}
