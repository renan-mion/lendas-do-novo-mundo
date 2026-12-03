import { WorldEventRegistry } from './WorldEventRegistry.js';
import { WorldEventChanceResolver } from './WorldEventChanceResolver.js';
import { WorldEventSpawner } from './WorldEventSpawner.js';
import { WorldEventCooldown } from './WorldEventCooldown.js';
import { WorldEventOutcomeResolver } from './WorldEventOutcomeResolver.js';
import { AmbushSpotResolver } from './AmbushSpotResolver.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';

/**
 * Orquestrador de eventos terrestres (emboscadas e roubos) durante a exploração.
 * Garante emboscadas raras, contextualizadas por distância percorrida e região,
 * e impede perseguições da Marinha contra personagens não procurados.
 */
export class WorldEventManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.playerService = opcoes.playerService || null;
    this.inventorySystem = opcoes.inventorySystem || null;
    this.bountyManager = opcoes.bountyManager || null;
    this.registry = opcoes.registry || new WorldEventRegistry(opcoes.configCustom);
    this.chanceResolver = new WorldEventChanceResolver(this.registry);
    this.spawner = new WorldEventSpawner(this.registry);
    this.spotResolver = new AmbushSpotResolver();

    const padrao = this.registry.obterConfigPadrao();
    this.cooldown = new WorldEventCooldown(
      padrao.intervaloMinimoPassos ?? 35,
      padrao.intervaloMinimoMs ?? 35000,
      padrao.distanciaMinimaPercorrida ?? 28
    );
    this.outcomeResolver = new WorldEventOutcomeResolver(
      this.registry,
      this.playerService,
      this.inventorySystem,
      this.bus
    );
    this.encontrosDesabilitadosDev = false;
    this.passosDesdeVerificacao = 0;
    this.historicoEventos = [];
  }

  vincularServicos({ playerService, inventorySystem, bountyManager }) {
    if (playerService) {
      this.playerService = playerService;
      this.outcomeResolver.playerService = playerService;
    }
    if (inventorySystem) {
      this.inventorySystem = inventorySystem;
      this.outcomeResolver.inventorySystem = inventorySystem;
    }
    if (bountyManager) {
      this.bountyManager = bountyManager;
    }
  }

  registrarPosCombate(agoraMs = Date.now()) {
    const padrao = this.registry.obterConfigPadrao();
    this.cooldown.passosDesdeUltimo = 0;
    this.cooldown.distanciaPercorrida = 0;
    const msPos = padrao.cooldownPosCombateMs ?? 45000;
    this.cooldown.ultimoTimestamp = agoraMs + Math.max(0, msPos - this.cooldown.msMinimos);
  }

  obterStatusNotoriedade(contexto = {}) {
    const recompensa =
      contexto.recompensaCapitao !== undefined
        ? contexto.recompensaCapitao
        : this.bountyManager?.obterRecompensaCapitao?.() ?? 0;
    const procurado =
      contexto.procurado !== undefined
        ? Boolean(contexto.procurado)
        : Boolean(this.bountyManager?.estaProcurado?.() || recompensa > 0);
    return { recompensaCapitao: recompensa, procurado };
  }

  avaliarPassoExploracao(contexto = {}, rng = Math.random, agoraMs = Date.now()) {
    if (
      this.encontrosDesabilitadosDev ||
      contexto.ehInterior ||
      contexto.emDialogo ||
      contexto.emCombate ||
      contexto.missaoCriticaAtiva
    ) {
      return null;
    }

    this.cooldown.registrarPasso(contexto.jogadorX, contexto.jogadorY);
    const cfgIlha = this.registry.obterConfigIlha(contexto.ilhaId || 'foosha_village');
    if (
      this.cooldown.estaEmCooldown(
        agoraMs,
        cfgIlha.intervaloMinimoPassos,
        cfgIlha.distanciaMinimaPercorrida
      )
    ) {
      return null;
    }

    // Verifica apenas em janelas de passos configuráveis (não sorteia a cada tile individual)
    const janelaVerificacao = cfgIlha.intervaloVerificacaoPassos ?? 4;
    if (this.cooldown.ultimoTimestamp > 0) {
      this.passosDesdeVerificacao += 1;
      if (this.passosDesdeVerificacao < janelaVerificacao) {
        return null;
      }
      this.passosDesdeVerificacao = 0;
    }

    if (
      contexto.regiaoDef &&
      Array.isArray(contexto.regiaoDef.gruposInimigos) &&
      contexto.regiaoDef.gruposInimigos.length === 0 &&
      contexto.regiaoDef.tipo === 'vila'
    ) {
      return null;
    }

    const notoriedade = this.obterStatusNotoriedade(contexto);
    const contextoEnriquecido = {
      ...contexto,
      ...notoriedade,
      eventosRecentes: this.cooldown.eventosRecentes
    };

    const chance = this.chanceResolver.calcularChance(contextoEnriquecido);
    if (chance <= 0 || rng() >= chance) {
      return null;
    }

    return this.dispararEncontro(contextoEnriquecido, rng, agoraMs);
  }

  dispararEncontro(contexto = {}, rng = Math.random, agoraMs = Date.now()) {
    const notoriedade = this.obterStatusNotoriedade(contexto);
    const ctxFinal = { ...contexto, ...notoriedade };

    const encontro = this.spawner.gerarEncontro(ctxFinal.ilhaId || 'foosha_village', ctxFinal, rng);
    if (!encontro) {
      return null;
    }

    this.cooldown.iniciarCooldown(agoraMs);
    const cobertura = this.spotResolver.encontrarPontoCobertura(
      ctxFinal.mapaDados || null,
      ctxFinal.jogadorX ?? 60,
      ctxFinal.jogadorY ?? 60
    );
    encontro.cobertura = cobertura;

    this.historicoEventos.unshift({
      id: encontro.id,
      tipo: encontro.tipo,
      grupoNome: encontro.grupo.nome,
      ilhaId: encontro.ilhaId,
      regiaoId: encontro.regiaoId,
      cobertura
    });

    const dialogo = this.outcomeResolver.construirDialogoEncontro(encontro, {
      iniciarCombate: (enc) => {
        this.bus?.emit(EVENTOS_JOGO.COMBATE_SOLICITADO, {
          tipoEncontro: enc.grupo.faccao === 'marinheiro' ? 'patrulha_marinha' : 'bando_pirata',
          origem: enc.id,
          encontroDados: {
            origemEmboscada: true,
            encontroId: enc.id,
            grupo: structuredClone(enc.grupo),
            cobertura: enc.cobertura ? structuredClone(enc.cobertura) : null,
            unidadesInimigas: structuredClone(enc.unidadesInimigas || [])
          }
        });
      }
    });

    this.bus?.emit('mundo:emboscada_iniciada', { encontro, cobertura });
    this.bus?.emit(EVENTOS_JOGO.DIALOGO_ABERTO, { dialogo });
    return { encontro, dialogo };
  }
}
