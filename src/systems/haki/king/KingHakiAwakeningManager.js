import kingHakiConfig from '../../../data/powers/haki/king_haki_chance.json';
import { KingHakiEligibility } from './KingHakiEligibility.js';
import { KingHakiChanceResolver } from './KingHakiChanceResolver.js';
import { KingHakiAwakeningEvent } from './KingHakiAwakeningEvent.js';
import { EVENTOS_HAKI } from '../HakiEvents.js';

/**
 * Coordena as tentativas raras, progressivas e persistentes de despertar do Haki do Rei.
 * Garante:
 * - elegibilidade a partir do nível configurado
 * - crescimento progressivo com teto máximo (< 100%)
 * - registro persistente de cada tentativa para impedir save-scumming por reload
 * - despertar único na campanha e emissão separada do evento de apresentação
 */
export class KingHakiAwakeningManager {
  constructor(opcoes = {}) {
    this.config = structuredClone(opcoes.config || kingHakiConfig);
    this.eligibility = opcoes.eligibility || new KingHakiEligibility(this.config);
    this.chanceResolver = opcoes.chanceResolver || new KingHakiChanceResolver(this.config);
    this.awakeningEvent = opcoes.awakeningEvent || new KingHakiAwakeningEvent(this.config, opcoes.bus);
    this.unlockResolver = opcoes.unlockResolver || null;
    this.abilityResolver = opcoes.abilityResolver || null;
    this.bus = opcoes.bus || null;

    this.estado = {
      despertado: false,
      nivelDoDespertar: null,
      gatilhoDoDespertar: null,
      despertadoEm: null,
      tentativas: []
    };
  }

  obterEstado() {
    return structuredClone(this.estado);
  }

  calcularChanceAtual(jogador) {
    return this.chanceResolver.calcularChance(jogador);
  }

  avaliarTentativaDespertar(jogador, contexto = {}) {
    const gatilho = contexto.gatilho || 'subida_nivel';
    const rng = typeof contexto.rng === 'function' ? contexto.rng : Math.random;

    const check = this.eligibility.avaliar(jogador, this.estado, { gatilho });
    if (!check.elegivel) {
      return {
        tentada: false,
        despertou: false,
        motivo: check.motivo,
        tentativaJaRealizada: Boolean(check.tentativaJaRealizada)
      };
    }

    const chance = this.chanceResolver.calcularChance(jogador);
    const rolagem = Number(rng().toFixed(6));
    const despertou = rolagem < chance;

    const registroTentativa = {
      chave: check.chaveTentativa,
      nivel: jogador.nivel,
      gatilho,
      chanceCalculada: chance,
      rolagem,
      sucesso: despertou,
      registradaEm: new Date().toISOString()
    };

    this.estado.tentativas.push(registroTentativa);

    this.bus?.emit(EVENTOS_HAKI.HAKI_REI_TENTATIVA, {
      tentativa: structuredClone(registroTentativa)
    });

    if (!despertou) {
      return {
        tentada: true,
        despertou: false,
        tentativa: registroTentativa,
        motivo: 'A vontade ainda permanece adormecida.'
      };
    }

    // Despertar único bem-sucedido
    this.estado.despertado = true;
    this.estado.nivelDoDespertar = jogador.nivel;
    this.estado.gatilhoDoDespertar = gatilho;
    this.estado.despertadoEm = registroTentativa.registradaEm;

    if (!Array.isArray(jogador.eventosDesbloqueados)) {
      jogador.eventosDesbloqueados = [];
    }
    if (!jogador.eventosDesbloqueados.includes('haki_rei_despertado')) {
      jogador.eventosDesbloqueados.push('haki_rei_despertado');
    }

    let hakiInstancia = null;
    if (this.unlockResolver) {
      const resUnlock = this.unlockResolver.desbloquear(jogador, 'haki_rei', {
        viaDespertarRei: true,
        origem: `despertar_rei:${gatilho}:nv_${jogador.nivel}`
      });
      hakiInstancia = resUnlock.haki || null;
    }

    const habilidadesDesbloqueadas = this.abilityResolver
      ? this.abilityResolver.desbloquearHabilidadesDisponiveis(jogador)
      : [];

    const apresentacao = this.awakeningEvent.dispararApresentacao(jogador, {
      nivel: jogador.nivel,
      chanceCalculada: chance,
      habilidadesDesbloqueadas
    });

    this.bus?.emit(EVENTOS_HAKI.HAKI_REI_DESPERTADO, {
      jogadorNome: jogador.nome,
      nivel: jogador.nivel,
      gatilho,
      chanceCalculada: chance,
      haki: hakiInstancia,
      habilidadesDesbloqueadas,
      apresentacao
    });

    return {
      tentada: true,
      despertou: true,
      tentativa: registroTentativa,
      haki: hakiInstancia,
      habilidadesDesbloqueadas,
      apresentacao
    };
  }

  serializar() {
    return structuredClone(this.estado);
  }

  restaurar(dadosSalvos, jogador = null) {
    if (dadosSalvos && typeof dadosSalvos === 'object') {
      this.estado = {
        despertado: Boolean(dadosSalvos.despertado),
        nivelDoDespertar: dadosSalvos.nivelDoDespertar ?? null,
        gatilhoDoDespertar: dadosSalvos.gatilhoDoDespertar ?? null,
        despertadoEm: dadosSalvos.despertadoEm ?? null,
        tentativas: Array.isArray(dadosSalvos.tentativas) ? structuredClone(dadosSalvos.tentativas) : []
      };
    }
    if (jogador && (jogador.haki || []).some((h) => h.id === 'haki_rei')) {
      this.estado.despertado = true;
    }
  }
}
