/**
 * Gerencia Salários Semanais, Lealdade (0-100), Partilha de Saque e
 * Eventos/Resolução de Motim da Tripulação (D&DF Expanded Handbook Cap. 6).
 */
export class CrewLoyaltyAndWageSystem {
  constructor(roleSystem = null) {
    this.roleSystem = roleSystem;
  }

  calcularSalarioMembro(membro) {
    if (!membro) return 0;
    if (typeof membro.salarioSemanal === 'number' && membro.salarioSemanal >= 0) {
      return membro.salarioSemanal;
    }
    const papel = this.roleSystem?.obterPapel(membro.papelOficialId || membro.funcao);
    return papel?.salarioBaseSemanal ?? 280;
  }

  calcularFolhaPagamento(membros = [], descontoSalarios = 0) {
    const bruto = membros.reduce((acc, m) => acc + this.calcularSalarioMembro(m), 0);
    const desconto = Math.max(0, Math.min(0.5, descontoSalarios));
    const total = Math.max(0, Math.round(bruto * (1 - desconto)));
    return { bruto, desconto, total };
  }

  calcularLealdadeMedia(membros = []) {
    if (!membros.length) return 80;
    const soma = membros.reduce((acc, m) => acc + (m.lealdade ?? m.relacionamento ?? 65), 0);
    return Math.round(soma / membros.length);
  }

  classificarLealdade(lealdadeMedia) {
    if (lealdadeMedia >= 85) return { nivel: 'devota', rotulo: 'Devota', cor: '#22c55e' };
    if (lealdadeMedia >= 65) return { nivel: 'leal', rotulo: 'Leal', cor: '#38bdf8' };
    if (lealdadeMedia >= 45) return { nivel: 'estavel', rotulo: 'Estável', cor: '#facc15' };
    if (lealdadeMedia >= 25) return { nivel: 'insatisfeita', rotulo: 'Insatisfeita', cor: '#f97316' };
    return { nivel: 'critica', rotulo: 'À Beira do Motim', cor: '#ef4444' };
  }

  pagarSalarios(jogador, membros = [], opcoes = {}) {
    if (!membros.length) {
      return {
        ok: true,
        pago: true,
        custo: 0,
        mensagem: 'Nenhum tripulante assalariado no convés.'
      };
    }

    const desconto = opcoes.descontoSalarios || 0;
    const bonusLealdade = opcoes.bonusLealdadePagamento || 0;
    const folha = this.calcularFolhaPagamento(membros, desconto);

    if ((jogador?.berries || 0) >= folha.total) {
      jogador.berries -= folha.total;
      for (const m of membros) {
        m.pagamentosAtrasados = 0;
        m.lealdade = Math.min(100, (m.lealdade ?? 65) + 8 + bonusLealdade);
        m.moral = Math.min(100, (m.moral ?? 80) + 6);
      }
      return {
        ok: true,
        pago: true,
        custo: folha.total,
        lealdadeMedia: this.calcularLealdadeMedia(membros),
        mensagem: `💰 Salários pagos (฿ ${folha.total.toLocaleString('pt-BR')})! A lealdade e moral da tripulação subiram.`
      };
    }

    for (const m of membros) {
      m.pagamentosAtrasados = (m.pagamentosAtrasados || 0) + 1;
      m.lealdade = Math.max(0, (m.lealdade ?? 65) - 18);
      m.moral = Math.max(0, (m.moral ?? 80) - 15);
    }
    return {
      ok: false,
      pago: false,
      custo: folha.total,
      lealdadeMedia: this.calcularLealdadeMedia(membros),
      mensagem: `⚠️ Berries insuficientes para pagar salários (requer ฿ ${folha.total.toLocaleString('pt-BR')})! A lealdade caiu drasticamente.`
    };
  }

  distribuirSaque(jogador, membros = [], valorBerries = 500) {
    if (!membros.length) {
      return { ok: false, mensagem: 'Não há tripulantes para receber partilha.' };
    }
    const valor = Math.max(100, Math.round(valorBerries));
    if ((jogador?.berries || 0) < valor) {
      return { ok: false, mensagem: `Berries insuficientes para distribuir ฿ ${valor}.` };
    }

    jogador.berries -= valor;
    const ganho = Math.min(20, Math.max(6, Math.round(valor / (membros.length * 80))));
    for (const m of membros) {
      m.lealdade = Math.min(100, (m.lealdade ?? 65) + ganho);
      m.moral = Math.min(100, (m.moral ?? 80) + ganho);
    }
    return {
      ok: true,
      valorDistribuido: valor,
      ganhoLealdade: ganho,
      lealdadeMedia: this.calcularLealdadeMedia(membros),
      mensagem: `🍻 Partilha de saque (฿ ${valor.toLocaleString('pt-BR')})! +${ganho} Lealdade e Moral para toda a tripulação.`
    };
  }

  calcularProbabilidadeMotim(membros = [], reducaoRiscoMotim = 0) {
    if (!membros.length) return 0;
    const insatisfeitos = membros.filter((m) => (m.lealdade ?? 65) < 35 || (m.pagamentosAtrasados || 0) >= 2);
    if (!insatisfeitos.length) return 0;

    const lealdadeMedia = this.calcularLealdadeMedia(membros);
    const maxAtraso = Math.max(...membros.map((m) => m.pagamentosAtrasados || 0));
    const base = Math.max(0.1, (45 - lealdadeMedia) / 50) + maxAtraso * 0.15;
    return Math.max(0, Math.min(0.95, Number((base * (1 - reducaoRiscoMotim)).toFixed(2))));
  }

  avaliarMotim(membros = [], opcoes = {}) {
    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const prob = this.calcularProbabilidadeMotim(membros, opcoes.reducaoRiscoMotim || 0);
    if (prob <= 0) {
      return { motimOcorreu: false, probabilidade: 0, amotinadosIds: [] };
    }

    const rolagem = rng();
    if (rolagem <= prob) {
      const amotinados = membros.filter((m) => (m.lealdade ?? 65) < 40 || (m.pagamentosAtrasados || 0) >= 1);
      const alvoIds = (amotinados.length ? amotinados : [membros[0]]).map((m) => m.id);
      return {
        motimOcorreu: true,
        probabilidade: prob,
        amotinadosIds: alvoIds,
        custoPacificacao: Math.max(400, alvoIds.length * 500),
        mensagem: `🏴‍☠️ MOTIM A BORDO! ${alvoIds.length} tripulante(s) questionam sua liderança pela falta de pagamento e baixa lealdade!`
      };
    }

    return {
      motimOcorreu: false,
      probabilidade: prob,
      amotinadosIds: [],
      mensagem: 'Murmúrios de insatisfação ecoam pelo convés, mas a disciplina se manteve por enquanto.'
    };
  }

  resolverMotim(estrategia, jogador, membros, motimAtivo, opcoes = {}) {
    if (!motimAtivo) {
      return { ok: false, motivo: 'Nenhum motim ativo para resolver.' };
    }
    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const idsSet = new Set(motimAtivo.amotinadosIds || []);

    if (estrategia === 'pagar_bonus') {
      const custo = motimAtivo.custoPacificacao || 600;
      if ((jogador?.berries || 0) < custo) {
        return { ok: false, motivo: `Berries insuficientes para pacificar (requer ฿ ${custo}).` };
      }
      jogador.berries -= custo;
      for (const m of membros) {
        m.pagamentosAtrasados = 0;
        m.amotinado = false;
        m.lealdade = Math.min(100, Math.max(55, (m.lealdade ?? 30) + 30));
        m.moral = Math.min(100, Math.max(60, (m.moral ?? 40) + 25));
      }
      return {
        ok: true,
        resolvido: true,
        removidosIds: [],
        mensagem: `💰 Bônus de pacificação pago (฿ ${custo})! A tripulação abaixou as armas e renovou os votos.`
      };
    }

    if (estrategia === 'discurso_capitao') {
      const carisma = jogador?.atributos?.carisma ?? 10;
      const modCar = Math.floor((carisma - 10) / 2);
      const temHakiRei = (jogador?.haki || []).some((h) => h.id === 'haki_do_rei' || h.id === 'haoshoku');
      const dado = Math.floor(rng() * 20) + 1;
      const total = dado + modCar + (temHakiRei ? 4 : 0);
      const cd = 13;

      if (total >= cd) {
        for (const m of membros) {
          m.amotinado = false;
          m.lealdade = Math.min(100, (m.lealdade ?? 30) + 25);
          m.moral = Math.min(100, (m.moral ?? 40) + 20);
        }
        return {
          ok: true,
          resolvido: true,
          removidosIds: [],
          rolagem: dado,
          total,
          mensagem: `👑 Discurso do Capitão bem-sucedido (${dado} + ${modCar}${temHakiRei ? ' +4 Haki do Rei' : ''} = ${total} vs CD ${cd})! O motim foi dissipado pela sua presença!`
        };
      }

      const desertorId = motimAtivo.amotinadosIds?.[0];
      for (const m of membros) {
        m.amotinado = false;
      }
      return {
        ok: true,
        resolvido: true,
        falhaDiscurso: true,
        removidosIds: desertorId ? [desertorId] : [],
        rolagem: dado,
        total,
        mensagem: `⚠️ O discurso falhou (${total} vs CD ${cd})! Um tripulante amotinado desertou no bote salva-vidas.`
      };
    }

    if (estrategia === 'expulsar') {
      const removidosIds = [...idsSet];
      for (const m of membros) {
        m.amotinado = false;
        if (!idsSet.has(m.id)) {
          m.lealdade = Math.min(100, (m.lealdade ?? 50) + 10);
        }
      }
      return {
        ok: true,
        resolvido: true,
        removidosIds,
        mensagem: `⚔️ Ordem restaurada à força: ${removidosIds.length} amotinado(s) foram expulsos no próximo cais.`
      };
    }

    return { ok: false, motivo: `Estratégia de resolução desconhecida: ${estrategia}` };
  }
}
