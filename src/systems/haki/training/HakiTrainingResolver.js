export class HakiTrainingResolver {
  constructor(trainerRegistry, hakiValidator) {
    this.trainerRegistry = trainerRegistry;
    this.hakiValidator = hakiValidator;
  }

  avaliarDisponibilidadeTreinador(treinador, jogador, contexto = {}) {
    if (!treinador) {
      return { disponivel: false, motivo: 'Treinador não encontrado.' };
    }

    if (contexto.treinadorIndisponivel || (treinador.disponivelPorPadrao === false && !contexto.treinadorLiberado)) {
      return { disponivel: false, motivo: `${treinador.nome} não está disponível no momento.` };
    }

    const req = treinador.requisitosDisponibilidade || {};
    if ((jogador.nivel || 1) < (req.nivelMinimo || 1)) {
      return {
        disponivel: false,
        motivo: `${treinador.nome} exige Nível ${req.nivelMinimo} para iniciar instruções.`
      };
    }

    const missoesConcluidas = new Set([
      ...(contexto.missoesConcluidas || []),
      ...(jogador.missoesConcluidas || [])
    ]);

    for (const mId of req.missoesConcluidas || []) {
      if (!missoesConcluidas.has(mId)) {
        return {
          disponivel: false,
          motivo: `Requer conclusão da missão ${mId} para treinar com ${treinador.nome}.`
        };
      }
    }

    return { disponivel: true, motivo: null };
  }

  avaliarSessao(jogador, sessao, contexto = {}) {
    if (!jogador || !sessao) {
      return { ok: false, motivo: 'Dados de sessão inválidos.' };
    }

    const treinador = this.trainerRegistry.obterTreinador(sessao.treinadorId);
    const checkTreinador = this.avaliarDisponibilidadeTreinador(treinador, jogador, contexto);
    if (!checkTreinador.disponivel) {
      return { ok: false, motivo: checkTreinador.motivo };
    }

    if (
      sessao.localId &&
      sessao.localId !== 'qualquer' &&
      contexto.localId &&
      contexto.localId !== sessao.localId
    ) {
      return { ok: false, motivo: 'Este treinamento só pode ser realizado no local apropriado.' };
    }

    if ((jogador.nivel || 1) < (sessao.nivelMinimo || 1)) {
      return {
        ok: false,
        motivo: `${sessao.titulo} requer Nível ${sessao.nivelMinimo}.`
      };
    }

    const possuiEsteHaki = this.hakiValidator.possuiHaki(jogador, sessao.hakiId);
    if (sessao.tipoSessao === 'desbloqueio' && possuiEsteHaki) {
      return { ok: false, motivo: 'Você já despertou este tipo de Haki.' };
    }
    if (sessao.tipoSessao === 'evolucao' && !possuiEsteHaki) {
      return { ok: false, motivo: 'Você precisa despertar este Haki antes de aperfeiçoá-lo.' };
    }

    if (sessao.tipoSessao === 'evolucao' && possuiEsteHaki) {
      const hakiAtual = this.hakiValidator.obterHakiJogador(jogador, sessao.hakiId);
      const tetoTreinador = treinador.nivelDominioMaximoEnsinado || 5;
      if ((hakiAtual?.nivelDominio || 1) >= tetoTreinador) {
        return {
          ok: false,
          motivo: `${treinador.nome} já ensinou tudo o que podia sobre este Haki (até Nível ${tetoTreinador}).`
        };
      }
    }

    const missoesConcluidas = new Set([
      ...(contexto.missoesConcluidas || []),
      ...(jogador.missoesConcluidas || [])
    ]);
    for (const mId of sessao.missoesExigidas || []) {
      if (!missoesConcluidas.has(mId)) {
        return { ok: false, motivo: `Requer conclusão da missão ${mId}.` };
      }
    }

    const eventosDesbloqueados = new Set([
      ...(contexto.eventosDesbloqueados || []),
      ...(jogador.eventosDesbloqueados || [])
    ]);
    if (this.hakiValidator.possuiHaki(jogador, 'haki_rei')) {
      eventosDesbloqueados.add('haki_rei_despertado');
    }
    for (const evId of sessao.eventosExigidos || []) {
      if (!eventosDesbloqueados.has(evId)) {
        return { ok: false, motivo: `Requer evento especial: ${evId}.` };
      }
    }

    if ((jogador.berries ?? 0) < (sessao.custoBerries || 0)) {
      return {
        ok: false,
        motivo: `Berries insuficientes (requer ฿ ${sessao.custoBerries}).`
      };
    }

    if ((jogador.energiaAtual ?? 0) < (sessao.custoEnergia || 0)) {
      return {
        ok: false,
        motivo: `Energia insuficiente (requer ${sessao.custoEnergia} de Energia).`
      };
    }

    return { ok: true, motivo: null, treinador };
  }
}
