import fleetData from '../../data/crew/fleet_vessels.json';

/**
 * Gerencia o Comando da Grande Frota (Fleet Command — D&DF Expanded Handbook Cap. 7):
 * - Desbloqueio por Prestígio Pirata (>= 2) com limite de divisões escalável até 7
 * - Recrutamento de navios aliados (Escuna, Brigantina, Navio-Hospital, Galeão de Divisão)
 * - Missões autônomas da frota (Patrulha Comercial, Comboio de Suprimentos, Escolta Territorial)
 * - Apoio Naval Ativo em Combate: Barragem da Frota Aliada (1x por batalha naval)
 */
export class FleetCommandSystem {
  constructor(bus = null, dadosCustom = null) {
    this.bus = bus;
    const fonte = dadosCustom || fleetData;
    this.prestigioMinimoFrota = fonte.prestigioMinimoFrota ?? 2;
    this.modelos = structuredClone(fonte.modelosFrota || []);
    this.missoesCatalogo = structuredClone(fonte.missoesFrota || []);
    this.resetar();
  }

  resetar() {
    this.divisoes = [];
    this.prestigioBonusFrota = 0;
    this.apoioUsadoNaBatalhaAtual = false;
    this.sequenciaId = 1;
  }

  listarModelos() {
    return structuredClone(this.modelos);
  }

  listarMissoesCatalogo() {
    return structuredClone(this.missoesCatalogo);
  }

  obterModelo(modeloId) {
    const m = this.modelos.find((item) => item.id === modeloId);
    return m ? structuredClone(m) : null;
  }

  calcularLimiteDivisoes(prestigioScore = 1, bonusCapacidade = 0) {
    if (prestigioScore < this.prestigioMinimoFrota) return 0;
    const base = Math.min(7, 1 + Math.floor((prestigioScore - 1) / 1.5) + bonusCapacidade);
    return Math.max(1, Math.min(7, base));
  }

  recrutarDivisao(jogador, modeloId, opcoes = {}) {
    const prestigioScore = opcoes.prestigioScore ?? 2;
    const bonusCapacidade = opcoes.bonusCapacidade ?? 0;
    const limite = this.calcularLimiteDivisoes(prestigioScore, bonusCapacidade);

    if (limite <= 0) {
      return {
        ok: false,
        motivo: `Comando da Frota requer Prestígio Pirata ${this.prestigioMinimoFrota}+.`
      };
    }
    if (this.divisoes.length >= limite) {
      return {
        ok: false,
        motivo: `Limite da Grande Frota atingido (${this.divisoes.length}/${limite} divisões). Aumente seu Prestígio Pirata.`
      };
    }

    const modelo = this.obterModelo(modeloId);
    if (!modelo) {
      return { ok: false, motivo: `Modelo de navio aliado desconhecido: ${modeloId}` };
    }

    const desconto = Math.max(0, Math.min(0.35, opcoes.descontoLojas || 0));
    const custoFinal = Math.round(modelo.custoRecrutamento * (1 - desconto));
    if ((jogador?.berries || 0) < custoFinal) {
      return { ok: false, motivo: `Berries insuficientes (requer ฿ ${custoFinal.toLocaleString('pt-BR')}).` };
    }

    jogador.berries -= custoFinal;
    const numero = this.divisoes.length + 1;
    const divisao = {
      id: `div_${this.sequenciaId++}`,
      numeroDivisao: numero,
      nome: opcoes.nomeNavio || `${numero}ª Divisão — ${modelo.nome}`,
      comandante: opcoes.comandante || `Comandante Aliado #${numero}`,
      modeloId: modelo.id,
      classe: modelo.classe,
      manutencaoSemanal: modelo.manutencaoSemanal,
      poderBarragem: modelo.poderBarragem,
      escudoApoio: modelo.escudoApoio,
      bonusSuprimentosMissao: modelo.bonusSuprimentosMissao,
      bonusBerriesMissao: modelo.bonusBerriesMissao,
      missaoAtiva: null,
      missoesConcluidas: 0
    };

    this.divisoes.push(divisao);
    this.bus?.emit('frota:atualizada', this.obterEstado());
    return {
      ok: true,
      divisao,
      custoPago: custoFinal,
      mensagem: `⚓ ${divisao.nome} jurou lealdade à sua Grande Frota!`
    };
  }

  executarMissaoDivisao(divisaoId, tipoMissaoId, jogador = null, shipService = null) {
    const div = this.divisoes.find((d) => d.id === divisaoId);
    if (!div) return { ok: false, motivo: 'Divisão da frota não encontrada.' };

    const missao = this.missoesCatalogo.find((m) => m.id === tipoMissaoId);
    if (!missao) return { ok: false, motivo: 'Tipo de missão de frota inválido.' };

    const berriesGanhos = Math.round(div.bonusBerriesMissao * missao.multiplicadorBerries);
    const suprimentosGanhos = Math.round(div.bonusSuprimentosMissao * missao.multiplicadorSuprimentos);
    const prestigioGanho = missao.prestigioGanho || 0;

    if (jogador && berriesGanhos > 0) {
      jogador.berries = (jogador.berries || 0) + berriesGanhos;
    }
    if (shipService && suprimentosGanhos > 0) {
      shipService.adicionarSuprimentos(suprimentosGanhos);
    }
    if (prestigioGanho > 0) {
      this.prestigioBonusFrota += prestigioGanho;
    }

    div.missoesConcluidas += 1;
    this.bus?.emit('frota:missao_concluida', {
      divisao: div.nome,
      missao: missao.nome,
      berriesGanhos,
      suprimentosGanhos,
      prestigioGanho
    });

    return {
      ok: true,
      berriesGanhos,
      suprimentosGanhos,
      prestigioGanho,
      mensagem: `🏴‍☠️ ${div.nome} concluiu "${missao.nome}": +฿ ${berriesGanhos.toLocaleString('pt-BR')}, +${suprimentosGanhos}% Suprimentos${prestigioGanho ? ` e +${prestigioGanho} Prestígio de Frota` : ''}!`
    };
  }

  calcularManutencaoTotal(descontoSalarios = 0) {
    const bruto = this.divisoes.reduce((acc, d) => acc + (d.manutencaoSemanal || 0), 0);
    return Math.max(0, Math.round(bruto * (1 - Math.min(0.4, descontoSalarios))));
  }

  iniciarBatalhaNaval() {
    this.apoioUsadoNaBatalhaAtual = false;
  }

  obterPoderTotalApoio() {
    return this.divisoes.reduce(
      (acc, d) => {
        acc.poderBarragem += d.poderBarragem || 0;
        acc.escudoApoio += d.escudoApoio || 0;
        return acc;
      },
      { poderBarragem: 0, escudoApoio: 0 }
    );
  }

  convocarApoioNaval(estadoBatalha) {
    if (!estadoBatalha || estadoBatalha.encerrado) {
      return { ok: false, motivo: 'Nenhum combate naval ativo.' };
    }
    if (!this.divisoes.length) {
      return { ok: false, motivo: 'Você ainda não possui divisões na sua Grande Frota.' };
    }
    if (this.apoioUsadoNaBatalhaAtual) {
      return { ok: false, motivo: 'O apoio da Grande Frota já foi convocado nesta batalha.' };
    }

    const inimigosVivos = estadoBatalha.obterInimigosVivos();
    if (!inimigosVivos.length) {
      return { ok: false, motivo: 'Não há navios inimigos ativos para bombardear.' };
    }

    this.apoioUsadoNaBatalhaAtual = true;
    const poder = this.obterPoderTotalApoio();
    const danoPorAlvo = Math.max(10, Math.round(poder.poderBarragem / inimigosVivos.length));

    for (const ini of inimigosVivos) {
      ini.cascoAtual = Math.max(0, ini.cascoAtual - danoPorAlvo);
    }

    const navioJog = estadoBatalha.navioJogador;
    let reparoApoio = 0;
    if (navioJog && poder.escudoApoio > 0) {
      const antes = navioJog.cascoAtual;
      navioJog.cascoAtual = Math.min(navioJog.cascoMax, navioJog.cascoAtual + poder.escudoApoio);
      reparoApoio = navioJog.cascoAtual - antes;
    }

    const mensagem = `⚓ BARRAGEM DA GRANDE FROTA (${this.divisoes.length} divisão/ões)! Cada navio inimigo sofreu ${danoPorAlvo} de dano de canhão${reparoApoio > 0 ? ` e seu casco recebeu +${reparoApoio} de suporte!` : '!'}`;
    estadoBatalha.registrarLog(mensagem);

    this.bus?.emit('frota:apoio_naval', {
      divisoes: this.divisoes.length,
      danoPorAlvo,
      reparoApoio,
      mensagem
    });

    return {
      ok: true,
      danoPorAlvo,
      reparoApoio,
      mensagem
    };
  }

  obterEstado() {
    return {
      divisoes: structuredClone(this.divisoes),
      prestigioBonusFrota: this.prestigioBonusFrota,
      apoioUsadoNaBatalhaAtual: this.apoioUsadoNaBatalhaAtual,
      poderTotal: this.obterPoderTotalApoio()
    };
  }

  serializar() {
    return {
      divisoes: structuredClone(this.divisoes),
      prestigioBonusFrota: this.prestigioBonusFrota,
      sequenciaId: this.sequenciaId
    };
  }

  restaurar(dadosSalvos) {
    this.resetar();
    if (!dadosSalvos || typeof dadosSalvos !== 'object') return;
    this.divisoes = Array.isArray(dadosSalvos.divisoes) ? structuredClone(dadosSalvos.divisoes) : [];
    this.prestigioBonusFrota = Number(dadosSalvos.prestigioBonusFrota || 0);
    this.sequenciaId = Math.max(this.divisoes.length + 1, Number(dadosSalvos.sequenciaId || 1));
  }
}
