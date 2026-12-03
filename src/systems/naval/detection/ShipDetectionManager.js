import { DetectionRules } from './DetectionRules.js';
import { DetectionChanceResolver } from './DetectionChanceResolver.js';
import { EVENTOS_NAVIOS } from '../../../world/ships/ShipEvents.js';

/**
 * Gerencia verificações de avistamento durante a navegação marítima.
 */
export class ShipDetectionManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.patrolManager = opcoes.patrolManager;
    this.rules = opcoes.rules || new DetectionRules();
    this.chanceResolver = opcoes.chanceResolver || new DetectionChanceResolver(this.rules);
  }

  avaliarDeteccaoNaPosicao({
    posicaoJogador,
    regiao,
    clima,
    navioJogador,
    recompensaCapitao = 0,
    faccaoJogador = 'pirata',
    rng = Math.random
  }) {
    if (faccaoJogador === 'marinheiro') {
      return { detectado: false, motivo: 'Bandeira da Marinha ativa.' };
    }
    if ((recompensaCapitao ?? 0) <= 0) {
      return { detectado: false, motivo: 'Capitão não está procurado pela Marinha (recompensa 0).' };
    }

    const cfgRegiao = this.patrolManager.registry.obterConfigRegiao(regiao);
    const candidatas = this.patrolManager.detectionService.listarPatrulhasNoAlcance(
      this.patrolManager.patrulhasAtivas,
      posicaoJogador,
      1
    );

    for (const item of candidatas) {
      const chance = this.chanceResolver.calcularChanceDeteccao({
        patrulha: item.patrulha,
        distancia: item.distancia,
        regiao,
        configRegiao: cfgRegiao,
        clima,
        navioJogador,
        recompensaCapitao
      });

      if (chance <= 0) continue;
      const rolagem = rng();
      if (rolagem < chance) {
        this.bus?.emit(EVENTOS_NAVIOS.JOGADOR_DETECTADO, {
          patrulhaId: item.patrulha.id,
          patrulhaNome: item.patrulha.nome,
          distancia: item.distancia,
          chanceCalculada: chance,
          regiao
        });

        return {
          detectado: true,
          patrulha: item.patrulha,
          distancia: item.distancia,
          chanceCalculada: chance
        };
      }
    }

    return { detectado: false };
  }
}
