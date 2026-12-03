import questsData from '../../data/quests/quests_catalog.json';
import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { QuestRegistry } from './QuestRegistry.js';
import { QuestAvailabilityResolver } from './QuestAvailabilityResolver.js';
import { QuestObjectiveManager } from './QuestObjectiveManager.js';
import { QuestRewardResolver } from './QuestRewardResolver.js';
import { QuestStateManager } from './QuestStateManager.js';
import { QuestGenerator } from './QuestGenerator.js';

export const MISSOES_PRINCIPAIS_INICIAIS = Object.freeze([
  'mq_consiga_um_barco',
  'mq_recrute_companheiros'
]);

/**
 * Orquestrador modular do sistema de missões principais, secundárias, ofertadas por NPCs
 * e registro automático no Diário de Missões do jogador.
 */
export class QuestManager {
  constructor(bus = null) {
    this.bus = bus;
    this.registry = new QuestRegistry(questsData.missoes || []);
    this.availabilityResolver = new QuestAvailabilityResolver();
    this.objectiveManager = new QuestObjectiveManager();
    this.rewardResolver = new QuestRewardResolver();
    this.stateManager = new QuestStateManager();
    this.generator = new QuestGenerator();
    this.catalogo = this.registry.listarTodas();
    this.eventosAleatorios = structuredClone(questsData.eventosAleatorios || []);
  }

  get ativas() {
    return this.stateManager.ativas;
  }

  set ativas(v) {
    this.stateManager.ativas = v;
  }

  get concluidas() {
    return this.stateManager.concluidas;
  }

  set concluidas(v) {
    this.stateManager.concluidas = v;
  }

  get vitoriasCombate() {
    return this.stateManager.vitoriasCombate;
  }

  set vitoriasCombate(v) {
    this.stateManager.vitoriasCombate = v;
  }

  inicializarCampanha() {
    this.stateManager.restaurar({ ativas: [], concluidas: [], vitoriasCombate: 0 });
    this.aceitarMissao('mq_consiga_um_barco');
    this.aceitarMissao('mq_recrute_companheiros');
    this.aceitarMissao('mq_01_primeira_jornada');
    this.aceitarMissao('sq_01_rumores_taverna');
    this.aceitarMissao('sq_02_patrulha_costeira');
    this.aceitarMissao('sq_naval_interceptacao_east');
    this.aceitarMissao('sq_coleta_pesca_praia');
    this.aceitarMissao('sq_coleta_caca_foosha');
  }

  /**
   * Garante que campanhas carregadas de saves antigos recebam as missões principais iniciais
   * sem duplicar missões já ativas ou concluídas.
   */
  garantirMissoesPrincipaisIniciais(contextoAtual = null, playerService = null) {
    let adicionadas = 0;
    for (const mId of MISSOES_PRINCIPAIS_INICIAIS) {
      const jaAtiva = this.stateManager.ativas.some((m) => m.id === mId);
      const jaConcluida = this.stateManager.concluidas.includes(mId);
      if (!jaAtiva && !jaConcluida) {
        if (this.aceitarMissao(mId)) {
          adicionadas += 1;
        }
      }
    }
    if (contextoAtual && playerService) {
      this.avaliarProgresso(contextoAtual, playerService, null, null);
    }
    return adicionadas;
  }

  obterEstado() {
    return this.stateManager.serializar();
  }

  definirEstado(estadoSalvo) {
    this.stateManager.restaurar(estadoSalvo);
  }

  obterDefinicaoMissao(missaoId) {
    return this.registry.obter(missaoId);
  }

  podeAceitarMissao(missaoId, contexto = {}) {
    const def = this.registry.obter(missaoId);
    return this.availabilityResolver.podeAceitar(def, this.stateManager, contexto);
  }

  aceitarMissao(missaoId, contexto = null) {
    const def = this.registry.obter(missaoId);
    if (!def) return false;
    if (contexto) {
      if (!this.availabilityResolver.podeAceitar(def, this.stateManager, contexto)) return false;
    } else if (
      this.stateManager.concluidas.includes(missaoId) ||
      this.stateManager.ativas.some((m) => m.id === missaoId)
    ) {
      return false;
    }

    const instancia = {
      ...structuredClone(def),
      aceitaEm: new Date().toISOString(),
      objetivos: def.objetivos.map((o) => ({ ...o, concluido: false }))
    };
    this.stateManager.ativas.push(instancia);
    this.bus?.emit(EVENTOS_JOGO.MISSAO_ATUALIZADA, this.obterEstado());
    this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
      mensagem: `📜 Nova missão registrada no Diário: [${def.tipo.toUpperCase()}] ${def.titulo}`
    });
    return true;
  }

  avaliarProgresso(contexto, playerService, inventorySystem, reputationSystem) {
    const recemConcluidas = [];
    if (contexto.vitoriaCombate) {
      this.stateManager.vitoriasCombate += 1;
    }

    let houveMudanca = false;
    for (const missao of [...this.stateManager.ativas]) {
      const concluidosAntes = missao.objetivos.filter((o) => o.concluido).length;
      const completa = this.objectiveManager.atualizarObjetivos(
        missao,
        contexto,
        this.stateManager
      );
      const concluidosDepois = missao.objetivos.filter((o) => o.concluido).length;
      if (concluidosDepois !== concluidosAntes) {
        houveMudanca = true;
      }

      if (completa) {
        this.concluirMissao(missao.id, playerService, inventorySystem, reputationSystem);
        recemConcluidas.push(missao);
      }
    }

    if (houveMudanca && recemConcluidas.length === 0) {
      this.bus?.emit(EVENTOS_JOGO.MISSAO_ATUALIZADA, this.obterEstado());
    }

    return recemConcluidas;
  }

  concluirMissao(missaoId, playerService, inventorySystem, reputationSystem) {
    const idx = this.stateManager.ativas.findIndex((m) => m.id === missaoId);
    if (idx === -1) return null;

    const [missao] = this.stateManager.ativas.splice(idx, 1);
    if (!this.stateManager.concluidas.includes(missao.id)) {
      this.stateManager.concluidas.push(missao.id);
    }

    if (playerService) {
      this.rewardResolver.concederRecompensas(
        missao,
        playerService,
        inventorySystem,
        reputationSystem
      );
      playerService.notificarAtualizacao();
    }

    if (missao.consequencias?.desbloqueiaMissao) {
      this.aceitarMissao(missao.consequencias.desbloqueiaMissao);
    }

    this.bus?.emit(EVENTOS_JOGO.MISSAO_CONCLUIDA, { missao });
    this.bus?.emit(EVENTOS_JOGO.MISSAO_ATUALIZADA, this.obterEstado());
    return missao;
  }

  /**
   * Retorna visão estruturada para o Diário de Missões (principais, secundárias, concluídas e progresso).
   */
  obterDiarioEstruturado() {
    const formatar = (m, status) => {
      const total = (m.objetivos || []).length;
      const feitos = (m.objetivos || []).filter((o) => o.concluido || status === 'concluida').length;
      return {
        id: m.id,
        tipo: m.tipo || 'secundaria',
        titulo: m.titulo,
        descricao: m.descricao || '',
        status,
        progressoFeito: feitos,
        progressoTotal: total,
        objetivos: (m.objetivos || []).map((o) => ({
          ...structuredClone(o),
          concluido: status === 'concluida' ? true : Boolean(o.concluido)
        })),
        recompensas: structuredClone(m.recompensas || {})
      };
    };

    const ativasFormatadas = this.stateManager.ativas.map((m) => formatar(m, 'ativa'));
    const concluidasFormatadas = this.stateManager.concluidas
      .map((id) => this.registry.obter(id))
      .filter(Boolean)
      .map((m) => formatar(m, 'concluida'));

    return {
      principais: ativasFormatadas.filter((m) => m.tipo === 'principal'),
      secundarias: ativasFormatadas.filter((m) => m.tipo !== 'principal'),
      concluidas: concluidasFormatadas
    };
  }
}
