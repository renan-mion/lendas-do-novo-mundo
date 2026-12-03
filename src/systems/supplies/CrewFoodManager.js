/**
 * Gerencia o estoque de comida do bando, consumo previsível por intervalo de travessia
 * (sem relógio global punitivo) e refeições coletivas para recuperar moral e recursos.
 */
export class CrewFoodManager {
  constructor(foodRegistry, nutritionResolver, consumptionService) {
    this.foodRegistry = foodRegistry;
    this.nutritionResolver = nutritionResolver;
    this.consumptionService = consumptionService;

    this.intervaloPassosConsumo = 6;
    this.passosAcumulados = 0;
    this.historicoConsumo = [];
  }

  listarEstoqueAlimentos(jogador) {
    const inv = jogador?.inventario || [];
    const ingredientes = [];
    const preparados = [];

    for (const item of inv) {
      if (this.foodRegistry.obterAlimentoPreparado(item.id)) {
        preparados.push(structuredClone(item));
      } else if (this.foodRegistry.obterIngrediente(item.id)) {
        ingredientes.push(structuredClone(item));
      }
    }

    return {
      ingredientes,
      preparados,
      totalPorcoes: preparados.reduce((acc, i) => acc + (i.quantidade || 0), 0),
      totalIngredientes: ingredientes.reduce((acc, i) => acc + (i.quantidade || 0), 0)
    };
  }

  alimentarTripulacao(jogador, itemId, crewSystem = null, shipService = null) {
    const membros = crewSystem?.obterEstado?.()?.membros || [];
    const tamanhoBando = 1 + membros.length;

    const res = this.consumptionService.consumir(jogador, itemId, {
      tamanhoTripulacao: tamanhoBando
    });
    if (!res.ok) return res;

    if (shipService) {
      shipService.adicionarSuprimentos(res.beneficios.suprimentosTripulacao);
    }

    if (crewSystem && membros.length > 0 && res.beneficios.moralTripulacao > 0) {
      for (const m of membros) {
        crewSystem.alterarMoralERelacionamento(m.id, res.beneficios.moralTripulacao, 1);
      }
    }

    const registro = {
      itemId,
      nome: res.beneficios.nome,
      tamanhoBando,
      suprimentosRecuperados: res.beneficios.suprimentosTripulacao,
      moralRecuperada: res.beneficios.moralTripulacao,
      consumidoEm: new Date().toISOString()
    };
    this.historicoConsumo.push(registro);

    return {
      ok: true,
      registro,
      beneficios: res.beneficios,
      mensagem: `🍖 Refeição servida para o bando (${tamanhoBando} integrante(s)): ${res.beneficios.nome}! (+${res.beneficios.suprimentosTripulacao}% Suprimentos, +${res.beneficios.moralTripulacao} Moral)`
    };
  }

  /**
   * Registra avanço de viagem marítima em intervalos previsíveis (a cada 6 tiles navegados),
   * consumindo automaticamente 1 ração preparada se disponível, ou reduzindo suprimentos suavemente.
   */
  registrarPassoTravessia(jogador, crewSystem = null, shipService = null) {
    this.passosAcumulados += 1;
    if (this.passosAcumulados < this.intervaloPassosConsumo) {
      return { consumiu: false, passosRestantes: this.intervaloPassosConsumo - this.passosAcumulados };
    }

    this.passosAcumulados = 0;
    const estoque = this.listarEstoqueAlimentos(jogador);
    if (estoque.preparados.length > 0) {
      const prato = estoque.preparados[0];
      const res = this.alimentarTripulacao(jogador, prato.id, crewSystem, shipService);
      return { consumiu: true, automatico: true, resultado: res };
    }

    // Sem prato pronto no estoque: consome apenas 2% de suprimentos gerais sem penalidade severa
    const membrosQtd = crewSystem?.obterEstado?.()?.membros?.length || 0;
    const gastoLeve = Math.min(4, 1 + Math.floor(membrosQtd / 2));
    if (shipService) {
      shipService.consumirSuprimentos(gastoLeve);
      jogador.suprimentos = shipService.obterEstado().suprimentos;
    } else {
      jogador.suprimentos = Math.max(0, (jogador.suprimentos || 0) - gastoLeve);
    }

    return {
      consumiu: true,
      automatico: true,
      gastoSuprimentosLeve: gastoLeve
    };
  }

  serializar() {
    return {
      passosAcumulados: this.passosAcumulados,
      historicoConsumo: structuredClone(this.historicoConsumo)
    };
  }

  restaurar(dados) {
    this.passosAcumulados = dados?.passosAcumulados || 0;
    this.historicoConsumo = Array.isArray(dados?.historicoConsumo)
      ? structuredClone(dados.historicoConsumo)
      : [];
  }
}
