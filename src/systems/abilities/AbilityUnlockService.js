import { ORIGENS_HABILIDADE } from './AbilityValidator.js';
import { derivarEstadoPoderes } from './powerState.js';

export const EVENTOS_HABILIDADE = Object.freeze({
  HABILIDADE_DESBLOQUEADA: 'habilidade:desbloqueada',
  PODER_ADQUIRIDO: 'poder:adquirido'
});

/**
 * Único ponto de entrada para o jogador ganhar habilidades e poderes.
 * Habilidades convencionais seguem nível/classe; Akuma no Mi e Haki usam os
 * sistemas próprios (AkumaNoMiSystem e HakiSystem), de forma independente.
 */
export class AbilityUnlockService {
  constructor(registry, validator, bus = null) {
    this.registry = registry;
    this.validator = validator;
    this.bus = bus;
  }

  paraJogador(definicao) {
    const { requisitos, ...dadosDaFicha } = definicao;
    return structuredClone(dadosDaFicha);
  }

  habilidadesIniciais(raca, classe) {
    const ids = [...(raca?.habilidades || []), ...(classe?.habilidades || [])].map((h) => h.id);
    return ids.map((id) => this.registry.obter(id)).filter(Boolean).map((d) => this.paraJogador(d));
  }

  desbloquear(jogador, habilidadeId, rotaId = null) {
    const def = this.registry.obter(habilidadeId);
    const validacao = this.validator.validarDesbloqueio(jogador, def, rotaId);
    if (!validacao.ok) return validacao;

    if (!Array.isArray(jogador.habilidades)) jogador.habilidades = [];
    const habilidade = this.paraJogador(def);
    jogador.habilidades.push(habilidade);
    this.bus?.emit(EVENTOS_HABILIDADE.HABILIDADE_DESBLOQUEADA, { habilidadeId, nome: def.nome });
    return { ok: true, habilidade };
  }

  desbloquearPorNivel(jogador, rotaId = null) {
    const novas = [];
    this.registry.listar({ origem: ORIGENS_HABILIDADE.CONVENCIONAL }).forEach((def) => {
      const resultado = this.desbloquear(jogador, def.id, rotaId);
      if (resultado.ok) novas.push(resultado.habilidade);
    });
    return novas;
  }

  sincronizarPoderes(jogador) {
    jogador.poderes = derivarEstadoPoderes(jogador);
    return jogador.poderes;
  }

  concederAkumaNoMi(jogador, frutaId, akumaSystem) {
    const resultado = akumaSystem.consumirFruta(jogador, frutaId);
    if (resultado.ok) this.registrarPoder(jogador, 'akuma_no_mi', frutaId);
    return resultado;
  }

  despertarHaki(jogador, hakiId, hakiSystem) {
    const resultado = hakiSystem.despertarHaki(jogador, hakiId);
    if (resultado.ok) this.registrarPoder(jogador, 'haki', hakiId);
    return resultado;
  }

  registrarPoder(jogador, tipo, id) {
    this.sincronizarPoderes(jogador);
    this.bus?.emit(EVENTOS_HABILIDADE.PODER_ADQUIRIDO, { tipo, id });
  }
}
