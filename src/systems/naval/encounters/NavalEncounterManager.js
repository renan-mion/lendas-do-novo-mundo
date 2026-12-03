import { NavalEncounterState, ESTADOS_ENCONTRO_NAVAL } from './NavalEncounterState.js';
import { NavalEncounterResolver } from './NavalEncounterResolver.js';
import { NavalPursuitManager } from './NavalPursuitManager.js';
import { EVENTOS_NAVIOS } from '../../../world/ships/ShipEvents.js';

/**
 * Gerencia o encontro naval ativo durante a navegação, coordenando detecção,
 * perseguição, fuga e transição para combate naval ou encerramento.
 */
export class NavalEncounterManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.patrolManager = opcoes.patrolManager;
    this.detectionManager = opcoes.detectionManager;
    this.pursuitManager = opcoes.pursuitManager || new NavalPursuitManager();
    this.encounterResolver =
      opcoes.encounterResolver ||
      new NavalEncounterResolver(this.patrolManager.encounterResolver);

    this.encontroAtivo = null;
    this.encontrosResolvidosIds = new Set();
  }

  obterEncontroAtivo() {
    return this.encontroAtivo;
  }

  iniciarEncontroComPatrulha(patrulha, distancia = 3, contexto = {}) {
    if (!patrulha) return null;
    const encontro = new NavalEncounterState(patrulha, distancia);
    this.encontroAtivo = encontro;

    const resultado = this.encounterResolver.aplicarDeteccao(encontro, contexto);
    this.emitirMudancaEstado(encontro, resultado.decisao.motivo);

    if (encontro.estadoAtual === ESTADOS_ENCONTRO_NAVAL.PERSEGUICAO_INICIADA) {
      this.bus?.emit(EVENTOS_NAVIOS.PERSEGUICAO_INICIADA, {
        encontro: encontro.toJSON(),
        motivo: resultado.decisao.motivo
      });
    } else if (encontro.estadoAtual === ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO) {
      this.bus?.emit(EVENTOS_NAVIOS.COMBATE_NAVAL_INICIADO, {
        encontro: encontro.toJSON()
      });
    } else if (encontro.estaEncerrado()) {
      this.encerrarEncontroAtual();
    }

    return encontro;
  }

  processarTurnoPerseguicao(navioJogador, opcoes = {}) {
    const encontro = this.encontroAtivo;
    if (!encontro || encontro.estadoAtual !== ESTADOS_ENCONTRO_NAVAL.PERSEGUICAO_INICIADA) {
      return { ok: false, motivo: 'Nenhuma perseguição ativa no momento.' };
    }

    const navioLiderInimigo = encontro.patrulha?.embarcacoes?.[0] || null;
    const res = this.pursuitManager.avancarTurnoPerseguicao(
      encontro,
      navioJogador,
      navioLiderInimigo,
      opcoes
    );

    if (res.escapou) {
      encontro.transicionarPara(ESTADOS_ENCONTRO_NAVAL.JOGADOR_ESCAPOU);
      encontro.resultadoFinal = 'jogador_escapou';
      this.emitirMudancaEstado(encontro, res.mensagem);
      this.bus?.emit(EVENTOS_NAVIOS.JOGADOR_ESCAPOU, { encontro: encontro.toJSON() });
      this.encerrarEncontroAtual();
      return { ok: true, ...res, estadoAtual: ESTADOS_ENCONTRO_NAVAL.JOGADOR_ESCAPOU };
    }

    if (res.alcancado || opcoes.enfrentarAgora) {
      encontro.transicionarPara(ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO);
      this.emitirMudancaEstado(encontro, res.mensagem);
      this.bus?.emit(EVENTOS_NAVIOS.COMBATE_NAVAL_INICIADO, { encontro: encontro.toJSON() });
      return { ok: true, ...res, estadoAtual: ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO };
    }

    return { ok: true, ...res, estadoAtual: encontro.estadoAtual };
  }

  forcarInicioCombate() {
    const encontro = this.encontroAtivo;
    if (!encontro) return null;
    if (encontro.estadoAtual !== ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO) {
      encontro.transicionarPara(ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO);
      this.emitirMudancaEstado(encontro, 'Posições de batalha assumidas!');
      this.bus?.emit(EVENTOS_NAVIOS.COMBATE_NAVAL_INICIADO, { encontro: encontro.toJSON() });
    }
    return encontro;
  }

  concluirComVitoria() {
    const encontro = this.encontroAtivo;
    if (!encontro) return null;
    if (encontro.estadoAtual !== ESTADOS_ENCONTRO_NAVAL.PATRULHA_DERROTADA) {
      encontro.transicionarPara(ESTADOS_ENCONTRO_NAVAL.PATRULHA_DERROTADA);
      encontro.resultadoFinal = 'patrulha_derrotada';
    }
    this.patrolManager?.marcarPatrulhaDerrotada(encontro.patrulha.id);
    this.encontrosResolvidosIds.add(encontro.patrulha.id);
    this.emitirMudancaEstado(encontro, `${encontro.patrulha.nome} foi derrotada!`);
    const snapshot = encontro.toJSON();
    this.encerrarEncontroAtual();
    return snapshot;
  }

  concluirComFuga() {
    const encontro = this.encontroAtivo;
    if (!encontro) return null;
    if (encontro.estadoAtual !== ESTADOS_ENCONTRO_NAVAL.JOGADOR_ESCAPOU) {
      encontro.transicionarPara(ESTADOS_ENCONTRO_NAVAL.JOGADOR_ESCAPOU);
      encontro.resultadoFinal = 'jogador_escapou';
    }
    this.emitirMudancaEstado(encontro, 'Você escapou do encontro naval!');
    this.bus?.emit(EVENTOS_NAVIOS.JOGADOR_ESCAPOU, { encontro: encontro.toJSON() });
    const snapshot = encontro.toJSON();
    this.encerrarEncontroAtual();
    return snapshot;
  }

  encerrarEncontroAtual() {
    this.encontroAtivo = null;
  }

  emitirMudancaEstado(encontro, mensagem = '') {
    this.bus?.emit(EVENTOS_NAVIOS.ENCONTRO_ESTADO_ALTERADO, {
      encontro: encontro.toJSON(),
      mensagem
    });
  }

  serializar() {
    return {
      encontrosResolvidosIds: [...this.encontrosResolvidosIds]
    };
  }

  restaurar(dados) {
    this.encontrosResolvidosIds = new Set(dados?.encontrosResolvidosIds || []);
    // Encontros temporários não são restaurados pela metade para evitar estados inconsistentes
    this.encontroAtivo = null;
  }
}
