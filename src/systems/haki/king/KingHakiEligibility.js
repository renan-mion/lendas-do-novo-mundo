import kingHakiConfig from '../../../data/powers/haki/king_haki_chance.json';

/**
 * Avalia elegibilidade do personagem para tentativa de despertar do Haki do Rei,
 * aplicando nível mínimo, condições adicionais e regras anti-repetição (anti save-scumming).
 */
export class KingHakiEligibility {
  constructor(config = kingHakiConfig) {
    this.config = structuredClone(config);
  }

  jaDespertou(jogador, estadoDespertar = {}) {
    if (estadoDespertar?.despertado) return true;
    return (jogador?.haki || []).some((h) => h.id === 'haki_rei');
  }

  gerarChaveTentativa(nivel, gatilho = 'subida_nivel') {
    return `nv_${nivel}:${gatilho}`;
  }

  avaliar(jogador, estadoDespertar = {}, contexto = {}) {
    if (!jogador) {
      return { elegivel: false, motivo: 'Jogador inválido.' };
    }

    if (this.jaDespertou(jogador, estadoDespertar)) {
      return { elegivel: false, motivo: 'Haki do Rei já foi despertado.' };
    }

    const nivel = jogador.nivel || 1;
    const nivelMin = this.config.nivelInicialElegibilidade || 5;
    if (nivel < nivelMin) {
      return {
        elegivel: false,
        motivo: `Haki do Rei requer no mínimo Nível ${nivelMin} para manifestar.`
      };
    }

    const cond = this.config.condicoesAdicionais || {};
    const gatilho = contexto.gatilho || 'subida_nivel';
    if (Array.isArray(cond.gatilhosPermitidos) && !cond.gatilhosPermitidos.includes(gatilho)) {
      return {
        elegivel: false,
        motivo: `Gatilho '${gatilho}' não permite despertar do Haki do Rei.`
      };
    }

    const minCarisma = cond.atributoMinimoCarismaOuVontade || 10;
    const carismaAtual = jogador.atributos?.carisma ?? 10;
    if (carismaAtual < minCarisma) {
      return {
        elegivel: false,
        motivo: `Vontade/Carisma insuficiente (requer ${minCarisma}, atual ${carismaAtual}).`
      };
    }

    const regrasAntiRep = this.config.regrasAntiRepeticao || {};
    if (regrasAntiRep.umaTentativaPorNivelEGatilho) {
      const chave = this.gerarChaveTentativa(nivel, gatilho);
      const tentativas = estadoDespertar?.tentativas || [];
      if (tentativas.some((t) => t.chave === chave)) {
        return {
          elegivel: false,
          motivo: `Tentativa de despertar já registrada para ${chave}.`,
          tentativaJaRealizada: true,
          chaveTentativa: chave
        };
      }
    }

    return {
      elegivel: true,
      motivo: null,
      chaveTentativa: this.gerarChaveTentativa(nivel, gatilho)
    };
  }
}
