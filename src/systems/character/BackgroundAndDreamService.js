import backgroundsData from '../../data/character/backgrounds.json';
import dreamsData from '../../data/character/dreams.json';
import subracesData from '../../data/character/races/subraces.json';

/**
 * Gerencia Antecedentes (Backgrounds), Sonhos (Character Dreams) e Sub-raças
 * inspirados nos Capítulos 1 e 2 do Dungeons & Devil Fruits: Expanded Handbook.
 */
export class BackgroundAndDreamService {
  constructor(dadosCustom = null) {
    this.backgrounds = structuredClone(dadosCustom?.backgrounds || backgroundsData.backgrounds || []);
    this.dreams = structuredClone(dadosCustom?.dreams || dreamsData.dreams || []);
    this.subracasPorRaca = structuredClone(
      dadosCustom?.subracasPorRaca || subracesData.subracasPorRaca || {}
    );
  }

  listarBackgrounds() {
    return structuredClone(this.backgrounds);
  }

  obterBackground(id) {
    const bg = this.backgrounds.find((b) => b.id === id);
    return bg ? structuredClone(bg) : null;
  }

  listarSonhos() {
    return structuredClone(this.dreams);
  }

  obterSonho(id) {
    const d = this.dreams.find((s) => s.id === id);
    return d ? structuredClone(d) : null;
  }

  listarSubracasPorRaca(racaId = 'humano') {
    const lista = this.subracasPorRaca[racaId] || [];
    return structuredClone(lista);
  }

  obterSubraca(racaId, subracaId) {
    const lista = this.subracasPorRaca[racaId] || [];
    const sub = lista.find((s) => s.id === subracaId);
    return sub ? structuredClone(sub) : null;
  }

  /**
   * Aplica Background, Sonho e Sub-raça à ficha inicial sem mutar nada quando não fornecidos.
   */
  aplicarIdentidadeNaFicha(ficha, { backgroundId = null, dreamId = null, subracaId = null } = {}) {
    if (!ficha) return ficha;

    if (!Array.isArray(ficha.pericias)) ficha.pericias = [];

    // 1. Sub-raça (opcional)
    if (subracaId) {
      const sub = this.obterSubraca(ficha.raca?.id || 'humano', subracaId);
      if (sub) {
        ficha.subraca = sub;
        for (const [attr, val] of Object.entries(sub.bonusAtributos || {})) {
          if (typeof ficha.atributos?.[attr] === 'number') {
            ficha.atributos[attr] += val;
          }
        }
        if (sub.bonusHpMax) {
          ficha.hpMax += sub.bonusHpMax;
          ficha.hpAtual += sub.bonusHpMax;
        }
        if (sub.bonusEnergiaMax) {
          ficha.energiaMax += sub.bonusEnergiaMax;
          ficha.energiaAtual += sub.bonusEnergiaMax;
        }
        if (sub.bonusDefesa) ficha.defesa += sub.bonusDefesa;
        if (sub.bonusMovimento) ficha.movimento += sub.bonusMovimento;
        if (sub.talentoInicialBonus) {
          ficha.pontosTalentoLivres = (ficha.pontosTalentoLivres || 0) + 1;
        }
      }
    }

    // 2. Antecedente / Background (opcional)
    if (backgroundId) {
      const bg = this.obterBackground(backgroundId);
      if (bg) {
        ficha.background = bg;
        ficha.pericias = [...new Set([...ficha.pericias, ...(bg.pericias || [])])];

        for (const [attr, val] of Object.entries(bg.bonusAtributos || {})) {
          if (typeof ficha.atributos?.[attr] === 'number') {
            ficha.atributos[attr] += val;
          }
        }
        if (bg.berriesBonus) {
          ficha.berries = (ficha.berries || 0) + bg.berriesBonus;
        }
        if (bg.bonusHpMax) {
          ficha.hpMax += bg.bonusHpMax;
          ficha.hpAtual += bg.bonusHpMax;
        }
        if (bg.bonusDefesa) {
          ficha.defesa += bg.bonusDefesa;
        }
        if (bg.bonusPontosSonho) {
          ficha.pontosSonhoMax = (ficha.pontosSonhoMax || Math.max(1, ficha.nivel || 1)) + bg.bonusPontosSonho;
          ficha.pontosSonho = (ficha.pontosSonho || Math.max(1, ficha.nivel || 1)) + bg.bonusPontosSonho;
        }
      }
    }

    // 3. Sonho / Character Dream (opcional)
    if (dreamId) {
      const sonho = this.obterSonho(dreamId);
      if (sonho) {
        ficha.sonho = sonho;
        if (sonho.modificadores?.bonusEnergiaMax) {
          ficha.energiaMax += sonho.modificadores.bonusEnergiaMax;
          ficha.energiaAtual += sonho.modificadores.bonusEnergiaMax;
        }
      }
    }

    return ficha;
  }

  /**
   * Consolida modificadores passivos de Background, Sonho e Sub-raça para combate,
   * XP, comida, Surto de Cura e testes de sobrevivência.
   */
  obterModificadoresIdentidade(unidade) {
    const bgMods = unidade?.background?.modificadores || {};
    const sonhoMods = unidade?.sonho?.modificadores || {};
    const sub = unidade?.subraca || {};

    return {
      bonusDanoFisico:
        (bgMods.bonusDanoFisico || 0) +
        (sonhoMods.bonusDanoFisico || 0) +
        (sub.bonusDanoFisico || 0),
      bonusDanoPoder: (bgMods.bonusDanoPoder || 0) + (sonhoMods.bonusDanoPoder || 0),
      bonusDanoChefe: sonhoMods.bonusDanoChefe || 0,
      bonusDanoMarinha: sonhoMods.bonusDanoMarinha || 0,
      bonusDanoHaki: sonhoMods.bonusDanoHaki || 0,
      bonusDanoFruta: sonhoMods.bonusDanoFruta || 0,
      bonusCuraSurto: (bgMods.bonusCuraSurto || 0) + (sonhoMods.bonusCuraSurto || 0),
      reducaoCdNaoDesisto: sonhoMods.reducaoCdNaoDesisto || 0,
      bonusPontosSonhoMax: bgMods.bonusPontosSonhoMax || 0,
      multiplicadorXp:
        (bgMods.multiplicadorXp || 1) * (sonhoMods.multiplicadorXp || 1),
      multiplicadorBerriesCombate:
        (bgMods.multiplicadorBerriesCombate || 1) *
        (sonhoMods.multiplicadorBerriesCombate || 1),
      multiplicadorCuraComida:
        (bgMods.multiplicadorCuraComida || 1) * (sonhoMods.multiplicadorCuraComida || 1),
      descontoLojas: bgMods.descontoLojas || 0,
      descontoEstaleiro: sonhoMods.descontoEstaleiro || 0,
      bonusRaioPercepcaoIlhas: sonhoMods.bonusRaioPercepcaoIlhas || 0
    };
  }
}
