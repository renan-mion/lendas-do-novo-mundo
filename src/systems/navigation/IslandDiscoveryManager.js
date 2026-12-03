import { EVENTOS_JOGO } from '../../core/EventBus.js';

export const ESTADOS_DESCOBERTA_ILHA = Object.freeze({
  DESCONHECIDA: 'desconhecida',
  DETECTADA: 'detectada',
  DESCOBERTA: 'descoberta',
  VISITADA: 'visitada'
});

const PRIORIDADE_ESTADO = Object.freeze({
  [ESTADOS_DESCOBERTA_ILHA.DESCONHECIDA]: 0,
  [ESTADOS_DESCOBERTA_ILHA.DETECTADA]: 1,
  [ESTADOS_DESCOBERTA_ILHA.DESCOBERTA]: 2,
  [ESTADOS_DESCOBERTA_ILHA.VISITADA]: 3
});

/**
 * Gerencia a descoberta gradual das ilhas no oceano aberto:
 * - desconhecida: completamente oculta no oceano e no diário
 * - detectada: avistada no horizonte como silhueta sem nome
 * - descoberta: localização e nome registrados permanentemente
 * - visitada: desembarque registrado no diário de bordo com anotações
 */
export class IslandDiscoveryManager {
  constructor(bus = null) {
    this.bus = bus;
    this.estadosPorIlha = new Map();
    this.diarioRotas = [];
    this.raioDeteccaoBase = 6;
    this.raioDescobertaBase = 2;
  }

  inicializarNovaCampanha(ilhaInicial) {
    this.estadosPorIlha.clear();
    this.diarioRotas = [];
    if (ilhaInicial?.id) {
      this.marcarEstado(ilhaInicial, ESTADOS_DESCOBERTA_ILHA.VISITADA, {
        silencioso: true,
        anotacao: 'Ilha de partida da campanha'
      });
    }
  }

  obterRegistro(ilhaId) {
    return this.estadosPorIlha.get(ilhaId) || null;
  }

  obterEstado(ilhaId) {
    return this.estadosPorIlha.get(ilhaId)?.estado || ESTADOS_DESCOBERTA_ILHA.DESCONHECIDA;
  }

  foiDetectada(ilhaId) {
    return PRIORIDADE_ESTADO[this.obterEstado(ilhaId)] >= PRIORIDADE_ESTADO.detectada;
  }

  foiDescoberta(ilhaId) {
    return PRIORIDADE_ESTADO[this.obterEstado(ilhaId)] >= PRIORIDADE_ESTADO.descoberta;
  }

  foiVisitada(ilhaId) {
    return this.obterEstado(ilhaId) === ESTADOS_DESCOBERTA_ILHA.VISITADA;
  }

  marcarEstado(ilha, novoEstado, opcoes = {}) {
    if (!ilha?.id || !(novoEstado in PRIORIDADE_ESTADO)) return null;

    const atual = this.estadosPorIlha.get(ilha.id);
    const prioAtual = atual ? PRIORIDADE_ESTADO[atual.estado] : 0;
    const prioNovo = PRIORIDADE_ESTADO[novoEstado];

    if (atual && prioNovo <= prioAtual) {
      if (opcoes.anotacao && !atual.anotacoes.includes(opcoes.anotacao)) {
        atual.anotacoes.push(opcoes.anotacao);
      }
      return { alterado: false, registro: atual };
    }

    const agora = new Date().toISOString();
    const registro = {
      id: ilha.id,
      nome: ilha.nome || ilha.id,
      mar: ilha.mar || 'desconhecido',
      bioma: ilha.bioma || 'tropical',
      x: ilha.x,
      y: ilha.y,
      nivelRecomendado: ilha.nivel_recomendado || ilha.nivelRecomendado || 1,
      estado: novoEstado,
      detectadaEm: atual?.detectadaEm || (prioNovo >= 1 ? agora : null),
      descobertaEm: atual?.descobertaEm || (prioNovo >= 2 ? agora : null),
      visitadaEm: atual?.visitadaEm || (prioNovo >= 3 ? agora : null),
      anotacoes: atual?.anotacoes ? [...atual.anotacoes] : []
    };

    if (opcoes.anotacao && !registro.anotacoes.includes(opcoes.anotacao)) {
      registro.anotacoes.push(opcoes.anotacao);
    }

    this.estadosPorIlha.set(ilha.id, registro);

    if (!opcoes.silencioso) {
      this.bus?.emit('navegacao:ilha_estado_alterado', {
        ilhaId: ilha.id,
        estadoAnterior: atual?.estado || ESTADOS_DESCOBERTA_ILHA.DESCONHECIDA,
        estadoNovo: novoEstado,
        registro: structuredClone(registro)
      });

      if (novoEstado === ESTADOS_DESCOBERTA_ILHA.DETECTADA) {
        this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
          mensagem: '🔭 Terra à vista no horizonte! Aproxime-se para identificar a ilha.'
        });
      } else if (novoEstado === ESTADOS_DESCOBERTA_ILHA.DESCOBERTA) {
        this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
          mensagem: `🗺️ Nova ilha descoberta e registrada no Diário de Bordo: ${registro.nome} (${registro.x}, ${registro.y})!`
        });
      } else if (novoEstado === ESTADOS_DESCOBERTA_ILHA.VISITADA) {
        this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
          mensagem: `⚓ Desembarque registrado no Diário: ${registro.nome}.`
        });
      }
    }

    return { alterado: true, registro };
  }

  /**
   * Avalia o raio de percepção ao redor do navio, atualizando ilhas próximas para
   * 'detectada' (no horizonte) e 'descoberta' (ao aproximar-se).
   */
  atualizarPercepcao(mapaOceano, navioX, navioY, opcoes = {}) {
    if (!mapaOceano?.ilhasPorCoord) return { detectadasAgora: [], descobertasAgora: [] };

    const bonusNavegador = opcoes.bonusRaioPercepcao || 0;
    const raioDeteccao = (opcoes.raioDeteccao ?? this.raioDeteccaoBase) + bonusNavegador;
    const raioDescoberta = opcoes.raioDescoberta ?? this.raioDescobertaBase;

    const detectadasAgora = [];
    const descobertasAgora = [];

    for (const ilha of Object.values(mapaOceano.ilhasPorCoord)) {
      const dist = Math.hypot(ilha.x - navioX, ilha.y - navioY);
      if (dist <= raioDescoberta) {
        const res = this.marcarEstado(ilha, ESTADOS_DESCOBERTA_ILHA.DESCOBERTA);
        if (res?.alterado) descobertasAgora.push(res.registro);
      } else if (dist <= raioDeteccao) {
        const res = this.marcarEstado(ilha, ESTADOS_DESCOBERTA_ILHA.DETECTADA);
        if (res?.alterado) detectadasAgora.push(res.registro);
      }
    }

    return { detectadasAgora, descobertasAgora };
  }

  registrarRotaPercorrida(origemNome, destinoNome, regiao) {
    if (!origemNome || !destinoNome || origemNome === destinoNome) return;
    const chave = `${origemNome} -> ${destinoNome}`;
    if (!this.diarioRotas.some((r) => r.chave === chave)) {
      this.diarioRotas.push({
        chave,
        origem: origemNome,
        destino: destinoNome,
        regiao: regiao || 'Oceano',
        registradaEm: new Date().toISOString()
      });
    }
  }

  /**
   * Lista exclusivamente ilhas já descobertas ou visitadas (nunca revela desconhecidas).
   */
  listarDescobertas() {
    return [...this.estadosPorIlha.values()]
      .filter((r) => PRIORIDADE_ESTADO[r.estado] >= PRIORIDADE_ESTADO.descoberta)
      .map((r) => structuredClone(r));
  }

  listarVisitadas() {
    return [...this.estadosPorIlha.values()]
      .filter((r) => r.estado === ESTADOS_DESCOBERTA_ILHA.VISITADA)
      .map((r) => structuredClone(r));
  }

  listarDetectadasNaoIdentificadas() {
    return [...this.estadosPorIlha.values()]
      .filter((r) => r.estado === ESTADOS_DESCOBERTA_ILHA.DETECTADA)
      .map((r) => ({
        x: r.x,
        y: r.y,
        estado: r.estado,
        rotulo: 'Ilha Desconhecida (?)'
      }));
  }

  serializar() {
    const ilhas = {};
    for (const [id, reg] of this.estadosPorIlha.entries()) {
      ilhas[id] = structuredClone(reg);
    }
    return {
      ilhas,
      diarioRotas: structuredClone(this.diarioRotas)
    };
  }

  restaurar(dadosSalvos, ilhaFallback = null) {
    this.estadosPorIlha.clear();
    this.diarioRotas = Array.isArray(dadosSalvos?.diarioRotas)
      ? structuredClone(dadosSalvos.diarioRotas)
      : [];

    if (dadosSalvos?.ilhas && typeof dadosSalvos.ilhas === 'object') {
      for (const [id, reg] of Object.entries(dadosSalvos.ilhas)) {
        this.estadosPorIlha.set(id, structuredClone(reg));
      }
    } else if (ilhaFallback?.id) {
      this.marcarEstado(ilhaFallback, ESTADOS_DESCOBERTA_ILHA.VISITADA, { silencioso: true });
    }
  }
}
