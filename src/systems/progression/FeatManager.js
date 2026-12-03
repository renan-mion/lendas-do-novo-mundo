import featsData from '../../data/progression/feats.json';

/**
 * Gerencia o sistema de Talentos (Feats) do Dungeons & Devil Fruits: Expanded Handbook (Cap. 1):
 * - Desbloqueio de pontos de talento nos níveis 4, 8, 12, 16 e 19 (ou Humano Variante no nível 1)
 * - Validação de pré-requisitos (raça, atributo mínimo, talento anterior, duplicidade)
 * - Aplicação de bônus permanentes (incluindo Tough retroativo e por nível)
 * - Cálculo de modificadores ativos em combate, reações especiais, Surto de Cura e alimentação.
 */
export class FeatManager {
  constructor(bus = null, dadosCustom = null) {
    this.bus = bus;
    const fonte = dadosCustom || featsData;
    this.niveisDesbloqueio = structuredClone(fonte.niveisDesbloqueio || [4, 8, 12, 16, 19]);
    this.catalogo = structuredClone(fonte.feats || []);
  }

  listarTodos() {
    return structuredClone(this.catalogo);
  }

  obter(featId) {
    const f = this.catalogo.find((item) => item.id === featId);
    return f ? structuredClone(f) : null;
  }

  possuiTalento(jogador, featId) {
    const lista = jogador?.talentos || [];
    return lista.some((t) => (typeof t === 'string' ? t === featId : t.id === featId));
  }

  ehNivelDeTalento(nivel) {
    return this.niveisDesbloqueio.includes(Number(nivel));
  }

  validarAquisicao(jogador, featId, opcoes = {}) {
    if (!jogador) return { ok: false, motivo: 'Personagem inválido.' };
    const def = this.obter(featId);
    if (!def) return { ok: false, motivo: `Talento desconhecido: "${featId}".` };

    if (this.possuiTalento(jogador, featId)) {
      return { ok: false, motivo: `${def.nome} já foi aprendido.` };
    }

    if (!opcoes.ignorarPontos && (jogador.pontosTalentoLivres || 0) <= 0) {
      return {
        ok: false,
        motivo: 'Sem Pontos de Talento livres (receba nos níveis 4, 8, 12, 16 e 19).'
      };
    }

    const req = def.requisitos || {};
    if (req.racaId) {
      const racaAtual = jogador.raca?.id || jogador.racaId || 'humano';
      if (racaAtual !== req.racaId) {
        return { ok: false, motivo: `${def.nome} é exclusivo da raça ${req.racaId}.` };
      }
    }

    if (req.talentoRequerido && !this.possuiTalento(jogador, req.talentoRequerido)) {
      const reqDef = this.obter(req.talentoRequerido);
      return {
        ok: false,
        motivo: `${def.nome} requer o talento "${reqDef?.nome || req.talentoRequerido}".`
      };
    }

    if (req.atributoMinimo && jogador.atributos) {
      for (const [attr, minVal] of Object.entries(req.atributoMinimo)) {
        if ((jogador.atributos[attr] || 10) < minVal) {
          return {
            ok: false,
            motivo: `${def.nome} requer ${attr.toUpperCase()} ${minVal} ou superior.`
          };
        }
      }
    }

    return { ok: true, motivo: null, definicao: def };
  }

  listarComElegibilidade(jogador) {
    return this.catalogo.map((def) => {
      const jaPossui = this.possuiTalento(jogador, def.id);
      const check = this.validarAquisicao(jogador, def.id, { ignorarPontos: true });
      return {
        ...structuredClone(def),
        jaPossui,
        elegivel: !jaPossui && check.ok,
        podeComprarAgora: !jaPossui && check.ok && (jogador?.pontosTalentoLivres || 0) > 0,
        motivo: jaPossui ? 'Já aprendido' : check.motivo
      };
    });
  }

  adquirirTalento(jogador, featId, opcoes = {}) {
    const check = this.validarAquisicao(jogador, featId, opcoes);
    if (!check.ok) return check;

    const def = check.definicao;
    if (!Array.isArray(jogador.talentos)) jogador.talentos = [];

    if (!opcoes.ignorarPontos) {
      jogador.pontosTalentoLivres = Math.max(0, (jogador.pontosTalentoLivres || 0) - 1);
    }

    const ef = def.efeitosPermanentes || {};
    if (ef.atributos && jogador.atributos) {
      for (const [attr, val] of Object.entries(ef.atributos)) {
        if (typeof jogador.atributos[attr] === 'number') {
          jogador.atributos[attr] += val;
          if (attr === 'constituicao') {
            jogador.hpMax += val * 2;
            jogador.hpAtual += val * 2;
          }
        }
      }
    }
    if (ef.hpMax) {
      jogador.hpMax += ef.hpMax;
      jogador.hpAtual = Math.min(jogador.hpMax, jogador.hpAtual + ef.hpMax);
    }
    if (ef.hpPorNivel) {
      const ganhoRetroativo = ef.hpPorNivel * Math.max(1, jogador.nivel || 1);
      jogador.hpMax += ganhoRetroativo;
      jogador.hpAtual = Math.min(jogador.hpMax, jogador.hpAtual + ganhoRetroativo);
    }
    if (ef.energiaMax) {
      jogador.energiaMax += ef.energiaMax;
      jogador.energiaAtual = Math.min(jogador.energiaMax, jogador.energiaAtual + ef.energiaMax);
    }
    if (ef.defesa) {
      jogador.defesa = (jogador.defesa || 10) + ef.defesa;
    }
    if (ef.movimento) {
      jogador.movimento = (jogador.movimento || 6) + ef.movimento;
    }
    if (ef.pontosSonhoMax) {
      jogador.pontosSonhoMax = (jogador.pontosSonhoMax || Math.max(1, jogador.nivel || 1)) + ef.pontosSonhoMax;
      jogador.pontosSonho = (jogador.pontosSonho || 0) + ef.pontosSonhoMax;
    }
    if (ef.pontosAtributoLivres) {
      jogador.pontosAtributoLivres = (jogador.pontosAtributoLivres || 0) + ef.pontosAtributoLivres;
    }

    jogador.talentos.push({
      id: def.id,
      nome: def.nome,
      categoria: def.categoria,
      descricao: def.descricao,
      modificadoresCombate: structuredClone(def.modificadoresCombate || {}),
      efeitosPermanentes: structuredClone(ef)
    });

    this.bus?.emit('talento:adquirido', { talento: def, jogadorNome: jogador.nome });
    return {
      ok: true,
      talento: def,
      mensagem: `⭐ Talento aprendido: ${def.nome}!`
    };
  }

  obterModificadoresCombate(unidade) {
    const mods = {
      bonusDanoFisico: 0,
      bonusDanoPoder: 0,
      bonusAlcanceDistancia: 0,
      danoRetornoCorpoACorpo: 0,
      bonusContraAtaque: 0,
      bonusGolpeEscudo: 0,
      bonusCuraSurto: 0,
      bonusPontosSonhoMax: 0,
      multiplicadorCuraComida: 1
    };

    for (const item of unidade?.talentos || []) {
      const def = typeof item === 'string' ? this.obter(item) : item;
      const mc = def?.modificadoresCombate || {};
      const ep = def?.efeitosPermanentes || {};
      mods.bonusDanoFisico += mc.bonusDanoFisico || 0;
      mods.bonusDanoPoder += mc.bonusDanoPoder || 0;
      mods.bonusAlcanceDistancia += mc.bonusAlcanceDistancia || 0;
      mods.danoRetornoCorpoACorpo += mc.danoRetornoCorpoACorpo || 0;
      mods.bonusContraAtaque += mc.bonusContraAtaque || 0;
      mods.bonusGolpeEscudo += mc.bonusGolpeEscudo || 0;
      mods.bonusCuraSurto += mc.bonusCuraSurto || 0;
      mods.bonusPontosSonhoMax += ep.pontosSonhoMax || 0;
      if (mc.multiplicadorCuraComida) {
        mods.multiplicadorCuraComida *= mc.multiplicadorCuraComida;
      }
    }
    return mods;
  }
}
