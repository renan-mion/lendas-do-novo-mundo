import subclassesData from '../../data/characters/subclasses.json';

/**
 * Gerencia Subclasses / Estilos de Combate (Capítulo 3 do Expanded Handbook),
 * desbloqueáveis a partir do Nível 3 conforme a classe do personagem.
 */
export class SubclassManager {
  constructor(bus = null, dadosCustom = null) {
    this.bus = bus;
    const fonte = dadosCustom || subclassesData;
    this.nivelMinimo = fonte.nivelMinimo || 3;
    this.catalogo = structuredClone(fonte.subclasses || []);
  }

  listarTodas() {
    return structuredClone(this.catalogo);
  }

  listarPorClasse(classeId) {
    return this.catalogo
      .filter((s) => s.classeId === classeId)
      .map((s) => structuredClone(s));
  }

  obter(subclasseId) {
    const s = this.catalogo.find((item) => item.id === subclasseId);
    return s ? structuredClone(s) : null;
  }

  validarEscolha(jogador, subclasseId) {
    if (!jogador) return { ok: false, motivo: 'Jogador inválido.' };
    if (jogador.subclasse) {
      return { ok: false, motivo: `Você já escolheu a subclasse ${jogador.subclasse.nome}.` };
    }
    if ((jogador.nivel || 1) < this.nivelMinimo) {
      return { ok: false, motivo: `Subclasses são desbloqueadas a partir do Nível ${this.nivelMinimo}.` };
    }
    const def = this.obter(subclasseId);
    if (!def) return { ok: false, motivo: `Subclasse desconhecida: "${subclasseId}".` };

    const classeAtual = jogador.classe?.id;
    if (classeAtual && def.classeId !== classeAtual) {
      return { ok: false, motivo: `${def.nome} não pertence à classe ${jogador.classe.nome}.` };
    }
    return { ok: true, motivo: null, definicao: def };
  }

  escolherSubclasse(jogador, subclasseId) {
    const check = this.validarEscolha(jogador, subclasseId);
    if (!check.ok) return check;

    const def = check.definicao;
    const bp = def.bonusPermanentes || {};

    if (bp.atributos && jogador.atributos) {
      for (const [attr, val] of Object.entries(bp.atributos)) {
        if (typeof jogador.atributos[attr] === 'number') {
          jogador.atributos[attr] += val;
        }
      }
    }
    if (bp.hpMax) {
      jogador.hpMax += bp.hpMax;
      jogador.hpAtual = Math.min(jogador.hpMax, jogador.hpAtual + bp.hpMax);
    }
    if (bp.energiaMax) {
      jogador.energiaMax += bp.energiaMax;
      jogador.energiaAtual = Math.min(jogador.energiaMax, jogador.energiaAtual + bp.energiaMax);
    }
    if (bp.defesa) jogador.defesa = (jogador.defesa || 10) + bp.defesa;
    if (bp.movimento) jogador.movimento = (jogador.movimento || 6) + bp.movimento;

    if (!Array.isArray(jogador.habilidades)) jogador.habilidades = [];
    if (
      def.habilidadeAssinatura &&
      !jogador.habilidades.some((h) => h.id === def.habilidadeAssinatura.id)
    ) {
      jogador.habilidades.push(structuredClone(def.habilidadeAssinatura));
    }

    jogador.subclasse = {
      id: def.id,
      classeId: def.classeId,
      nome: def.nome,
      descricao: def.descricao,
      modificadoresCombate: structuredClone(def.modificadoresCombate || {}),
      habilidadeAssinaturaId: def.habilidadeAssinatura?.id || null
    };

    this.bus?.emit('subclasse:escolhida', { subclasse: def, jogadorNome: jogador.nome });
    return {
      ok: true,
      subclasse: jogador.subclasse,
      habilidadeAssinatura: def.habilidadeAssinatura || null,
      mensagem: `⚔️ Subclasse escolhida: ${def.nome}! Técnica "${def.habilidadeAssinatura?.nome}" desbloqueada!`
    };
  }

  obterModificadoresCombate(unidade) {
    const mc = unidade?.subclasse?.modificadoresCombate || {};
    return {
      bonusDanoFisico: mc.bonusDanoFisico || 0,
      bonusDanoPoder: mc.bonusDanoPoder || 0,
      bonusAlcanceDistancia: mc.bonusAlcanceDistancia || 0,
      ignoraDefesa: mc.ignoraDefesa || 0,
      bonusCuraSurto: mc.bonusCuraSurto || 0
    };
  }
}
