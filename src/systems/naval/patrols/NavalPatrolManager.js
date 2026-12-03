import { PatrolRegistry } from './PatrolRegistry.js';
import { PatrolRouteResolver } from './PatrolRouteResolver.js';
import { PatrolSpawner } from './PatrolSpawner.js';
import { PatrolDetectionService } from './PatrolDetectionService.js';
import { PatrolEncounterResolver } from './PatrolEncounterResolver.js';
import { EVENTOS_NAVIOS } from '../../../world/ships/ShipEvents.js';

/**
 * Coordena patrulhas marítimas da Marinha por região, spawn dinâmico,
 * movimentação de patrulha e histórico de patrulhas derrotadas.
 */
export class NavalPatrolManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.shipManager = opcoes.shipManager;
    this.registry = opcoes.registry || new PatrolRegistry(opcoes.dadosCustom);
    this.routeResolver = opcoes.routeResolver || new PatrolRouteResolver();
    this.spawner = opcoes.spawner || new PatrolSpawner(this.registry, this.shipManager, this.routeResolver);
    this.detectionService = opcoes.detectionService || new PatrolDetectionService(this.routeResolver);
    this.encounterResolver = opcoes.encounterResolver || new PatrolEncounterResolver();

    this.patrulhasAtivas = [];
    this.patrulhasDerrotadasIds = new Set();
  }

  garantirPatrulhaNaRegiao(regiao, posicaoJogador, opcoes = {}) {
    const existentesNaRegiao = this.patrulhasAtivas.filter(
      (p) => !p.derrotada && p.regiao === regiao
    );
    if (existentesNaRegiao.length > 0) {
      return existentesNaRegiao[0];
    }

    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const cfgRegiao = this.registry.obterConfigRegiao(regiao);
    if (!cfgRegiao) return null;

    if (!opcoes.forcarSpawn && rng() > (cfgRegiao.taxaSpawnBase ?? 0.4)) {
      return null;
    }

    const offsetX = posOffset(rng, 2, 3);
    const offsetY = posOffset(rng, 1, 2);
    const posSpawn = {
      x: Math.max(2, Math.min(39, (posicaoJogador?.x ?? 35) + offsetX)),
      y: Math.max(1, Math.min(24, (posicaoJogador?.y ?? 5) + offsetY))
    };

    const patrulha = this.spawner.gerarPatrulhaParaRegiao(regiao, posSpawn, opcoes);
    if (patrulha) {
      this.patrulhasAtivas.push(patrulha);
      this.bus?.emit(EVENTOS_NAVIOS.PATRULHA_GERADA, { patrulha: structuredClone(patrulha) });
    }
    return patrulha;
  }

  obterPatrulha(patrulhaId) {
    return this.patrulhasAtivas.find((p) => p.id === patrulhaId) || null;
  }

  marcarPatrulhaDerrotada(patrulhaId) {
    const p = this.obterPatrulha(patrulhaId);
    if (p) {
      p.derrotada = true;
      this.patrulhasDerrotadasIds.add(p.definicaoId || p.id);
    }
  }

  limparPatrulhasDerrotadas() {
    this.patrulhasAtivas = this.patrulhasAtivas.filter((p) => !p.derrotada);
  }

  serializar() {
    return {
      patrulhasDerrotadasIds: [...this.patrulhasDerrotadasIds]
    };
  }

  restaurar(dados) {
    this.patrulhasDerrotadasIds = new Set(dados?.patrulhasDerrotadasIds || []);
    this.patrulhasAtivas = [];
  }
}

function posOffset(rng, min, max) {
  const sinal = rng() < 0.5 ? -1 : 1;
  const mag = min + Math.floor(rng() * (max - min + 1));
  return sinal * mag;
}
