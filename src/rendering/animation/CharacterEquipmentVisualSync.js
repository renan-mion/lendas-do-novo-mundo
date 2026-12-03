import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { EquipmentVisualMapper } from '../../entities/character/appearance/EquipmentVisualMapper.js';
import { CharacterSheetLRUCache } from './CharacterSheetLRUCache.js';

/**
 * Sincronizador automático entre equipamentos/aparência e a representação visual
 * de personagens no Phaser (Jogador e NPCs — Etapa 24.4).
 *
 * Recursos de desempenho e segurança:
 * - Agrupamento de alterações simultâneas (microtask batching por entidade):
 *   múltiplas trocas de equipamento no mesmo tick geram apenas 1 recomposição.
 * - Proteção contra race conditions (contador monotônico por entidade):
 *   se uma composição assíncrona antiga terminar depois de uma mais recente, é descartada.
 * - Reutilização do cache LRU do `ModularCharacterSheetBaker` com `reter()`/`liberar()`
 *   da chave anterior sem destruir texturas ainda em uso.
 * - Isolamento total de erros: falhas de renderização nunca revertem um equipamento validado
 *   e nunca re-emitem `EQUIPAMENTO_ALTERADO` (impossibilita loops infinitos).
 * - Preserva posição física, hitboxes, âncoras, direção e estado de animação sem recriar o sprite.
 */
export class CharacterEquipmentVisualSync {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.playerService = opcoes.playerService || null;
    this.playerController = opcoes.playerController || null;
    this.npcManager = opcoes.npcManager || null;
    this.baker = opcoes.baker || null;
    this.racialComposer = opcoes.racialComposer || null;
    this.textureFactory = opcoes.textureFactory || null;
    this.appearanceManager =
      opcoes.appearanceManager ||
      opcoes.baker?.appearanceManager ||
      opcoes.playerService?.appearanceManager ||
      null;
    this.mapper =
      opcoes.mapper ||
      new EquipmentVisualMapper({
        appearanceManager: this.appearanceManager || undefined,
        itensCatalogo: opcoes.itensCatalogo
      });

    this.emCombateFn = typeof opcoes.emCombateFn === 'function' ? opcoes.emCombateFn : () => false;
    this.destruido = false;
    this.unsubs = [];
    this.pendentesPorEntidade = new Map();
    this.promessasPendentes = new Map();
    this.sequenciaPorEntidade = new Map();
    this.chaveCacheRetidaPorEntidade = new Map();
    this.ultimaAssinaturaPorEntidade = new Map();
    this.estatisticas = {
      eventosRecebidos: 0,
      recomposicoesExecutadas: 0,
      recomposicoesIgnoradasCache: 0,
      resultadosDescartadosPorOrdem: 0,
      falhasIsoladas: 0
    };
  }

  iniciar() {
    if (!this.bus || this.unsubs.length > 0) return;

    this.unsubs.push(
      this.bus.on(EVENTOS_JOGO.EQUIPAMENTO_ALTERADO, (payload = {}) => {
        this.estatisticas.eventosRecebidos += 1;
        const entidadeId = payload.entidadeId || 'jogador';
        const tipoEntidade = payload.tipoEntidade || 'jogador';
        this.agendarSincronizacao(entidadeId, {
          tipoEntidade,
          equipamentos: payload.equipamentos,
          motivo: `equipamento:${payload.acao || 'atualizar'}`
        });
      }),
      this.bus.on(EVENTOS_JOGO.APARENCIA_ATUALIZADA, (payload = {}) => {
        this.estatisticas.eventosRecebidos += 1;
        const entidadeId = payload.entidadeId || 'jogador';
        const tipoEntidade = payload.tipoEntidade || 'jogador';
        this.agendarSincronizacao(entidadeId, {
          tipoEntidade,
          aparencia: payload.aparencia,
          forcar: true,
          motivo: 'aparencia_atualizada'
        });
      })
    );
  }

  vincularControladores({ playerController = null, npcManager = null, baker = null, racialComposer = null, textureFactory = null } = {}) {
    if (playerController) this.playerController = playerController;
    if (npcManager) this.npcManager = npcManager;
    if (baker) this.baker = baker;
    if (racialComposer) this.racialComposer = racialComposer;
    if (textureFactory) this.textureFactory = textureFactory;
  }

  /**
   * Agrupa múltiplas solicitações no mesmo tick em uma única execução assíncrona por entidade.
   */
  agendarSincronizacao(entidadeId = 'jogador', opcoes = {}) {
    const anterior = this.pendentesPorEntidade.get(entidadeId) || {};
    this.pendentesPorEntidade.set(entidadeId, {
      ...anterior,
      ...opcoes,
      forcar: Boolean(anterior.forcar || opcoes.forcar)
    });

    if (this.promessasPendentes.has(entidadeId)) {
      return this.promessasPendentes.get(entidadeId);
    }

    const promessa = Promise.resolve().then(async () => {
      const lote = this.pendentesPorEntidade.get(entidadeId) || {};
      this.pendentesPorEntidade.delete(entidadeId);
      this.promessasPendentes.delete(entidadeId);
      return this.sincronizarAgora(entidadeId, lote);
    });

    this.promessasPendentes.set(entidadeId, promessa);
    return promessa;
  }

  obterContextoEntidade(entidadeId, opcoes = {}) {
    const tipo = opcoes.tipoEntidade || (entidadeId === 'jogador' ? 'jogador' : 'npc');

    if (tipo === 'jogador') {
      const estado = this.playerService?.obterEstado?.() || {};
      return {
        tipo: 'jogador',
        entidadeId: 'jogador',
        racaId: estado.raca?.id || estado.aparencia?.anatomia?.racaId || estado.aparencia?.racaId || 'humano',
        aparenciaBase: opcoes.aparencia || estado.aparencia || {},
        equipamentos: opcoes.equipamentos !== undefined ? opcoes.equipamentos : estado.equipamentos || {},
        direcao: this.playerController?.direcao || estado.direcao || 'baixo',
        emCombate: Boolean(this.emCombateFn()),
        controlador: this.playerController
      };
    }

    const npc = (this.npcManager?.npcs || []).find((n) => n.id === entidadeId) || null;
    if (!npc) return null;
    return {
      tipo: 'npc',
      entidadeId: npc.id,
      racaId: npc.racaId || npc.aparencia?.anatomia?.racaId || npc.aparencia?.racaId || 'humano',
      aparenciaBase: opcoes.aparencia || npc.aparencia || {},
      equipamentos: opcoes.equipamentos !== undefined ? opcoes.equipamentos : npc.equipamentos || {},
      direcao: npc.direcao || 'baixo',
      emCombate: false,
      npc
    };
  }

  /**
   * Executa a composição visual efetiva (modular via Baker com LRU ou fallback procedural)
   * e atualiza o sprite existente sem recriar a entidade nem alterar sua física.
   */
  async sincronizarAgora(entidadeId = 'jogador', opcoes = {}) {
    if (this.destruido) {
      return { ok: false, motivo: 'Sincronizador já encerrado.' };
    }
    const seq = (this.sequenciaPorEntidade.get(entidadeId) || 0) + 1;
    this.sequenciaPorEntidade.set(entidadeId, seq);

    try {
      const ctx = this.obterContextoEntidade(entidadeId, opcoes);
      if (!ctx) {
        return { ok: false, motivo: 'Entidade não encontrada para sincronização visual.' };
      }

      const mapeamento = this.mapper.aplicarEquipamentosNaAparencia(
        ctx.aparenciaBase,
        ctx.equipamentos,
        {
          racaId: ctx.racaId,
          direcao: ctx.direcao,
          emCombate: ctx.emCombate
        }
      );

      const { composicaoCamadas: _c, ...aparenciaParaHash } = mapeamento.aparenciaEfetiva;
      const assinatura = CharacterSheetLRUCache.gerarChaveDeterministica(
        {
          entidadeId: ctx.entidadeId,
          racaId: ctx.racaId,
          aparencia: aparenciaParaHash,
          camadasAfetadas: mapeamento.camadasAfetadas
        },
        ctx.tipo === 'jogador' ? 'player_eq' : `npc_eq_${ctx.entidadeId}`
      );

      if (!opcoes.forcar && this.ultimaAssinaturaPorEntidade.get(entidadeId) === assinatura) {
        this.estatisticas.recomposicoesIgnoradasCache += 1;
        return {
          ok: true,
          reutilizado: true,
          entidadeId,
          camadasAfetadas: mapeamento.camadasAfetadas,
          aparenciaEfetiva: mapeamento.aparenciaEfetiva
        };
      }

      let resultadoBake = null;
      let cacheOrigemAtivo = this.baker?.cache || null;

      if (
        this.racialComposer &&
        typeof this.racialComposer.suportaRaca === 'function' &&
        this.racialComposer.suportaRaca(ctx.racaId)
      ) {
        const resRacial = await this.racialComposer.comporSpritesheetCompleta(
          mapeamento.aparenciaEfetiva,
          {
            racaId: ctx.racaId,
            reterNoCache: true,
            ignorarCache: Boolean(opcoes.ignorarCache)
          }
        );
        if (resRacial?.ok && resRacial.chaveTextura) {
          resultadoBake = resRacial;
          cacheOrigemAtivo = this.racialComposer.cache || null;
        }
      }

      if (!resultadoBake && opcoes.somenteRacial) {
        return {
          ok: true,
          mantidoProcedural: true,
          entidadeId,
          origem: 'fallback_procedural'
        };
      }

      if (!resultadoBake && this.baker && typeof this.baker.comporSpritesheet === 'function') {
        resultadoBake = await this.baker.comporSpritesheet(mapeamento.aparenciaEfetiva, {
          racaId: ctx.racaId,
          chaveTexturaFallback: assinatura,
          reterNoCache: true,
          ignorarCache: Boolean(opcoes.ignorarCache)
        });
        cacheOrigemAtivo = this.baker?.cache || null;
      } else if (!resultadoBake && this.textureFactory && typeof this.textureFactory.gerarSpritesheetPersonagem === 'function') {
        const chaveProc = this.textureFactory.gerarSpritesheetPersonagem(
          assinatura,
          mapeamento.aparenciaEfetiva,
          ctx.racaId
        );
        resultadoBake = {
          ok: true,
          origem: 'fallback_procedural',
          usouFallbackProcedural: true,
          chaveTextura: chaveProc,
          chaveCache: null,
          frameWidth: 32,
          frameHeight: 32,
          framesPorDirecao: 3
        };
      }

      // Guarda anti-race condition: se uma operação mais recente iniciou enquanto aguardávamos o bake,
      // libera eventual retenção recém-criada e descarta o resultado antigo!
      if (this.destruido || this.sequenciaPorEntidade.get(entidadeId) !== seq) {
        this.estatisticas.resultadosDescartadosPorOrdem += 1;
        if (resultadoBake?.chaveCache && cacheOrigemAtivo) {
          cacheOrigemAtivo.liberar(resultadoBake.chaveCache);
        }
        return {
          ok: false,
          descartadoPorConcorrencia: true,
          entidadeId
        };
      }

      if (!resultadoBake?.ok || !resultadoBake.chaveTextura) {
        this.estatisticas.falhasIsoladas += 1;
        return {
          ok: false,
          entidadeId,
          motivo: 'Falha ao obter textura visual; equipamento preservado.'
        };
      }

      // Atualiza retenção LRU: libera a chave anterior SOMENTE após a nova estar pronta
      const chaveCacheAnterior = this.chaveCacheRetidaPorEntidade.get(entidadeId);
      const novaChaveCache = resultadoBake.chaveCache || null;
      if (novaChaveCache && cacheOrigemAtivo && resultadoBake.doCache) {
        cacheOrigemAtivo.reter(novaChaveCache);
      }
      if (chaveCacheAnterior && chaveCacheAnterior !== novaChaveCache) {
        this.baker?.cache?.liberar?.(chaveCacheAnterior);
        this.baker?.cache?.aplicarLimites?.();
        this.racialComposer?.cache?.liberar?.(chaveCacheAnterior);
        this.racialComposer?.cache?.aplicarLimites?.();
      }
      if (novaChaveCache) {
        this.chaveCacheRetidaPorEntidade.set(entidadeId, novaChaveCache);
      } else {
        this.chaveCacheRetidaPorEntidade.delete(entidadeId);
      }

      const metadadosTroca = {
        aparencia: mapeamento.aparenciaEfetiva,
        racaId: ctx.racaId,
        rigId: resultadoBake.rigId || mapeamento.aparenciaEfetiva.anatomia?.rigId,
        formatoCorpo: mapeamento.aparenciaEfetiva.anatomia?.formatoCorpo,
        modoVisual: resultadoBake.origem === 'modular' ? 'modular' : 'procedural',
        frameWidth: resultadoBake.frameWidth,
        frameHeight: resultadoBake.frameHeight,
        framesPorDirecao: resultadoBake.framesPorDirecao,
        totalFrames: resultadoBake.totalFrames,
        escalaRender: resultadoBake.escalaRender,
        direcoesDisponiveis: resultadoBake.direcoesDisponiveis,
        permiteEspelhamento: resultadoBake.permiteEspelhamento,
        animacoesCustom: resultadoBake.animacoesCustom,
        ancoraFisica: resultadoBake.ancoraFisica
      };

      if (ctx.tipo === 'jogador' && this.playerController?.trocarSpritesheet) {
        this.playerController.trocarSpritesheet(resultadoBake.chaveTextura, metadadosTroca);
      } else if (ctx.tipo === 'npc' && this.npcManager?.trocarSpritesheetNpc) {
        this.npcManager.trocarSpritesheetNpc(ctx.entidadeId, resultadoBake.chaveTextura, metadadosTroca);
      }

      this.ultimaAssinaturaPorEntidade.set(entidadeId, assinatura);
      this.estatisticas.recomposicoesExecutadas += 1;

      return {
        ok: true,
        entidadeId,
        chaveTextura: resultadoBake.chaveTextura,
        origem: resultadoBake.origem,
        usouFallbackProcedural: Boolean(resultadoBake.usouFallbackProcedural),
        camadasAfetadas: mapeamento.camadasAfetadas,
        mapaVisualPorCamada: mapeamento.mapaVisualPorCamada,
        aparenciaEfetiva: mapeamento.aparenciaEfetiva
      };
    } catch (erro) {
      // Regra obrigatória: falha visual nunca desfaz uma operação de equipamento validada
      this.estatisticas.falhasIsoladas += 1;
      return {
        ok: false,
        falhaIsolada: true,
        entidadeId,
        erro: erro?.message || 'Erro inesperado durante sincronização visual.'
      };
    }
  }

  limpar() {
    this.destruido = true;
    for (const unsub of this.unsubs) {
      unsub?.();
    }
    this.unsubs = [];
    this.pendentesPorEntidade.clear();
    this.promessasPendentes.clear();

    for (const chaveCache of this.chaveCacheRetidaPorEntidade.values()) {
      this.baker?.cache?.liberar?.(chaveCache);
      this.racialComposer?.cache?.liberar?.(chaveCache);
    }
    this.baker?.cache?.aplicarLimites?.();
    this.racialComposer?.cache?.aplicarLimites?.();
    this.chaveCacheRetidaPorEntidade.clear();
    this.ultimaAssinaturaPorEntidade.clear();
  }
}
