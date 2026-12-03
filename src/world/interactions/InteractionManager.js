import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { BuildingInteractionHandler } from './BuildingInteractionHandler.js';

/**
 * Coordena a detecção e execução de interações orientadas a dados
 * (NPCs, entradas diretas de estabelecimentos, saídas de interiores, baús e pontos de interesse).
 */
export class InteractionManager {
  constructor(mapaDados, npcManager, playerService, bus, servicosExtras = {}) {
    this.mapa = mapaDados;
    this.npcManager = npcManager;
    this.playerService = playerService;
    this.bus = bus;
    this.entranceManager = servicosExtras.entranceManager || null;
    this.transitionManager = servicosExtras.transitionManager || null;
    this.worldState = servicosExtras.worldState || null;
    this.islandStateManager = servicosExtras.islandStateManager || null;
    this.worldNpcManager = servicosExtras.worldNpcManager || null;
    this.enemyLootManager = servicosExtras.enemyLootManager || null;
    this.buildingHandler = new BuildingInteractionHandler(playerService, bus, servicosExtras);
    this.alvoAtual = null;
  }

  atualizarAlvoProximo(tileX, tileY, direcao) {
    const deltas = {
      cima: { dx: 0, dy: -1 },
      baixo: { dx: 0, dy: 1 },
      esquerda: { dx: -1, dy: 0 },
      direita: { dx: 1, dy: 0 }
    };

    const delta = deltas[direcao] || { dx: 0, dy: 0 };
    const frenteX = tileX + delta.dx;
    const frenteY = tileY + delta.dy;

    // 1. Porta de saída de interior
    if (
      this.mapa.ehInterior &&
      this.mapa.portaSaida &&
      ((this.mapa.portaSaida.x === tileX && this.mapa.portaSaida.y === tileY) ||
        (this.mapa.portaSaida.x === frenteX && this.mapa.portaSaida.y === frenteY))
    ) {
      this.definirAlvo({
        tipo: 'saida_interior',
        entidade: { id: `${this.mapa.id}:saida` },
        rotulo: 'Sair',
        rotuloCurto: '🚪 Sair — [E]',
        icone: '🚪'
      });
      return this.alvoAtual;
    }

    // 1.5. Corpo derrotado ou inimigo inconsciente saqueável próximo (somente quando ainda pode ser saqueado)
    const corpoProximo = this.enemyLootManager?.obterCorpoProximo(
      this.mapa.id,
      tileX,
      tileY,
      frenteX,
      frenteY
    );
    if (corpoProximo && !corpoProximo.saqueado) {
      this.definirAlvo({
        tipo: 'corpo_saque',
        entidade: corpoProximo,
        rotulo: `Saquear ${corpoProximo.nome}`,
        rotuloCurto: `🎒 Saquear ${corpoProximo.nome} — [E]`,
        icone: '🎒'
      });
      return this.alvoAtual;
    }

    // 2. NPC à frente
    const npcFrente = this.npcManager?.obterNpcEm(frenteX, frenteY);
    if (npcFrente) {
      this.definirAlvo({
        tipo: 'npc',
        entidade: npcFrente,
        rotulo: `Conversar com ${npcFrente.nome}`,
        rotuloCurto: `💬 ${npcFrente.nome} — [E]`,
        icone: '💬'
      });
      return this.alvoAtual;
    }

    // 3. Entrada direta de estabelecimento / interior (Fase 1 — Etapa 20.2)
    // No mapa exterior, aproximar-se da porta de um estabelecimento exibe apenas o indicador
    // de entrada direta (🚪 Entrar — [E]) e entra imediatamente ao pressionar E.
    const entrada =
      this.entranceManager?.obterEntradaEm(this.mapa.id, tileX, tileY) ||
      this.entranceManager?.obterEntradaEm(this.mapa.id, frenteX, frenteY);

    if (entrada && this.transitionManager && !this.mapa.ehInterior) {
      this.definirAlvo({
        tipo: 'entrada',
        entidade: entrada,
        entradaAssociada: entrada,
        rotulo: entrada.rotulo || 'Entrar',
        rotuloCurto: `🚪 Entrar — [E]`,
        nomeDestino: entrada.nomeDestino || entrada.rotulo || '',
        icone: '🚪'
      });
      return this.alvoAtual;
    }

    // 4. Ponto de Interesse (serviços internos em interiores, portos, baús, documentos, bases)
    const poi =
      this.mapa.pontosInteresse.find((p) => p.x === tileX && p.y === tileY) ||
      this.mapa.pontosInteresse.find((p) => p.x === frenteX && p.y === frenteY);

    if (poi) {
      this.definirAlvo({
        tipo: 'poi',
        entidade: poi,
        entradaAssociada: entrada || null,
        rotulo: `Interagir: ${poi.nome}`,
        rotuloCurto: `✋ ${poi.nome.split('(')[0].trim()} — [E]`,
        icone: '✋'
      });
      return this.alvoAtual;
    }

    if (entrada) {
      this.definirAlvo({
        tipo: 'entrada',
        entidade: entrada,
        entradaAssociada: entrada,
        rotulo: entrada.rotulo || 'Entrar',
        rotuloCurto: `🚪 Entrar — [E]`,
        nomeDestino: entrada.nomeDestino || entrada.rotulo || '',
        icone: '🚪'
      });
      return this.alvoAtual;
    }

    this.definirAlvo(null);
    return null;
  }

  definirAlvo(novoAlvo) {
    const idAnterior = this.alvoAtual?.entidade?.id || null;
    const idNovo = novoAlvo?.entidade?.id || null;
    this.alvoAtual = novoAlvo;

    if (idAnterior !== idNovo) {
      this.bus?.emit(EVENTOS_JOGO.INTERACAO_DISPONIVEL, { alvo: novoAlvo });
    }
  }

  interagir() {
    if (!this.alvoAtual) return null;

    if (this.alvoAtual.tipo === 'corpo_saque' && this.enemyLootManager) {
      const corpo = this.alvoAtual.entidade;
      this.bus?.emit('ui:abrir_saque_inimigo', {
        mapaId: this.mapa.id,
        uid: corpo.uid
      });
      return {
        titulo: `🎒 Saque — ${corpo.nome}`,
        texto: corpo.saqueado ? 'Este inimigo já foi saqueado.' : 'Abrindo janela de saque...',
        opcoes: [],
        janelaSaque: true
      };
    }

    if (this.alvoAtual.tipo === 'saida_interior' && this.transitionManager) {
      this.transitionManager.sairDeInterior(this.mapa);
      return { titulo: 'Saída', texto: 'Retornando ao mapa exterior...', opcoes: [] };
    }

    if (this.alvoAtual.tipo === 'entrada' && this.transitionManager) {
      const res = this.transitionManager.executarEntrada(this.alvoAtual.entidade, this.mapa);
      if (!res.ok) {
        const aviso = { titulo: 'Acesso Bloqueado', texto: res.motivo, opcoes: [] };
        this.bus?.emit(EVENTOS_JOGO.DIALOGO_ABERTO, { dialogo: aviso });
        return aviso;
      }
      return {
        titulo: 'Transição',
        texto: `Entrando em ${this.alvoAtual.entidade.nomeDestino || 'interior'}...`,
        opcoes: [],
        transicaoDireta: true
      };
    }

    let dialogo = null;
    if (this.alvoAtual.tipo === 'npc') {
      dialogo = this.criarDialogoNpc(this.alvoAtual.entidade);
    } else if (this.alvoAtual.tipo === 'poi') {
      dialogo = this.buildingHandler.criarDialogoPoi(
        this.alvoAtual.entidade,
        this.mapa,
        this.alvoAtual.entradaAssociada
      );
    }

    if (dialogo) {
      this.bus?.emit(EVENTOS_JOGO.INTERACAO_EXECUTADA, {
        tipo: this.alvoAtual.tipo,
        id: this.alvoAtual.entidade.id
      });
      this.bus?.emit(EVENTOS_JOGO.DIALOGO_ABERTO, { dialogo });
    }

    return dialogo;
  }

  criarDialogoNpc(npc) {
    const ilhaEstado = this.islandStateManager?.obterEstado(this.mapa.id);
    const jogador = this.playerService?.obterEstado();
    const contexto = {
      ilhaId: this.mapa.id,
      ilhaConquistada: Boolean(ilhaEstado?.conquistada),
      nivelJogador: jogador?.nivel || 1,
      ilhasConquistadas: ilhaEstado?.conquistada ? [this.mapa.id] : []
    };

    if (this.worldNpcManager?.interactionService) {
      const dialogoWorld = this.worldNpcManager.interactionService.criarDialogoInteracao(npc, contexto);
      const overrideTexto = ilhaEstado?.reacoesNpcsAtivas?.[npc.id]?.dialogoAtualizado;
      if (overrideTexto) dialogoWorld.texto = overrideTexto;
      return dialogoWorld;
    }

    const opcoes = (npc.dialogo?.opcoes || []).map((op) => ({
      rotulo: op.rotulo,
      executar: () => {
        if (op.acao === 'abrir_estaleiro') {
          this.bus?.emit('ui:abrir_estaleiro', { origem: npc.id });
          return `${npc.nome} abriu o catálogo do Estaleiro Naval.`;
        }
        if (op.acao === 'descanso_rapido') {
          this.playerService.recuperarRecursos({ hp: op.valor || 5 });
          return `${npc.nome} serviu uma refeição leve (+${op.valor || 5} HP).`;
        }
        return op.resposta || `${npc.nome} acena com a cabeça.`;
      }
    }));

    return {
      titulo: `💬 ${npc.nome} (${npc.papel})`,
      texto: ilhaEstado?.reacoesNpcsAtivas?.[npc.id]?.dialogoAtualizado || npc.dialogo?.saudacao || 'Olá, viajante!',
      opcoes
    };
  }
}
