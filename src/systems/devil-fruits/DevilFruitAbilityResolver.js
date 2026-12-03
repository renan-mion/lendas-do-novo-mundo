import { ORIGENS_HABILIDADE } from '../abilities/AbilityValidator.js';
import { derivarEstadoPoderes } from '../abilities/powerState.js';

/**
 * Integra e sincroniza as técnicas e habilidades da Akuma no Mi consumida ao catálogo
 * e à ficha do jogador de acordo com o nível de domínio atual da fruta, sem duplicações.
 */
export class DevilFruitAbilityResolver {
  constructor(abilityManager = null) {
    this.abilityManager = abilityManager;
  }

  construirDefinicaoHabilidade(fruta, tec) {
    return {
      id: tec.id,
      nome: tec.nome,
      tipo: 'ativa',
      origem: ORIGENS_HABILIDADE.AKUMA_NO_MI,
      frutaId: fruta.id,
      dominioMinimo: tec.dominioMinimo ?? 1,
      custo_energia: tec.custo_energia ?? fruta.custo_energia ?? 20,
      alcance: tec.alcance ?? fruta.alcance ?? 3,
      padrao_area: tec.padrao_area || fruta.padrao_area || 'alvo_unico',
      dano_base: tec.dano_base ?? fruta.dano_base ?? 20,
      empurrao: tec.empurrao ?? fruta.empurrao ?? 0,
      efeito_visual: tec.efeito_visual || fruta.efeito_visual || 'particulas_area',
      paleta_cores: structuredClone(tec.paleta_cores || fruta.paleta_cores || ['#f59e0b']),
      descricao: `${fruta.nome} — ${tec.nome}`,
      requisitos: {}
    };
  }

  obterTecnicasDesbloqueadas(fruta) {
    if (!fruta) return [];
    const nivelDom = Math.max(1, Number(fruta.dominio?.nivelAtual ?? 1));
    return (fruta.tecnicas || []).filter((tec) => nivelDom >= (tec.dominioMinimo ?? 1));
  }

  /**
   * Concede habilidades desbloqueadas da Akuma no Mi (usado no consumo inicial e restauração).
   */
  concederHabilidadesDaFruta(jogador, fruta) {
    if (!Array.isArray(jogador.habilidades)) {
      jogador.habilidades = [];
    }

    const concedidas = [];
    const tecnicas = this.obterTecnicasDesbloqueadas(fruta);

    for (const tec of tecnicas) {
      const defHabilidade = this.construirDefinicaoHabilidade(fruta, tec);

      if (this.abilityManager?.registry) {
        this.abilityManager.registry.registrar(defHabilidade);
      }

      if (!jogador.habilidades.some((h) => h.id === defHabilidade.id)) {
        const { requisitos, ...paraFicha } = defHabilidade;
        jogador.habilidades.push(paraFicha);
        concedidas.push(paraFicha);
      }
    }

    jogador.poderes = derivarEstadoPoderes(jogador);
    return concedidas;
  }

  /**
   * Sincroniza completamente as técnicas da Akuma no Mi na ficha do jogador
   * com o nível de domínio atual da fruta (adiciona técnicas recém-desbloqueadas,
   * remove técnicas acima do domínio atual ou de frutas anteriores e atualiza despertar).
   */
  sincronizarTecnicasPorDominio(jogador, fruta = null) {
    if (!jogador) {
      return { nivelDominio: 0, concedidas: [], removidas: [], tecnicasAtivas: [] };
    }
    if (!Array.isArray(jogador.habilidades)) {
      jogador.habilidades = [];
    }

    const frutaAlvo = fruta || jogador.akumaNoMi || null;
    if (!frutaAlvo) {
      const removidas = jogador.habilidades.filter(
        (h) => h.origem === ORIGENS_HABILIDADE.AKUMA_NO_MI
      );
      jogador.habilidades = jogador.habilidades.filter(
        (h) => h.origem !== ORIGENS_HABILIDADE.AKUMA_NO_MI
      );
      jogador.poderes = derivarEstadoPoderes(jogador);
      return { nivelDominio: 0, concedidas: [], removidas, tecnicasAtivas: [] };
    }

    const nivelDominio = Math.max(1, Number(frutaAlvo.dominio?.nivelAtual ?? 1));

    if (frutaAlvo.despertar) {
      const domReq = frutaAlvo.despertar.dominioRequerido ?? 5;
      frutaAlvo.despertar.desbloqueado = nivelDominio >= domReq;
    }

    const tecnicasElegiveis = this.obterTecnicasDesbloqueadas(frutaAlvo);
    const idsElegiveis = new Set(tecnicasElegiveis.map((t) => t.id));

    const removidas = [];
    jogador.habilidades = jogador.habilidades.filter((h) => {
      if (h.origem !== ORIGENS_HABILIDADE.AKUMA_NO_MI) return true;
      if (idsElegiveis.has(h.id)) return true;
      removidas.push(h);
      return false;
    });

    const concedidas = [];
    for (const tec of tecnicasElegiveis) {
      const defHabilidade = this.construirDefinicaoHabilidade(frutaAlvo, tec);

      if (this.abilityManager?.registry) {
        this.abilityManager.registry.registrar(defHabilidade);
      }

      if (!jogador.habilidades.some((h) => h.id === defHabilidade.id)) {
        const { requisitos, ...paraFicha } = defHabilidade;
        jogador.habilidades.push(paraFicha);
        concedidas.push(paraFicha);
      }
    }

    jogador.poderes = derivarEstadoPoderes(jogador);
    const tecnicasAtivas = jogador.habilidades.filter(
      (h) => h.origem === ORIGENS_HABILIDADE.AKUMA_NO_MI
    );

    return {
      nivelDominio,
      concedidas,
      removidas,
      tecnicasAtivas
    };
  }
}
