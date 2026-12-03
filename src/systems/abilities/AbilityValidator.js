import { possuiAkumaNoMi, possuiHaki } from './powerState.js';

export const ORIGENS_HABILIDADE = Object.freeze({
  CONVENCIONAL: 'convencional',
  RACA: 'raca',
  CLASSE: 'classe',
  AKUMA_NO_MI: 'akuma_no_mi',
  HAKI: 'haki'
});

export const ORIGENS_DE_PODER = Object.freeze([
  ORIGENS_HABILIDADE.AKUMA_NO_MI,
  ORIGENS_HABILIDADE.HAKI
]);

const TIPOS_VALIDOS = ['ativa', 'passiva'];

/**
 * Valida definições de habilidades e requisitos de desbloqueio.
 * Não altera estado: apenas responde se algo é válido e por quê.
 */
export class AbilityValidator {
  validarDefinicao(hab) {
    const erros = [];
    const id = hab?.id || '?';
    if (!hab || typeof hab.id !== 'string' || !hab.id) erros.push('Habilidade sem id.');
    if (!hab?.nome) erros.push(`Habilidade ${id} sem nome.`);
    if (!TIPOS_VALIDOS.includes(hab?.tipo)) erros.push(`Habilidade ${id} com tipo inválido.`);
    if (!Object.values(ORIGENS_HABILIDADE).includes(hab?.origem)) {
      erros.push(`Habilidade ${id} com origem inválida.`);
    }
    if (hab?.tipo === 'ativa') {
      if (typeof hab.custo_energia !== 'number' || hab.custo_energia < 0) {
        erros.push(`Habilidade ${id} sem custo_energia válido.`);
      }
      if (typeof hab.alcance !== 'number' || hab.alcance < 0) {
        erros.push(`Habilidade ${id} sem alcance válido.`);
      }
    }
    return { valido: erros.length === 0, erros };
  }

  possuiHabilidade(jogador, habilidadeId) {
    return (jogador?.habilidades || []).some((h) => h.id === habilidadeId);
  }

  validarDesbloqueio(jogador, hab, rotaId = null) {
    if (!hab) return { ok: false, motivo: 'Habilidade não encontrada.' };
    if (this.possuiHabilidade(jogador, hab.id)) {
      return { ok: false, motivo: 'Esta habilidade já foi aprendida.' };
    }

    const req = hab.requisitos || {};
    if (jogador.nivel < (req.nivelMinimo || 1)) {
      return { ok: false, motivo: `${hab.nome} requer Nível ${req.nivelMinimo}.` };
    }
    if (req.classes?.length && !req.classes.includes(jogador.classe?.id)) {
      return { ok: false, motivo: `${hab.nome} não está disponível para a sua classe.` };
    }
    if (req.racas?.length && !req.racas.includes(jogador.raca?.id)) {
      return { ok: false, motivo: `${hab.nome} não está disponível para a sua raça.` };
    }
    if (rotaId && req.rotas?.length && !req.rotas.includes(rotaId)) {
      return { ok: false, motivo: `${hab.nome} não está disponível para a sua rota.` };
    }
    return this.validarPoderExigido(jogador, hab);
  }

  validarPoderExigido(jogador, hab) {
    if (hab.origem === ORIGENS_HABILIDADE.AKUMA_NO_MI && !possuiAkumaNoMi(jogador)) {
      return { ok: false, motivo: 'Requer uma Akuma no Mi consumida.' };
    }
    if (hab.origem === ORIGENS_HABILIDADE.HAKI && !possuiHaki(jogador, hab.requisitos?.hakiId)) {
      return { ok: false, motivo: 'Requer o Haki correspondente despertado.' };
    }
    return { ok: true, motivo: null };
  }
}
