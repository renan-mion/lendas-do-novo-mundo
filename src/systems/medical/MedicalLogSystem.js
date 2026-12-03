import medicalData from '../../data/medical/diseases_and_medications.json';

/**
 * Gerencia o Log Médico do Dungeons & Devil Fruits: Expanded Handbook (Capítulo 8):
 * - 10 doenças oficiais (Escorbuto, Doença Azul, Febre dos Calafrios, Febre da Árvore,
 *   Doença dos Cinco Dias, Febre do Imperador, Praga Ice Oni, Praga da Múmia,
 *   Síndrome do Chumbo Âmbar e Enjoo Severo)
 * - Penalidades ativas em combate (dano, defesa, movimento, custo de energia, dano/turno)
 * - Cura por medicamentos oficiais, tratamento por Médico de Bordo e testes de CON no descanso.
 */
export class MedicalLogSystem {
  constructor(bus = null, dadosCustom = null) {
    this.bus = bus;
    const fonte = dadosCustom || medicalData;
    this.doencasCatalogo = structuredClone(fonte.doencas || []);
    this.medicamentosCatalogo = structuredClone(fonte.medicamentos || []);
  }

  listarDoencasCatalogo() {
    return structuredClone(this.doencasCatalogo);
  }

  listarMedicamentosCatalogo() {
    return structuredClone(this.medicamentosCatalogo);
  }

  obterDoenca(doencaId) {
    const d = this.doencasCatalogo.find((item) => item.id === doencaId);
    return d ? structuredClone(d) : null;
  }

  obterMedicamento(medId) {
    const m = this.medicamentosCatalogo.find((item) => item.id === medId);
    return m ? structuredClone(m) : null;
  }

  garantirListaDoencas(jogador) {
    if (!jogador) return [];
    if (!Array.isArray(jogador.doencasAtivas)) jogador.doencasAtivas = [];
    return jogador.doencasAtivas;
  }

  possuiDoenca(jogador, doencaId) {
    return this.garantirListaDoencas(jogador).some((d) => d.id === doencaId);
  }

  /**
   * Expõe o personagem a uma doença com teste de Constituição (ou infecção direta com ignorarTeste).
   */
  contrairDoenca(jogador, doencaId, opcoes = {}) {
    const def = this.obterDoenca(doencaId);
    if (!jogador || !def) return { infectado: false, motivo: 'Doença inválida.' };

    if (this.possuiDoenca(jogador, doencaId)) {
      return { infectado: false, jaInfectado: true, mensagem: `${jogador.nome} já sofre de ${def.nome}.` };
    }

    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    if (!opcoes.ignorarTeste) {
      const modCon = Math.floor(((jogador.atributos?.constituicao ?? 10) - 10) / 2);
      const bonusMedico = opcoes.temMedicoBordo ? 3 : 0;
      const dado = Math.floor(rng() * 20) + 1;
      const total = dado + modCon + bonusMedico;
      if (total >= def.cdRecuperacao) {
        return {
          infectado: false,
          resistiu: true,
          rolagem: dado,
          total,
          mensagem: `🛡️ ${jogador.nome} resistiu à infecção de ${def.nome} (${total} vs CD ${def.cdRecuperacao})!`
        };
      }
    }

    const instancia = {
      id: def.id,
      nome: def.nome,
      severidade: def.severidade,
      cdRecuperacao: def.cdRecuperacao,
      sucessosParaCura: def.sucessosParaCura,
      sucessosAtuais: 0,
      penalidades: structuredClone(def.penalidades || {}),
      danoPorTurno: def.danoPorTurno || 0,
      multiplicadorCustoEnergia: def.multiplicadorCustoEnergia || 1.0,
      medicamentosEficazes: [...(def.medicamentosEficazes || [])],
      descricao: def.descricao
    };

    this.garantirListaDoencas(jogador).push(instancia);
    this.bus?.emit('medico:doenca_contraida', { doenca: instancia, jogadorNome: jogador.nome });

    return {
      infectado: true,
      doenca: instancia,
      mensagem: `🤒 INFECÇÃO! ${jogador.nome} contraiu ${def.nome} (${def.severidade.toUpperCase()}): ${def.descricao}`
    };
  }

  /**
   * Aplica um medicamento do catálogo para curar doenças compatíveis.
   */
  aplicarMedicamento(jogador, medicamentoId) {
    const med = this.obterMedicamento(medicamentoId);
    if (!jogador || !med) {
      return { ok: false, curadas: [], mensagem: 'Medicamento desconhecido.' };
    }

    const lista = this.garantirListaDoencas(jogador);
    const curadas = [];

    if (med.curaTodasDoencas) {
      while (lista.length > 0) {
        curadas.push(lista.pop());
      }
    } else if (Array.isArray(med.curaDoencas) && med.curaDoencas.length > 0) {
      const eficazes = new Set(med.curaDoencas);
      for (let i = lista.length - 1; i >= 0; i--) {
        if (eficazes.has(lista[i].id)) {
          curadas.push(lista.splice(i, 1)[0]);
        }
      }
    }

    if (curadas.length > 0) {
      this.bus?.emit('medico:doenca_curada', {
        medicamento: med.nome,
        curadas: curadas.map((d) => d.nome)
      });
    }

    return {
      ok: true,
      curadas,
      mensagem:
        curadas.length > 0
          ? `💊 ${med.nome} curou: ${curadas.map((d) => d.nome).join(', ')}!`
          : `💊 ${med.nome} aplicado.`
    };
  }

  /**
   * Tratamento clínico realizado por um Médico de Bordo da tripulação (ou clínica em ilha).
   */
  realizarTratamentoMedico(jogador, opcoes = {}) {
    const lista = this.garantirListaDoencas(jogador);
    if (!lista.length) {
      return { ok: false, mensagem: 'Nenhuma doença ativa para tratar.' };
    }

    const temMedico = Boolean(opcoes.temMedicoBordo);
    const custoClinica = temMedico ? 0 : (opcoes.custoClinica ?? 600);

    if (custoClinica > 0) {
      if ((jogador.berries || 0) < custoClinica) {
        return { ok: false, mensagem: `Berries insuficientes para a clínica (requer ฿ ${custoClinica}).` };
      }
      jogador.berries -= custoClinica;
    }

    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const modCon = Math.floor(((jogador.atributos?.constituicao ?? 10) - 10) / 2);
    const bonusTratamento = temMedico ? 6 : 4;
    const curadas = [];
    const logs = [];

    for (let i = lista.length - 1; i >= 0; i--) {
      const d = lista[i];
      const dado = Math.floor(rng() * 20) + 1;
      const total = dado + modCon + bonusTratamento;
      if (total >= d.cdRecuperacao) {
        d.sucessosAtuais = (d.sucessosAtuais || 0) + (temMedico ? 2 : 1);
        if (d.sucessosAtuais >= d.sucessosParaCura) {
          curadas.push(lista.splice(i, 1)[0]);
          logs.push(`🩺 ${d.nome} foi totalmente curada pelo tratamento médico!`);
        } else {
          logs.push(`🩺 Progresso no tratamento de ${d.nome} (${d.sucessosAtuais}/${d.sucessosParaCura}).`);
        }
      } else {
        logs.push(`🩺 ${d.nome} resistiu ao tratamento desta sessão (${total} vs CD ${d.cdRecuperacao}).`);
      }
    }

    return {
      ok: true,
      custoPago: custoClinica,
      curadas,
      logs,
      mensagem: logs.join(' ')
    };
  }

  /**
   * Processa testes naturais de recuperação durante um descanso longo.
   */
  processarRecuperacaoDescanso(jogador, opcoes = {}) {
    const lista = this.garantirListaDoencas(jogador);
    if (!lista.length) return { curadas: [], logs: [] };

    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const modCon = Math.floor(((jogador.atributos?.constituicao ?? 10) - 10) / 2);
    const bonusMedico = opcoes.temMedicoBordo ? 4 : 0;
    const curadas = [];
    const logs = [];

    for (let i = lista.length - 1; i >= 0; i--) {
      const d = lista[i];
      if (d.id === 'amber_lead_syndrome' || d.id === 'ice_oni_plague') {
        logs.push(`⚠️ ${d.nome} não melhora apenas com repouso — requer medicamento específico!`);
        continue;
      }
      const dado = Math.floor(rng() * 20) + 1;
      const total = dado + modCon + bonusMedico;
      if (total >= d.cdRecuperacao) {
        d.sucessosAtuais = (d.sucessosAtuais || 0) + 1;
        if (d.sucessosAtuais >= d.sucessosParaCura) {
          curadas.push(lista.splice(i, 1)[0]);
          logs.push(`💚 ${jogador.nome} recuperou-se completamente de ${d.nome} durante o descanso!`);
        }
      }
    }
    return { curadas, logs };
  }

  /**
   * Agrega modificadores de combate das doenças ativas na unidade.
   */
  obterModificadoresCombate(unidade) {
    const lista = unidade?.doencasAtivas || [];
    const mods = {
      danoFisico: 0,
      defesa: 0,
      movimento: 0,
      danoPorTurno: 0,
      multiplicadorCustoEnergia: 1.0
    };
    for (const d of lista) {
      const p = d.penalidades || {};
      mods.danoFisico += p.danoFisico || 0;
      mods.defesa += p.defesa || 0;
      mods.movimento += p.movimento || 0;
      mods.danoPorTurno += d.danoPorTurno || 0;
      if (d.multiplicadorCustoEnergia && d.multiplicadorCustoEnergia > mods.multiplicadorCustoEnergia) {
        mods.multiplicadorCustoEnergia = d.multiplicadorCustoEnergia;
      }
    }
    return mods;
  }

  aplicarEfeitosInicioTurnoCombate(unidade) {
    const mods = this.obterModificadoresCombate(unidade);
    if (!unidade || unidade.hpAtual <= 0 || mods.danoPorTurno <= 0) {
      return { dano: 0, log: null };
    }
    const dano = mods.danoPorTurno;
    unidade.hpAtual = Math.max(1, unidade.hpAtual - dano);
    const nomes = (unidade.doencasAtivas || []).filter((d) => (d.danoPorTurno || 0) > 0).map((d) => d.nome);
    return {
      dano,
      log: `🤒 Doença ativa (${nomes.join(', ')}) drenou ${dano} HP de ${unidade.nome}!`
    };
  }
}
