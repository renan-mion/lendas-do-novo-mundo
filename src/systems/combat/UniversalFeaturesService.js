/**
 * Implementa as Universal Features do Dungeons & Devil Fruits: Expanded Handbook (Capítulo 1):
 * - Pontos de Sonho (Dream Points): inicia com 1 no nível 1; ao subir de nível reseta para o nível atual.
 *   Pode ser gasto para adicionar +1d6 em ataques/testes ou converter uma falha de morte em sucesso.
 * - Não Abandonarei Meus Sonhos (I Won't Abandon My Dreams): ao cair a 0 HP, rola 1d20;
 *   em 12 ou mais, levanta com 1 HP.
 * - Surto de Cura (Healing Surge): 1x por descanso curto/longo, gasta até metade dos Dados de Vida
 *   (mínimo 1) + modificador de Constituição para recuperar HP durante o combate sem gastar a ação principal.
 */
import { FeatManager } from '../progression/FeatManager.js';
import { SubclassManager } from '../progression/SubclassManager.js';
import { BackgroundAndDreamService } from '../character/BackgroundAndDreamService.js';

export class UniversalFeaturesService {
  constructor() {
    this.featManager = new FeatManager();
    this.subclassManager = new SubclassManager();
    this.identityService = new BackgroundAndDreamService();
  }
  static DADOS_VIDA_POR_CLASSE = {
    brigao: 12,
    bruiser: 12,
    guerreiro: 10,
    warrior: 10,
    espadachim: 10,
    conquistador: 10,
    conqueror: 10,
    artista_marcial: 8,
    martial_artist: 8,
    atirador: 8,
    marksman: 8,
    renegado: 8,
    renegade: 8,
    quimico: 8,
    chemist: 8,
    inventor: 8,
    tinkerer: 8,
    sacerdote: 8,
    priest: 8,
    virtuoso: 8,
    hibrido: 8,
    hybrid: 8,
    devilforged: 8,
    oraculo: 6,
    oracle: 6
  };

  calcularBonusProficiencia(nivel = 1) {
    const nv = Math.max(1, Number(nivel) || 1);
    return Math.floor((nv - 1) / 4) + 2;
  }

  calcularModificadorAtributo(valor = 10) {
    return Math.floor(((Number(valor) || 10) - 10) / 2);
  }

  obterPontosSonhoMax(nivel = 1) {
    return Math.max(1, Number(nivel) || 1);
  }

  calcularBonusPontosSonhoMax(estado = {}) {
    const fMods = this.featManager.obterModificadoresCombate(estado);
    const idMods = this.identityService.obterModificadoresIdentidade(estado);
    return (fMods.bonusPontosSonhoMax || 0) + (idMods.bonusPontosSonhoMax || 0);
  }

  obterDadoVidaClasse(classe) {
    const id = typeof classe === 'string' ? classe : classe?.id || '';
    return UniversalFeaturesService.DADOS_VIDA_POR_CLASSE[id.toLowerCase()] || 8;
  }

  rolarDado(lados, rng = Math.random) {
    return Math.floor(rng() * lados) + 1;
  }

  inicializarUnidadeCombate(unidade, estadoGlobal = {}) {
    const nivel = Math.max(1, unidade.nivel || estadoGlobal.nivel || 1);
    const maxSonhos = this.obterPontosSonhoMax(nivel) + this.calcularBonusPontosSonhoMax(estadoGlobal);
    const sonhosAtuais =
      typeof estadoGlobal.pontosSonho === 'number'
        ? Math.max(0, Math.min(maxSonhos, estadoGlobal.pontosSonho))
        : maxSonhos;

    unidade.pontosSonhoMax = maxSonhos;
    unidade.pontosSonho = sonhosAtuais;
    unidade.pontoSonhoAtivo = false;
    unidade.surtoCuraDisponivel = estadoGlobal.surtoCuraDisponivel !== false;
    unidade.naoDesistoTentadoNoCombate = false;
    unidade.naoDesistoUltimaRolagem = null;
    unidade.classe = unidade.classe || estadoGlobal.classe || { id: 'brigao', nome: 'Brigão' };
    return unidade;
  }

  sincronizarSubidaNivel(estado) {
    if (!estado) return;
    const nivel = Math.max(1, estado.nivel || 1);
    // Regra oficial: ao subir de nível, perde pontos não gastos e recebe total igual ao novo nível
    const totalSonhos = nivel + this.calcularBonusPontosSonhoMax(estado);
    estado.pontosSonhoMax = totalSonhos;
    estado.pontosSonho = totalSonhos;
    estado.surtoCuraDisponivel = true;
    estado.reacoesEspeciaisUsos = {};
  }

  alternarPontoSonho(unidade) {
    if (!unidade || unidade.hpAtual <= 0) {
      return { sucesso: false, ativo: false, log: 'Personagem incapacitado não pode canalizar Pontos de Sonho.' };
    }
    if (unidade.pontoSonhoAtivo) {
      unidade.pontoSonhoAtivo = false;
      return {
        sucesso: true,
        ativo: false,
        restantes: unidade.pontosSonho || 0,
        log: `✨ ${unidade.nome} guardou seu Ponto de Sonho para outro momento.`
      };
    }
    if ((unidade.pontosSonho || 0) <= 0) {
      return {
        sucesso: false,
        ativo: false,
        restantes: 0,
        log: 'Sem Pontos de Sonho disponíveis! Suba de nível para recarregar.'
      };
    }
    unidade.pontoSonhoAtivo = true;
    return {
      sucesso: true,
      ativo: true,
      restantes: unidade.pontosSonho,
      log: `🌟 ${unidade.nome} canalizou um Ponto de Sonho (+1d6 no próximo ataque ou poder)!`
    };
  }

  consumirPontoSonhoEmRolagem(unidade, rng = Math.random) {
    if (!unidade?.pontoSonhoAtivo || (unidade.pontosSonho || 0) <= 0) {
      if (unidade) unidade.pontoSonhoAtivo = false;
      return { aplicado: false, bonus: 0, rolagem: 0, restantes: unidade?.pontosSonho || 0, log: null };
    }

    const rolagem = this.rolarDado(6, rng);
    unidade.pontosSonho = Math.max(0, (unidade.pontosSonho || 0) - 1);
    unidade.pontoSonhoAtivo = false;

    return {
      aplicado: true,
      bonus: rolagem,
      rolagem,
      restantes: unidade.pontosSonho,
      log: `🌟 Ponto de Sonho ativado! ${unidade.nome} rolou +${rolagem} (1d6) extra no golpe (restam ${unidade.pontosSonho}).`
    };
  }

  executarSurtoCura(unidade, rng = Math.random) {
    if (!unidade || unidade.hpAtual <= 0) {
      return { sucesso: false, log: 'Não é possível usar Surto de Cura estando derrotado.' };
    }
    if (unidade.surtoCuraDisponivel === false) {
      return {
        sucesso: false,
        log: 'Surto de Cura já foi usado! Descanse em uma vila ou recupere-se para usar novamente.'
      };
    }
    if (unidade.hpAtual >= unidade.hpMax) {
      return { sucesso: false, log: `${unidade.nome} já está com HP máximo.` };
    }

    const nivel = Math.max(1, unidade.nivel || 1);
    const dadosGastos = Math.max(1, Math.floor(nivel / 2));
    const dadoVida = this.obterDadoVidaClasse(unidade.classe);
    const modCon = this.calcularModificadorAtributo(unidade.atributos?.constituicao ?? 12);

    const rolagens = [];
    let curaRolada = 0;
    for (let i = 0; i < dadosGastos; i++) {
      const r = this.rolarDado(dadoVida, rng);
      rolagens.push(r);
      curaRolada += Math.max(1, r + modCon);
    }

    const bonusFeat = this.featManager.obterModificadoresCombate(unidade).bonusCuraSurto || 0;
    const bonusSub = this.subclassManager.obterModificadoresCombate(unidade).bonusCuraSurto || 0;
    const bonusId = this.identityService.obterModificadoresIdentidade(unidade).bonusCuraSurto || 0;
    const curaTotal = curaRolada + bonusFeat + bonusSub + bonusId;

    const hpAntes = unidade.hpAtual;
    unidade.hpAtual = Math.min(unidade.hpMax, unidade.hpAtual + curaTotal);
    unidade.surtoCuraDisponivel = false;
    const curaReal = unidade.hpAtual - hpAntes;

    return {
      sucesso: true,
      curaReal,
      curaRolada,
      dadosGastos,
      dadoVida,
      modCon,
      rolagens,
      log: `💚 Surto de Cura! ${unidade.nome} gastou ${dadosGastos}d${dadoVida}${modCon >= 0 ? `+${modCon}` : modCon} e recuperou +${curaReal} HP (${unidade.hpAtual}/${unidade.hpMax}).`
    };
  }

  tentarNaoAbandonarSonhos(unidade, rng = Math.random) {
    if (!unidade) {
      return { sucesso: false, rolagem: 0, cd: 12, podeConverterComSonho: false, log: 'Unidade inválida.' };
    }
    if (unidade.naoDesistoTentadoNoCombate) {
      return {
        sucesso: false,
        jaTentado: true,
        rolagem: unidade.naoDesistoUltimaRolagem || 0,
        cd: 12,
        podeConverterComSonho: (unidade.pontosSonho || 0) > 0,
        log: 'Você já testou "Não Abandonarei Meus Sonhos" neste combate.'
      };
    }

    const redCd = this.identityService.obterModificadoresIdentidade(unidade).reducaoCdNaoDesisto || 0;
    const cd = Math.max(8, 12 - redCd);
    const rolagem = this.rolarDado(20, rng);
    unidade.naoDesistoTentadoNoCombate = true;
    unidade.naoDesistoUltimaRolagem = rolagem;

    if (rolagem >= cd) {
      unidade.hpAtual = 1;
      return {
        sucesso: true,
        rolagem,
        cd,
        hpRecuperado: 1,
        podeConverterComSonho: false,
        log: `🔥 NÃO ABANDONAREI MEUS SONHOS! ${unidade.nome} rolou ${rolagem} (CD ${cd}) e levantou-se com 1 HP!`
      };
    }

    const podeConverter = (unidade.pontosSonho || 0) > 0;
    return {
      sucesso: false,
      rolagem,
      cd,
      hpRecuperado: 0,
      podeConverterComSonho: podeConverter,
      log: `💔 ${unidade.nome} rolou ${rolagem} (precisava de ${cd}+) em "Não Abandonarei Meus Sonhos".${
        podeConverter ? ' Você ainda pode gastar 1 Ponto de Sonho para converter a falha!' : ''
      }`
    };
  }

  usarPontoSonhoEmTesteMorte(unidade) {
    if (!unidade || (unidade.pontosSonho || 0) <= 0) {
      return {
        sucesso: false,
        hpRecuperado: 0,
        restantes: unidade?.pontosSonho || 0,
        log: 'Sem Pontos de Sonho para converter a falha.'
      };
    }

    unidade.pontosSonho = Math.max(0, unidade.pontosSonho - 1);
    unidade.naoDesistoTentadoNoCombate = true;
    unidade.hpAtual = 1;

    return {
      sucesso: true,
      hpRecuperado: 1,
      restantes: unidade.pontosSonho,
      log: `🌟 VONTADE INQUEBRÁVEL! ${unidade.nome} gastou 1 Ponto de Sonho, converteu a falha e ergueu-se com 1 HP (restam ${unidade.pontosSonho})!`
    };
  }

  podeAtivarSulong(unidade) {
    if (!unidade || unidade.hpAtual <= 0) return false;
    const racaId = unidade.racaId || unidade.raca?.id || 'humano';
    if (racaId !== 'mink') return false;
    if ((unidade.nivel || 1) < 3) return false;
    if (unidade.sulongAtivo || unidade.sulongUsadoNoCombate) return false;
    return true;
  }

  ativarSulong(unidade) {
    if (!this.podeAtivarSulong(unidade)) {
      return {
        sucesso: false,
        log: 'Forma Sulong requer raça Mink Nível 3+ e pode ser ativada 1x por combate.'
      };
    }
    unidade.sulongAtivo = true;
    unidade.sulongUsadoNoCombate = true;
    unidade.movimentoMax = (unidade.movimentoMax || 6) + 2;
    unidade.movimentoRestante = (unidade.movimentoRestante || 0) + 2;
    const bonusEletrico = Math.max(3, unidade.nivel || 3);
    return {
      sucesso: true,
      bonusEletrico,
      log: `🌙 FORMA SULONG ATIVADA! ${unidade.nome} canalizou a luz da lua cheia (+2 Movimento e +${bonusEletrico} dano elétrico nos golpes)!`
    };
  }
}
