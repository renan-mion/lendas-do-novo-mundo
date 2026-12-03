import { ESTADOS_ENCONTRO_NAVAL } from './NavalEncounterState.js';

/**
 * Conecta a decisão da patrulha às transições válidas do encontro naval.
 */
export class NavalEncounterResolver {
  constructor(patrolEncounterResolver) {
    this.patrolEncounterResolver = patrolEncounterResolver;
  }

  aplicarDeteccao(encontro, contexto = {}) {
    encontro.transicionarPara(ESTADOS_ENCONTRO_NAVAL.JOGADOR_DETECTADO);
    const decisao = this.patrolEncounterResolver.decidirReacaoPatrulha(encontro.patrulha, {
      ...contexto,
      distancia: encontro.distancia
    });

    if (decisao.acao === 'ignorar') {
      encontro.transicionarPara(ESTADOS_ENCONTRO_NAVAL.JOGADOR_ESCAPOU);
      encontro.resultadoFinal = 'ignorado_pela_patrulha';
    } else if (decisao.acao === 'atacar') {
      encontro.transicionarPara(ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO);
    } else {
      // 'perseguir' ou 'investigar' iniciam perseguição com distâncias diferentes
      if (decisao.acao === 'investigar') {
        encontro.distancia = Math.max(encontro.distancia, 4);
      }
      encontro.transicionarPara(ESTADOS_ENCONTRO_NAVAL.PERSEGUICAO_INICIADA);
    }

    return {
      decisao,
      estadoAtual: encontro.estadoAtual,
      distancia: encontro.distancia
    };
  }
}
