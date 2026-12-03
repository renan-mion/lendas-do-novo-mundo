import kingHakiConfig from '../../../data/powers/haki/king_haki_chance.json';
import { EVENTOS_HAKI } from '../HakiEvents.js';

/**
 * Desacopla a apresentação visual/sonora e narrativa do despertar do Haki do Rei
 * da lógica matemática de elegibilidade e sorteio.
 */
export class KingHakiAwakeningEvent {
  constructor(config = kingHakiConfig, bus = null) {
    this.config = structuredClone(config);
    this.bus = bus;
  }

  construirPayloadApresentacao(jogador, dadosDespertar = {}) {
    const apres = this.config.apresentacaoDespertar || {};
    return {
      titulo: apres.titulo || '👑 O DESPERTAR DO HAKI DO REI!',
      subtitulo: apres.subtitulo || 'Uma tempestade espiritual irrompe de sua vontade!',
      mensagemNarrativa:
        apres.mensagemNarrativa ||
        `${jogador?.nome || 'O capitão'} liberou uma onda avassaladora de Haki do Rei!`,
      efeitoVisual: apres.efeitoVisual || 'onda_choque_haoshoku',
      efeitoSonoro: apres.efeitoSonoro || 'haoshoku_awakening_roar',
      cores: structuredClone(apres.cores || ['#000000', '#dc2626', '#facc15']),
      duracaoMs: apres.duracaoMs || 3200,
      nivelDespertar: dadosDespertar.nivel || jogador?.nivel || 5,
      chanceCalculada: dadosDespertar.chanceCalculada ?? 0,
      habilidadesDesbloqueadas: structuredClone(dadosDespertar.habilidadesDesbloqueadas || [])
    };
  }

  dispararApresentacao(jogador, dadosDespertar = {}) {
    const payload = this.construirPayloadApresentacao(jogador, dadosDespertar);
    this.bus?.emit(EVENTOS_HAKI.HAKI_REI_APRESENTACAO, payload);
    return payload;
  }
}
