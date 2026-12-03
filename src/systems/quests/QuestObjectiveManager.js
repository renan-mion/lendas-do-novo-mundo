import { DefeatShipObjective } from './objectives/DefeatShipObjective.js';
import { BoardShipObjective } from './objectives/BoardShipObjective.js';
import { CollectResourceObjective } from './objectives/CollectResourceObjective.js';
import { CatchFishObjective } from './objectives/CatchFishObjective.js';
import { HuntAnimalObjective } from './objectives/HuntAnimalObjective.js';
import { DeliverSuppliesObjective } from './objectives/DeliverSuppliesObjective.js';
import { SurviveEncounterObjective } from './objectives/SurviveEncounterObjective.js';
import { AcquireShipObjective } from './objectives/AcquireShipObjective.js';
import { RecruitRoleObjective } from './objectives/RecruitRoleObjective.js';

/**
 * Avalia e atualiza objetivos reutilizáveis das missões ativas.
 * Suporta tanto os tipos clássicos (atividade, cena, nivel, vitoria_combate, poi_coletado, regiao_visitada)
 * quanto avaliadores extensíveis registrados dinamicamente (Etapa 17).
 */
export class QuestObjectiveManager {
  constructor() {
    this.avaliadores = new Map();
    this.registrarAvaliadoresPadrao();
  }

  registrarAvaliadoresPadrao() {
    this.registrarAvaliador(new DefeatShipObjective());
    this.registrarAvaliador(new BoardShipObjective());
    this.registrarAvaliador(new CollectResourceObjective());
    this.registrarAvaliador(new CatchFishObjective());
    this.registrarAvaliador(new HuntAnimalObjective());
    this.registrarAvaliador(new DeliverSuppliesObjective());
    this.registrarAvaliador(new SurviveEncounterObjective());
    this.registrarAvaliador(new AcquireShipObjective());
    this.registrarAvaliador(new RecruitRoleObjective());
  }

  registrarAvaliador(avaliador) {
    if (!avaliador?.tipo || typeof avaliador.avaliar !== 'function') {
      throw new Error('Avaliador de objetivo inválido.');
    }
    this.avaliadores.set(avaliador.tipo, avaliador);
  }

  atualizarObjetivos(missao, contexto, stateManager) {
    for (const obj of missao.objetivos) {
      if (obj.concluido) continue;

      const avaliadorExtensivel = this.avaliadores.get(obj.tipo);
      if (avaliadorExtensivel) {
        avaliadorExtensivel.avaliar(obj, contexto, stateManager);
        continue;
      }

      if (obj.tipo === 'atividade' && contexto.atividadeConcluida === obj.alvo) {
        obj.concluido = true;
      } else if (obj.tipo === 'cena' && contexto.cenaAtual === obj.alvo) {
        obj.concluido = true;
      } else if (obj.tipo === 'nivel' && (contexto.nivelJogador || 1) >= obj.alvo) {
        obj.concluido = true;
      } else if (obj.tipo === 'vitoria_combate') {
        if (stateManager.vitoriasCombate >= obj.alvo) {
          obj.concluido = true;
        }
      } else if (obj.tipo === 'poi_coletado') {
        if (
          contexto.poiColetadoId === obj.alvo ||
          (Array.isArray(contexto.poisColetados) && contexto.poisColetados.includes(obj.alvo))
        ) {
          obj.concluido = true;
        }
      } else if (obj.tipo === 'regiao_visitada' && contexto.regiaoVisitadaId === obj.alvo) {
        obj.concluido = true;
      }
    }

    return missao.objetivos.every((o) => o.concluido);
  }
}
