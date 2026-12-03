import { FeatManager } from '../progression/FeatManager.js';
/**
 * Implementa as Special Reactions do Dungeons & Devil Fruits: Expanded Handbook (Capítulos 1 e 9):
 * - Jogador possui 2 Reações Especiais por rodada de combate;
 * - Cada Reação Especial pode ser usada um número de vezes igual ao Bônus de Proficiência
 *   por descanso curto (restaurado ao descansar/recuperar na vila ou subir de nível);
 * - Suporta as 5 reações oficiais:
 *   1. Contra-Ataque (Counter Strike): quando inimigo erra/é esquivado, contra-ataca imediatamente.
 *   2. Desviar Projétil (Deflect Projectile): reduz dano à distância em 1d10 + nível.
 *   3. Passo Relâmpago (Flash Step): teste de Destreza vs ataque; sucesso anula dano e reposiciona até 2 tiles;
 *      falha recebe dano mas ainda desloca até 2 tiles sem ataque de oportunidade.
 *   4. Aparar Golpe (Parry Blow): reduz dano corpo a corpo em 1d10 + nível.
 *   5. Golpe de Escudo (Shield Bash): com escudo equipado, causa 1d4 + mod FOR e derruba/atordoa o atacante.
 * - Suporta também Reações Especiais de Chefes (Mini Chefes e Chefes Principais de Ilha).
 */

export const TIPOS_REACAO_ESPECIAL = {
  CONTRA_ATAQUE: 'contra_ataque',
  DESVIAR_PROJETIL: 'desviar_projetil',
  PASSO_RELAMPAGO: 'passo_relampago',
  APARAR_GOLPE: 'aparar_golpe',
  GOLPE_ESCUDO: 'golpe_escudo'
};

export const POSTURAS_REACAO = {
  NENHUMA: 'nenhuma',
  AUTO: 'auto',
  ...TIPOS_REACAO_ESPECIAL
};

export const CATALOGO_REACOES_ESPECIAIS = [
  {
    id: TIPOS_REACAO_ESPECIAL.APARAR_GOLPE,
    nome: 'Aparar Golpe',
    nomeCurto: 'Aparar',
    icone: '⚔️',
    descricao: 'Ao sofrer ataque corpo a corpo, reduz o dano em 1d10 + nível.'
  },
  {
    id: TIPOS_REACAO_ESPECIAL.DESVIAR_PROJETIL,
    nome: 'Desviar Projétil',
    nomeCurto: 'Desviar',
    icone: '🏹',
    descricao: 'Ao sofrer ataque à distância, reduz o dano em 1d10 + nível.'
  },
  {
    id: TIPOS_REACAO_ESPECIAL.PASSO_RELAMPAGO,
    nome: 'Passo Relâmpago',
    nomeCurto: 'Passo',
    icone: '⚡',
    descricao: 'Teste de Destreza para anular o dano e mover até 2 tiles (10 ft.).'
  },
  {
    id: TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE,
    nome: 'Contra-Ataque',
    nomeCurto: 'Contra',
    icone: '💥',
    descricao: 'Quando um inimigo erra ou você esquiva, desfere um ataque imediato.'
  },
  {
    id: TIPOS_REACAO_ESPECIAL.GOLPE_ESCUDO,
    nome: 'Golpe de Escudo',
    nomeCurto: 'Escudo',
    icone: '🛡️',
    descricao: 'Com escudo equipado, revida com 1d4 + FOR e derruba/atordoa o atacante.'
  }
];

export class SpecialReactionsManager {
  constructor(board = null) {
    this.board = board;
    this.featManager = new FeatManager();
  }

  calcularBonusProficiencia(nivel = 1) {
    const nv = Math.max(1, Number(nivel) || 1);
    return Math.floor((nv - 1) / 4) + 2;
  }

  calcularModificador(valor = 10) {
    return Math.floor(((Number(valor) || 10) - 10) / 2);
  }

  rolarDado(lados, rng = Math.random) {
    return Math.floor(rng() * lados) + 1;
  }

  inicializarUnidadeJogador(unidade, estadoGlobal = {}) {
    unidade.reacoesRodadaMax = 2;
    unidade.reacoesRodadaRestantes = 2;
    unidade.reacoesEspeciaisUsos = structuredClone(estadoGlobal.reacoesEspeciaisUsos || {});
    unidade.posturaReacao = estadoGlobal.posturaReacao || POSTURAS_REACAO.NENHUMA;
    return unidade;
  }

  inicializarUnidadeChefe(unidade) {
    if (!unidade?.reacoesEspeciaisChefe) return unidade;
    const cfg = unidade.reacoesEspeciaisChefe;
    unidade.reacoesRodadaMax = Math.max(1, cfg.porRodada || 1);
    unidade.reacoesRodadaRestantes = unidade.reacoesRodadaMax;
    unidade.reacoesEspeciaisUsos = structuredClone(cfg.usos || {});
    return unidade;
  }

  reiniciarRodada(unidades = []) {
    for (const u of unidades) {
      if (u.hpAtual > 0 && u.reacoesRodadaMax > 0) {
        u.reacoesRodadaRestantes = u.reacoesRodadaMax;
      }
    }
  }

  obterLimitePorDescanso(unidade) {
    if (unidade?.reacoesEspeciaisChefe?.usosPorTipo) {
      return unidade.reacoesEspeciaisChefe.usosPorTipo;
    }
    return this.calcularBonusProficiencia(unidade?.nivel || 1);
  }

  obterUsosRestantes(unidade, tipoReacao) {
    if (!unidade || !tipoReacao) return 0;
    const limite = this.obterLimitePorDescanso(unidade);
    const usados = unidade.reacoesEspeciaisUsos?.[tipoReacao] || 0;
    return Math.max(0, limite - usados);
  }

  possuiEscudoEquipado(unidade) {
    const eq = unidade?.equipamentos || {};
    const slots = [eq.escudo, eq.maoSecundaria, eq.armadura, eq.acessorio, eq.arma].filter(Boolean);
    return slots.some((item) => {
      const texto = `${item.id || ''} ${item.nome || ''} ${item.tipo || ''} ${item.subtipo || ''} ${item.categoria || ''}`.toLowerCase();
      return item.ehEscudo === true || texto.includes('escudo') || texto.includes('shield');
    });
  }

  distanciaManhattan(a, b) {
    return Math.abs((a?.x ?? 0) - (b?.x ?? 0)) + Math.abs((a?.y ?? 0) - (b?.y ?? 0));
  }

  encontrarTileFugaPassoRelampago(unidade, atacante, obterUnidadeEm) {
    if (!this.board) return null;
    const candidatos = [];
    const largura = this.board.largura || 10;
    const altura = this.board.altura || 10;
    const distAtual = this.distanciaManhattan(unidade, atacante);

    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const passos = Math.abs(dx) + Math.abs(dy);
        if (passos === 0 || passos > 2) continue;
        const nx = unidade.x + dx;
        const ny = unidade.y + dy;
        if (nx < 0 || ny < 0 || nx >= largura || ny >= altura) continue;

        let caminhavel = true;
        if (typeof this.board.podeUnidadePassar === 'function') {
          caminhavel = this.board.podeUnidadePassar(unidade, nx, ny, obterUnidadeEm);
        } else {
          const ocupada = typeof obterUnidadeEm === 'function' ? obterUnidadeEm(nx, ny) : null;
          if (ocupada) continue;
          caminhavel =
            typeof this.board.celulaCaminhavel === 'function'
              ? this.board.celulaCaminhavel(nx, ny, unidade)
              : typeof this.board.ehCaminhavel === 'function'
              ? this.board.ehCaminhavel(nx, ny, unidade)
              : true;
        }
        if (!caminhavel) continue;

        const novaDist = Math.abs(nx - atacante.x) + Math.abs(ny - atacante.y);
        candidatos.push({ x: nx, y: ny, passos, novaDist, ganhoDist: novaDist - distAtual });
      }
    }

    if (candidatos.length === 0) return null;
    candidatos.sort((a, b) => b.ganhoDist - a.ganhoDist || b.passos - a.passos);
    return { x: candidatos[0].x, y: candidatos[0].y };
  }

  podeUsarReacao(unidade, tipoReacao, contexto = {}) {
    if (!unidade || unidade.hpAtual <= 0) return false;
    if (unidade.status?.atordoado) return false;
    if ((unidade.reacoesRodadaRestantes || 0) <= 0) return false;
    if (this.obterUsosRestantes(unidade, tipoReacao) <= 0) return false;

    const { ataqueErrou = false, ehCorpoACorpo = true, ehADistancia = false } = contexto;

    switch (tipoReacao) {
      case TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE:
        return Boolean(ataqueErrou);
      case TIPOS_REACAO_ESPECIAL.APARAR_GOLPE:
        return !ataqueErrou && ehCorpoACorpo;
      case TIPOS_REACAO_ESPECIAL.DESVIAR_PROJETIL:
        return !ataqueErrou && ehADistancia;
      case TIPOS_REACAO_ESPECIAL.PASSO_RELAMPAGO:
        return !ataqueErrou && (unidade.movimentoMax ?? 5) > 0 && !unidade.status?.imobilizado;
      case TIPOS_REACAO_ESPECIAL.GOLPE_ESCUDO:
        return !ataqueErrou && ehCorpoACorpo && this.possuiEscudoEquipado(unidade);
      default:
        return false;
    }
  }

  selecionarReacaoJogador(jogador, contexto) {
    const postura = jogador?.posturaReacao || POSTURAS_REACAO.NENHUMA;
    if (postura === POSTURAS_REACAO.NENHUMA) return null;

    if (postura !== POSTURAS_REACAO.AUTO) {
      return this.podeUsarReacao(jogador, postura, contexto) ? postura : null;
    }

    // Modo Auto Inteligente: escolhe a melhor reação válida para o tipo de ataque recebido
    const prioridades = contexto.ataqueErrou
      ? [TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE]
      : contexto.ehADistancia
      ? [TIPOS_REACAO_ESPECIAL.DESVIAR_PROJETIL, TIPOS_REACAO_ESPECIAL.PASSO_RELAMPAGO]
      : [
          TIPOS_REACAO_ESPECIAL.GOLPE_ESCUDO,
          TIPOS_REACAO_ESPECIAL.APARAR_GOLPE,
          TIPOS_REACAO_ESPECIAL.PASSO_RELAMPAGO
        ];

    for (const tipo of prioridades) {
      if (this.podeUsarReacao(jogador, tipo, contexto)) {
        return tipo;
      }
    }
    return null;
  }

  consumirReacao(unidade, tipoReacao) {
    unidade.reacoesRodadaRestantes = Math.max(0, (unidade.reacoesRodadaRestantes || 0) - 1);
    if (!unidade.reacoesEspeciaisUsos) unidade.reacoesEspeciaisUsos = {};
    unidade.reacoesEspeciaisUsos[tipoReacao] = (unidade.reacoesEspeciaisUsos[tipoReacao] || 0) + 1;
  }

  /**
   * Processa uma Reação Especial do jogador em resposta a um ataque inimigo.
   * Mantém execução 100% síncrona e determinística com rng.
   */
  processarReacaoJogador({
    jogador,
    atacante,
    ataque,
    danoOriginal = 0,
    obterUnidadeEm = null,
    rng = Math.random
  }) {
    const semReacao = {
      disparada: false,
      danoOriginal,
      danoFinal: danoOriginal
    };
    if (!jogador || !atacante || !ataque) return semReacao;

    const distancia = this.distanciaManhattan(jogador, atacante);
    const ataqueErrou = Boolean(ataque.esquivado);
    const ehADistancia = Boolean(ataque.ehADistancia) || distancia > 1;
    const ehCorpoACorpo = !ehADistancia;

    const tipo = this.selecionarReacaoJogador(jogador, {
      ataqueErrou,
      ehCorpoACorpo,
      ehADistancia
    });
    if (!tipo) return semReacao;

    this.consumirReacao(jogador, tipo);
    const nivel = Math.max(1, jogador.nivel || 1);

    // 1. CONTRA-ATAQUE (Counter Strike)
    if (tipo === TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE) {
      const modForca = this.calcularModificador(jogador.atributos?.forca ?? 12);
      const bonusArma = jogador.equipamentos?.arma?.bonus?.dano || 0;
      const bonusFeatContra = this.featManager.obterModificadoresCombate(jogador).bonusContraAtaque || 0;
      const danoContra = Math.max(3, this.rolarDado(6, rng) + 3 + modForca + bonusArma + bonusFeatContra);
      atacante.hpAtual = Math.max(0, atacante.hpAtual - danoContra);

      return {
        disparada: true,
        tipo,
        nome: 'Contra-Ataque',
        danoOriginal: 0,
        danoFinal: 0,
        danoContraAtaque: danoContra,
        textoFlutuante: `💥 CONTRA-ATAQUE! -${danoContra}`,
        corTexto: '#facc15',
        log: `💥 [Reação: Contra-Ataque] ${jogador.nome} aproveitou a brecha de ${atacante.nome} e revidou causando ${danoContra} de dano!${
          atacante.hpAtual === 0 ? ` ☠️ ${atacante.nome} foi derrotado!` : ''
        }`
      };
    }

    // 2. APARAR GOLPE (Parry Blow) ou DESVIAR PROJÉTIL (Deflect Projectile)
    if (
      tipo === TIPOS_REACAO_ESPECIAL.APARAR_GOLPE ||
      tipo === TIPOS_REACAO_ESPECIAL.DESVIAR_PROJETIL
    ) {
      const rolagem = this.rolarDado(10, rng);
      const reducao = rolagem + nivel;
      const danoFinal = Math.max(0, danoOriginal - reducao);
      const nome =
        tipo === TIPOS_REACAO_ESPECIAL.APARAR_GOLPE ? 'Aparar Golpe' : 'Desviar Projétil';
      const icone = tipo === TIPOS_REACAO_ESPECIAL.APARAR_GOLPE ? '⚔️' : '🏹';

      return {
        disparada: true,
        tipo,
        nome,
        rolagem,
        reducaoDano: danoOriginal - danoFinal,
        danoOriginal,
        danoFinal,
        textoFlutuante: danoFinal === 0 ? `${icone} BLOQUEADO!` : `${icone} -${danoOriginal - danoFinal} DANO`,
        corTexto: '#38bdf8',
        log: `${icone} [Reação: ${nome}] ${jogador.nome} reduziu o dano em ${reducao} (1d10=${rolagem} + Nv.${nivel}), sofrendo ${danoFinal} de dano!`
      };
    }

    // 3. PASSO RELÂMPAGO (Flash Step)
    if (tipo === TIPOS_REACAO_ESPECIAL.PASSO_RELAMPAGO) {
      const modDes = this.calcularModificador(jogador.atributos?.destreza ?? 12);
      const prof = this.calcularBonusProficiencia(nivel);
      const rolagemD20 = this.rolarDado(20, rng);
      const totalSalvaguarda = rolagemD20 + modDes + prof;
      const cdAtaque = 10 + Math.max(2, Math.floor((atacante.danoBase || 6) * 0.75));
      const sucesso = totalSalvaguarda >= cdAtaque;

      const origemPosicao = { x: jogador.x, y: jogador.y };
      const destino = this.encontrarTileFugaPassoRelampago(jogador, atacante, obterUnidadeEm);
      if (destino) {
        jogador.x = destino.x;
        jogador.y = destino.y;
      }

      const danoFinal = sucesso ? 0 : danoOriginal;
      return {
        disparada: true,
        tipo,
        nome: 'Passo Relâmpago',
        rolagem: totalSalvaguarda,
        rolagemD20,
        cd: cdAtaque,
        sucessoSalvaguarda: sucesso,
        origemPosicao,
        novaPosicao: destino,
        danoOriginal,
        danoFinal,
        textoFlutuante: sucesso ? '⚡ PASSO RELÂMPAGO!' : '⚡ RECUO (-DANO CHEIO)',
        corTexto: sucesso ? '#38bdf8' : '#f59e0b',
        log: sucesso
          ? `⚡ [Reação: Passo Relâmpago] ${jogador.nome} venceu o teste de Destreza (${totalSalvaguarda} vs CD ${cdAtaque}), anulou todo o dano e deslocou-se para (${jogador.x}, ${jogador.y})!`
          : `⚡ [Reação: Passo Relâmpago] ${jogador.nome} falhou no teste de Destreza (${totalSalvaguarda} vs CD ${cdAtaque}), sofreu ${danoFinal} de dano mas recuou para (${jogador.x}, ${jogador.y})!`
      };
    }

    // 4. GOLPE DE ESCUDO (Shield Bash)
    if (tipo === TIPOS_REACAO_ESPECIAL.GOLPE_ESCUDO) {
      const modForca = this.calcularModificador(jogador.atributos?.forca ?? 12);
      const rolagem = this.rolarDado(4, rng);
      const bonusFeatEscudo = this.featManager.obterModificadoresCombate(jogador).bonusGolpeEscudo || 0;
      const danoEscudo = Math.max(1, rolagem + modForca + bonusFeatEscudo);
      atacante.hpAtual = Math.max(0, atacante.hpAtual - danoEscudo);
      if (atacante.hpAtual > 0) {
        atacante.status = atacante.status || {};
        atacante.status.caido = true;
        atacante.status.atordoado = true;
      }

      return {
        disparada: true,
        tipo,
        nome: 'Golpe de Escudo',
        rolagem,
        danoOriginal,
        danoFinal: danoOriginal,
        danoContraAtaque: danoEscudo,
        derrubouAtacante: atacante.hpAtual > 0,
        textoFlutuante: `🛡️ ESCUDO! -${danoEscudo}`,
        corTexto: '#60a5fa',
        log: `🛡️ [Reação: Golpe de Escudo] ${jogador.nome} rebateu com o escudo causando ${danoEscudo} de dano e derrubando ${atacante.nome}!`
      };
    }

    return semReacao;
  }

  /**
   * Processa Reações Especiais de Chefes (Capítulo 9 do Expanded Handbook)
   * quando o jogador ataca um Mini Chefe ou Chefe Principal.
   */
  processarReacaoChefe({
    chefe,
    atacante,
    danoOriginal = 0,
    bloqueadoPorLogia = false,
    obterUnidadeEm = null,
    rng = Math.random
  }) {
    const semReacao = {
      disparada: false,
      danoOriginal,
      danoFinal: danoOriginal
    };

    const cfg = chefe?.reacoesEspeciaisChefe;
    if (!cfg || chefe.hpAtual <= 0 || chefe.status?.atordoado) return semReacao;
    if ((chefe.reacoesRodadaRestantes || 0) <= 0) return semReacao;

    const tiposPermitidos = Array.isArray(cfg.tipos) ? cfg.tipos : [];
    if (tiposPermitidos.length === 0) return semReacao;

    const distancia = this.distanciaManhattan(chefe, atacante);
    const ehCorpoACorpo = distancia <= 1;

    // Decide qual reação do chefe faz sentido agora
    let tipoEscolhido = null;
    if (bloqueadoPorLogia && tiposPermitidos.includes(TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE) && ehCorpoACorpo) {
      if (this.obterUsosRestantes(chefe, TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE) > 0) {
        tipoEscolhido = TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE;
      }
    } else if (danoOriginal > 0) {
      const chance = cfg.chanceAtivacao ?? 0.45;
      if (rng() > chance) return semReacao;

      const candidatos = [];
      if (ehCorpoACorpo && tiposPermitidos.includes(TIPOS_REACAO_ESPECIAL.APARAR_GOLPE)) {
        candidatos.push(TIPOS_REACAO_ESPECIAL.APARAR_GOLPE);
      }
      if (tiposPermitidos.includes(TIPOS_REACAO_ESPECIAL.PASSO_RELAMPAGO) && danoOriginal >= 10) {
        candidatos.push(TIPOS_REACAO_ESPECIAL.PASSO_RELAMPAGO);
      }
      if (ehCorpoACorpo && tiposPermitidos.includes(TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE)) {
        candidatos.push(TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE);
      }

      const validos = candidatos.filter((t) => this.obterUsosRestantes(chefe, t) > 0);
      if (validos.length > 0) {
        tipoEscolhido = validos[Math.floor(rng() * validos.length)];
      }
    }

    if (!tipoEscolhido) return semReacao;

    this.consumirReacao(chefe, tipoEscolhido);
    const nivelChefe = Math.max(1, chefe.nivel || 3);

    if (tipoEscolhido === TIPOS_REACAO_ESPECIAL.APARAR_GOLPE) {
      const rolagem = this.rolarDado(8, rng);
      const reducao = rolagem + Math.ceil(nivelChefe / 2);
      const danoFinal = Math.max(1, danoOriginal - reducao);

      return {
        disparada: true,
        tipo: tipoEscolhido,
        nome: 'Reação de Chefe: Aparar',
        chefeId: chefe.id,
        danoOriginal,
        danoFinal,
        reducaoDano: danoOriginal - danoFinal,
        textoFlutuante: `👑 APARADO! (-${danoOriginal - danoFinal})`,
        corTexto: '#f59e0b',
        log: `👑 [Reação de Chefe] ${chefe.nome} aparou parte do golpe (-${danoOriginal - danoFinal} de dano)!`
      };
    }

    if (tipoEscolhido === TIPOS_REACAO_ESPECIAL.PASSO_RELAMPAGO) {
      const origemPosicao = { x: chefe.x, y: chefe.y };
      const destino = this.encontrarTileFugaPassoRelampago(chefe, atacante, obterUnidadeEm);
      if (destino) {
        chefe.x = destino.x;
        chefe.y = destino.y;
      }
      const danoFinal = Math.floor(danoOriginal * 0.5);

      return {
        disparada: true,
        tipo: tipoEscolhido,
        nome: 'Reação de Chefe: Passo Relâmpago',
        chefeId: chefe.id,
        origemPosicao,
        novaPosicao: destino,
        danoOriginal,
        danoFinal,
        reducaoDano: danoOriginal - danoFinal,
        textoFlutuante: '👑 PASSO RELÂMPAGO!',
        corTexto: '#a855f7',
        log: `👑 [Reação de Chefe] ${chefe.nome} usou Passo Relâmpago, reduziu o impacto pela metade (${danoFinal}) e recuou para (${chefe.x}, ${chefe.y})!`
      };
    }

    if (tipoEscolhido === TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE) {
      const danoContra = Math.max(2, Math.floor((chefe.danoBase || 6) * 0.6));
      atacante.hpAtual = Math.max(0, atacante.hpAtual - danoContra);

      return {
        disparada: true,
        tipo: tipoEscolhido,
        nome: 'Reação de Chefe: Contra-Ataque',
        chefeId: chefe.id,
        danoOriginal,
        danoFinal: danoOriginal,
        danoContraAtaque: danoContra,
        textoFlutuante: `👑 CONTRA-ATAQUE! -${danoContra}`,
        corTexto: '#ef4444',
        log: `👑 [Reação de Chefe] ${chefe.nome} contra-atacou imediatamente causando ${danoContra} de dano em ${atacante.nome}!`
      };
    }

    return semReacao;
  }
}
