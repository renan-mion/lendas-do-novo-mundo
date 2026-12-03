import recruitableData from '../../data/crew/recruitable_crew.json';
import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { CrewRolePrestigeSystem } from './CrewRolePrestigeSystem.js';
import { CrewLoyaltyAndWageSystem } from './CrewLoyaltyAndWageSystem.js';

/**
 * Gerencia tripulação: personagens recrutáveis, 12 papéis oficiais no navio,
 * Pirate Prestige Score (Tiers 1–3), atributos, habilidades, relacionamentos,
 * moral, lealdade, salários semanais, partilha de saque, eventos pessoais e motins.
 */
export class CrewManagementSystem {
  constructor(bus = null) {
    this.bus = bus;
    this.roleSystem = new CrewRolePrestigeSystem();
    this.loyaltySystem = new CrewLoyaltyAndWageSystem(this.roleSystem);
    this.catalogo = structuredClone(recruitableData.recrutaveis || []);
    this.membros = [];
    this.moralGeral = 85;
    this.papelCapitao = 'captain';
    this.motimAtivo = null;
    this.ultimoPrestigio = { score: 1, tierAtual: 1, titulo: 'Bando Novato' };
  }

  normalizarMembro(m) {
    const copia = structuredClone(m);
    copia.papelOficialId =
      this.roleSystem.normalizarPapelId(copia.papelOficialId || copia.funcao) || 'first_mate';
    if (typeof copia.lealdade !== 'number') {
      copia.lealdade = copia.relacionamento ?? copia.relacionamentoInicial ?? 65;
    }
    if (typeof copia.pagamentosAtrasados !== 'number') {
      copia.pagamentosAtrasados = 0;
    }
    if (typeof copia.salarioSemanal !== 'number') {
      copia.salarioSemanal = this.loyaltySystem.calcularSalarioMembro(copia);
    }
    copia.amotinado = Boolean(copia.amotinado);
    return copia;
  }

  obterEstado() {
    const lealdadeMedia = this.loyaltySystem.calcularLealdadeMedia(this.membros);
    return {
      membros: structuredClone(this.membros),
      moralGeral: this.moralGeral,
      lealdadeMedia,
      statusLealdade: this.loyaltySystem.classificarLealdade(lealdadeMedia),
      papelCapitao: this.papelCapitao,
      motimAtivo: this.motimAtivo ? structuredClone(this.motimAtivo) : null,
      ultimoPrestigio: structuredClone(this.ultimoPrestigio)
    };
  }

  definirEstado(estadoSalvo) {
    this.membros = Array.isArray(estadoSalvo?.membros)
      ? estadoSalvo.membros.map((m) => this.normalizarMembro(m))
      : [];
    this.moralGeral = estadoSalvo?.moralGeral ?? 85;
    this.papelCapitao =
      this.roleSystem.normalizarPapelId(estadoSalvo?.papelCapitao) || 'captain';
    this.motimAtivo = estadoSalvo?.motimAtivo ? structuredClone(estadoSalvo.motimAtivo) : null;
    if (estadoSalvo?.ultimoPrestigio) {
      this.ultimoPrestigio = structuredClone(estadoSalvo.ultimoPrestigio);
    }
  }

  listarDisponiveisNaIlha(ilhaId) {
    return this.catalogo.filter(
      (c) => c.ilhaId === ilhaId && !this.membros.some((m) => m.id === c.id)
    );
  }

  recrutar(jogador, candidatoId) {
    const candidato = this.catalogo.find((c) => c.id === candidatoId);
    if (!candidato) return { ok: false, mensagem: 'Tripulante não encontrado.' };
    if (this.membros.some((m) => m.id === candidatoId)) {
      return { ok: false, mensagem: `${candidato.nome} já faz parte da tripulação.` };
    }
    if (jogador.nivel < candidato.requisitoNivel) {
      return { ok: false, mensagem: `Requer Nível ${candidato.requisitoNivel} para recrutar.` };
    }
    if (jogador.berries < candidato.custoRecrutamento) {
      return { ok: false, mensagem: `Berries insuficientes (requer ฿ ${candidato.custoRecrutamento}).` };
    }

    jogador.berries -= candidato.custoRecrutamento;
    const novoMembro = this.normalizarMembro({
      ...structuredClone(candidato),
      relacionamento: candidato.relacionamentoInicial || 60,
      lealdade: candidato.relacionamentoInicial || 65,
      moral: candidato.moralInicial || 85,
      eventoConcluido: false
    });
    this.membros.push(novoMembro);
    this.recalcularMoralGeral();

    this.bus?.emit(EVENTOS_JOGO.TRIPULACAO_ATUALIZADA, this.obterEstado());
    return {
      ok: true,
      membro: novoMembro,
      mensagem: `🤝 ${novoMembro.nome} entrou para a tripulação (${novoMembro.funcao})!`
    };
  }

  atribuirPapel(membroId, novoPapelId) {
    const membro = this.membros.find((m) => m.id === membroId);
    if (!membro) return { ok: false, mensagem: 'Tripulante não encontrado.' };

    const norm = this.roleSystem.normalizarPapelId(novoPapelId);
    if (!norm || norm === 'captain') {
      return { ok: false, mensagem: 'Papel inválido para tripulante.' };
    }
    const papel = this.roleSystem.obterPapel(norm);
    membro.papelOficialId = norm;
    membro.salarioSemanal = papel.salarioBaseSemanal;
    this.bus?.emit(EVENTOS_JOGO.TRIPULACAO_ATUALIZADA, this.obterEstado());
    return {
      ok: true,
      membro: structuredClone(membro),
      mensagem: `${papel.icone} ${membro.nome} agora atua como ${papel.nome}!`
    };
  }

  calcularPrestigio(contexto = {}) {
    const lealdadeMedia = this.loyaltySystem.calcularLealdadeMedia(this.membros);
    const res = this.roleSystem.calcularPrestigioPirata({
      ...contexto,
      lealdadeMedia
    });
    this.ultimoPrestigio = res;
    return res;
  }

  obterModificadoresPapeis(contextoPrestigio = null) {
    const prestigio = contextoPrestigio
      ? this.calcularPrestigio(contextoPrestigio)
      : this.ultimoPrestigio;
    return this.roleSystem.agregarModificadoresPapeis(
      this.membros,
      this.papelCapitao,
      prestigio.score
    );
  }

  calcularFolhaPagamento(contextoPrestigio = null) {
    const mods = this.obterModificadoresPapeis(contextoPrestigio);
    return this.loyaltySystem.calcularFolhaPagamento(this.membros, mods.descontoSalarios);
  }

  pagarSalarios(jogador, contextoPrestigio = null, opcoes = {}) {
    const mods = this.obterModificadoresPapeis(contextoPrestigio);
    const res = this.loyaltySystem.pagarSalarios(jogador, this.membros, {
      descontoSalarios: mods.descontoSalarios,
      bonusLealdadePagamento: mods.bonusLealdadePagamento
    });
    this.recalcularMoralGeral();

    if (!res.pago && opcoes.avaliarMotim !== false) {
      const checkMotim = this.avaliarMotim({ rng: opcoes.rng, contextoPrestigio });
      res.motim = checkMotim;
    }

    this.bus?.emit(EVENTOS_JOGO.TRIPULACAO_ATUALIZADA, this.obterEstado());
    return res;
  }

  distribuirSaque(jogador, valorBerries = 500) {
    const res = this.loyaltySystem.distribuirSaque(jogador, this.membros, valorBerries);
    this.recalcularMoralGeral();
    this.bus?.emit(EVENTOS_JOGO.TRIPULACAO_ATUALIZADA, this.obterEstado());
    return res;
  }

  avaliarMotim(opcoes = {}) {
    const mods = this.obterModificadoresPapeis(opcoes.contextoPrestigio || null);
    const res = this.loyaltySystem.avaliarMotim(this.membros, {
      reducaoRiscoMotim: mods.reducaoRiscoMotim,
      rng: opcoes.rng
    });
    if (res.motimOcorreu) {
      this.motimAtivo = {
        amotinadosIds: [...res.amotinadosIds],
        custoPacificacao: res.custoPacificacao,
        probabilidade: res.probabilidade,
        mensagem: res.mensagem
      };
      const idsSet = new Set(res.amotinadosIds);
      for (const m of this.membros) {
        if (idsSet.has(m.id)) m.amotinado = true;
      }
      this.bus?.emit('tripulacao:motim_iniciado', structuredClone(this.motimAtivo));
      this.bus?.emit(EVENTOS_JOGO.TRIPULACAO_ATUALIZADA, this.obterEstado());
    }
    return res;
  }

  resolverMotim(estrategia, jogador, opcoes = {}) {
    const res = this.loyaltySystem.resolverMotim(
      estrategia,
      jogador,
      this.membros,
      this.motimAtivo,
      opcoes
    );
    if (res.ok && res.resolvido) {
      if (res.removidosIds?.length) {
        const remSet = new Set(res.removidosIds);
        this.membros = this.membros.filter((m) => !remSet.has(m.id));
      }
      this.motimAtivo = null;
      this.recalcularMoralGeral();
      this.bus?.emit('tripulacao:motim_resolvido', { estrategia, ...res });
      this.bus?.emit(EVENTOS_JOGO.TRIPULACAO_ATUALIZADA, this.obterEstado());
    }
    return res;
  }

  alterarMoralERelacionamento(membroId, deltaMoral = 0, deltaRelacionamento = 0) {
    const membro = this.membros.find((m) => m.id === membroId);
    if (!membro) return false;

    membro.moral = Math.max(0, Math.min(100, membro.moral + deltaMoral));
    membro.relacionamento = Math.max(0, Math.min(100, membro.relacionamento + deltaRelacionamento));
    membro.lealdade = Math.max(
      0,
      Math.min(100, (membro.lealdade ?? membro.relacionamento) + Math.round(deltaRelacionamento * 0.6))
    );
    this.recalcularMoralGeral();
    this.bus?.emit(EVENTOS_JOGO.TRIPULACAO_ATUALIZADA, this.obterEstado());
    return true;
  }

  realizarEventoPessoal(membroId) {
    const membro = this.membros.find((m) => m.id === membroId);
    if (!membro || !membro.eventoPessoal || membro.eventoConcluido) {
      return { ok: false, mensagem: 'Nenhum evento pessoal pendente.' };
    }
    membro.eventoConcluido = true;
    this.alterarMoralERelacionamento(membroId, 10, 20);
    return {
      ok: true,
      mensagem: `🌟 Evento concluído: ${membro.eventoPessoal.titulo}! Relacionamento, Lealdade e Moral aumentaram.`
    };
  }

  recalcularMoralGeral() {
    if (this.membros.length === 0) {
      this.moralGeral = 85;
      return this.moralGeral;
    }
    const soma = this.membros.reduce((acc, m) => acc + m.moral, 0);
    this.moralGeral = Math.round(soma / this.membros.length);
    return this.moralGeral;
  }

  obterBonusPassivosNavegacao(contextoPrestigio = null) {
    const legados = this.membros.reduce(
      (acc, m) => {
        if (m.amotinado) return acc;
        const b = m.bonusTripulacao || {};
        acc.reducaoConsumoSuprimentos += b.reducaoConsumoSuprimentos || 0;
        acc.recuperacaoHpViagem += b.recuperacaoHpViagem || 0;
        acc.danoNavalExtra += b.danoNavalExtra || 0;
        return acc;
      },
      { reducaoConsumoSuprimentos: 0, recuperacaoHpViagem: 0, danoNavalExtra: 0 }
    );

    const roleMods = this.obterModificadoresPapeis(contextoPrestigio);
    return {
      reducaoConsumoSuprimentos:
        legados.reducaoConsumoSuprimentos + (roleMods.reducaoConsumoSuprimentos || 0),
      recuperacaoHpViagem: legados.recuperacaoHpViagem + (roleMods.recuperacaoHpViagem || 0),
      danoNavalExtra: legados.danoNavalExtra + (roleMods.bonusDanoNaval || 0),
      bonusVelocidadeNavio: roleMods.bonusVelocidadeNavio || 0,
      bonusRaioDeteccao: roleMods.bonusRaioDeteccao || 0,
      bonusAcertoNaval: roleMods.bonusAcertoNaval || 0,
      bonusEvasaoNaval: roleMods.bonusEvasaoNaval || 0,
      bonusFugaNaval: roleMods.bonusFugaNaval || 0,
      reparoCascoTurno: roleMods.reparoCascoTurno || 0,
      reparoCascoViagem: roleMods.reparoCascoViagem || 0,
      bonusVinculoKlabautermann: roleMods.bonusVinculoKlabautermann || 0,
      multiplicadorBerries: roleMods.multiplicadorBerries || 1,
      multiplicadorXp: roleMods.multiplicadorXp || 1
    };
  }
}
