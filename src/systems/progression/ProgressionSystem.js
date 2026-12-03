import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { FeatManager } from './FeatManager.js';
import { BackgroundAndDreamService } from '../character/BackgroundAndDreamService.js';

export const ESPECIALIZACOES = Object.freeze({
  mestre_combate: { id: 'mestre_combate', nome: 'Mestre de Combate', bonusHp: 8, bonusForca: 2 },
  estrategista_naval: { id: 'estrategista_naval', nome: 'Estrategista Naval', bonusEnergia: 15, bonusSabedoria: 2 },
  despertar_espiritual: { id: 'despertar_espiritual', nome: 'Despertar Espiritual', bonusEnergia: 20, bonusCarisma: 2 }
});

/**
 * Gerencia experiência, subida de nível, distribuição de pontos pós-nível,
 * desbloqueio de Pontos de Talento (Feats nos níveis 4, 8, 12, 16, 19),
 * progressão de Tough (+2 HP/nível), especializações e evolução de poderes.
 */
export class ProgressionSystem {
  constructor(bus = null) {
    this.bus = bus;
    this.featManager = new FeatManager(bus);
    this.identityService = new BackgroundAndDreamService();
  }

  xpNecessarioParaNivel(nivel) {
    return nivel * 100;
  }

  adicionarExperiencia(jogador, quantidade) {
    const multHumano = jogador.raca?.id === 'humano' ? 1.1 : 1;
    const idMods = this.identityService.obterModificadoresIdentidade(jogador);
    const multIdentidade = idMods.multiplicadorXp || 1;
    const ganhoFinal = Math.round(quantidade * multHumano * multIdentidade);
    jogador.xp += ganhoFinal;

    const niveisGanhos = [];
    const possuiTough = this.featManager.possuiTalento(jogador, 'tough');

    while (jogador.xp >= this.xpNecessarioParaNivel(jogador.nivel)) {
      jogador.xp -= this.xpNecessarioParaNivel(jogador.nivel);
      jogador.nivel += 1;
      const ganhoHpNivel = 4 + (possuiTough ? 2 : 0);
      jogador.hpMax += ganhoHpNivel;
      jogador.hpAtual = jogador.hpMax;
      jogador.energiaMax += 5;
      jogador.energiaAtual = jogador.energiaMax;
      jogador.pontosAtributoLivres = (jogador.pontosAtributoLivres || 0) + 2;

      if (this.featManager.ehNivelDeTalento(jogador.nivel)) {
        jogador.pontosTalentoLivres = (jogador.pontosTalentoLivres || 0) + 1;
      }

      Object.keys(jogador.atributos).forEach((attr) => {
        jogador.atributos[attr] += 1;
      });

      niveisGanhos.push(jogador.nivel);
      this.bus?.emit(EVENTOS_JOGO.JOGADOR_SUBIU_NIVEL, {
        nivel: jogador.nivel,
        pontosLivres: jogador.pontosAtributoLivres,
        pontosTalentoLivres: jogador.pontosTalentoLivres || 0
      });
    }

    return { ganhoFinal, niveisGanhos };
  }

  investirPontoAtributo(jogador, atributo) {
    if (!jogador.pontosAtributoLivres || jogador.pontosAtributoLivres <= 0) return false;
    if (!(atributo in jogador.atributos)) return false;

    jogador.atributos[atributo] += 1;
    jogador.pontosAtributoLivres -= 1;

    if (atributo === 'constituicao') {
      jogador.hpMax += 2;
      jogador.hpAtual += 2;
    } else if (atributo === 'sabedoria') {
      jogador.energiaMax += 5;
      jogador.energiaAtual += 5;
    } else if (atributo === 'destreza') {
      jogador.defesa += 1;
    }
    return true;
  }

  escolherEspecializacao(jogador, especializacaoId) {
    if (jogador.nivel < 3 || jogador.especializacao) return false;
    const spec = ESPECIALIZACOES[especializacaoId];
    if (!spec) return false;

    jogador.especializacao = spec.id;
    if (spec.bonusHp) {
      jogador.hpMax += spec.bonusHp;
      jogador.hpAtual += spec.bonusHp;
    }
    if (spec.bonusEnergia) {
      jogador.energiaMax += spec.bonusEnergia;
      jogador.energiaAtual += spec.bonusEnergia;
    }
    if (spec.bonusForca) jogador.atributos.forca += spec.bonusForca;
    if (spec.bonusSabedoria) jogador.atributos.sabedoria += spec.bonusSabedoria;
    if (spec.bonusCarisma) jogador.atributos.carisma += spec.bonusCarisma;
    return true;
  }
}
