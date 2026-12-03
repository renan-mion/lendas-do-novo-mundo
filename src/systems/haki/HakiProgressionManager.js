import { EVENTOS_HAKI } from './HakiEvents.js';

/**
 * Gerencia a evolução gradual de domínio de cada tipo de Haki
 * e calcula seus modificadores específicos (Observação, Armamento e Rei).
 */
export class HakiProgressionManager {
  constructor(registry, bus = null) {
    this.registry = registry;
    this.bus = bus;
  }

  evoluir(jogador, hakiId, xpGanho = 50) {
    const instancia = (jogador?.haki || []).find((h) => h.id === hakiId);
    if (!instancia) {
      return { ok: false, motivo: 'Este tipo de Haki ainda não foi desbloqueado.' };
    }

    const maxNivel = this.registry.obterNivelMaximoDominio();
    const nivelAnterior = instancia.nivelDominio || 1;
    if (nivelAnterior >= maxNivel) {
      instancia.xpDominio = 0;
      return {
        ok: true,
        haki: instancia,
        niveisGanhos: 0,
        atingiuMaximo: true
      };
    }

    instancia.xpDominio = (instancia.xpDominio || 0) + Math.max(0, xpGanho);
    let niveisGanhos = 0;

    while ((instancia.nivelDominio || 1) < maxNivel) {
      const xpNec = this.registry.xpNecessarioParaNivel(instancia.nivelDominio || 1);
      if (xpNec <= 0 || instancia.xpDominio < xpNec) break;

      instancia.xpDominio -= xpNec;
      instancia.nivelDominio = (instancia.nivelDominio || 1) + 1;
      niveisGanhos += 1;

      const cfgNivel = this.registry.obterConfiguracaoNivel(hakiId, instancia.nivelDominio);
      instancia.estagioTitulo = cfgNivel.titulo || instancia.estagioTitulo;
      instancia.atributosAtivos = structuredClone(cfgNivel);

      if (hakiId === 'haki_armamento') {
        instancia.dano_base = 18 + (cfgNivel.bonusAtaque || 3);
      } else if (hakiId === 'haki_rei') {
        instancia.dano_base = 20 + (cfgNivel.bonusDanoChoque || 10);
      }
    }

    if ((instancia.nivelDominio || 1) >= maxNivel) {
      instancia.xpDominio = 0;
    }

    if (niveisGanhos > 0) {
      this.bus?.emit(EVENTOS_HAKI.HAKI_EVOLUIDO, {
        hakiId,
        nome: instancia.nome,
        nivelAnterior,
        nivelAtual: instancia.nivelDominio,
        estagioTitulo: instancia.estagioTitulo
      });
    }

    return {
      ok: true,
      haki: instancia,
      niveisGanhos,
      atingiuMaximo: (instancia.nivelDominio || 1) >= maxNivel
    };
  }

  calcularModificadoresUnidade(unidade) {
    const lista = unidade?.haki || [];
    const mods = {
      possuiObservacao: false,
      raioPercepcao: 0,
      identificaAmeacas: false,
      bonusEsquivaPassiva: 0,
      bonusPrecisao: 0,
      cargasEsquivaAtiva: 0,

      possuiArmamento: false,
      bonusDanoFisico: 0,
      bonusDefesa: 0,
      reducaoDanoRecebido: 0,
      anulaIntangibilidadeLogia: false,
      penetracaoArmadura: 0,

      possuiRei: false,
      raioPressaoRei: 0,
      fatorNocauteFracos: 0,
      chanceAtordoarVeteranos: 0,
      reducaoAtributosIntimidacao: 0,
      bonusDanoChoqueRei: 0
    };

    const obs = lista.find((h) => h.id === 'haki_observacao');
    if (obs) {
      const cfg = this.registry.obterConfiguracaoNivel('haki_observacao', obs.nivelDominio || 1);
      mods.possuiObservacao = true;
      mods.raioPercepcao = cfg.raioPercepcao ?? 3;
      mods.identificaAmeacas = Boolean(cfg.identificaAmeacas ?? true);
      mods.bonusEsquivaPassiva = cfg.bonusEsquiva ?? 0.1;
      mods.bonusPrecisao = cfg.bonusPrecisao ?? 1;
      mods.cargasEsquivaAtiva = cfg.cargasEsquivaAtiva ?? 1;
    }

    const arm = lista.find((h) => h.id === 'haki_armamento');
    if (arm) {
      const cfg = this.registry.obterConfiguracaoNivel('haki_armamento', arm.nivelDominio || 1);
      mods.possuiArmamento = true;
      mods.bonusDanoFisico = cfg.bonusAtaque ?? 3;
      mods.bonusDefesa = cfg.bonusDefesa ?? 1;
      mods.reducaoDanoRecebido = cfg.reducaoDano ?? 1;
      mods.anulaIntangibilidadeLogia = Boolean(cfg.anulaIntangibilidadeLogia ?? true);
      mods.penetracaoArmadura = cfg.penetracaoArmadura ?? 0;
    }

    const rei = lista.find((h) => h.id === 'haki_rei');
    if (rei) {
      const cfg = this.registry.obterConfiguracaoNivel('haki_rei', rei.nivelDominio || 1);
      mods.possuiRei = true;
      mods.raioPressaoRei = cfg.raioPressao ?? 3;
      mods.fatorNocauteFracos = cfg.fatorNocauteFracos ?? 0.4;
      mods.chanceAtordoarVeteranos = cfg.chanceAtordoarVeteranos ?? 0.45;
      mods.reducaoAtributosIntimidacao = cfg.reducaoAtributosIntimidacao ?? 1;
      mods.bonusDanoChoqueRei = cfg.bonusDanoChoque ?? 10;
    }

    return mods;
  }
}
