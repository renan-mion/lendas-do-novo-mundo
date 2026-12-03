/**
 * Catálogo documentado de eventos do sistema.
 * Centraliza os contratos de comunicação entre o motor Phaser,
 * serviços de domínio e camada de interface HTML/CSS.
 */
export const EVENTOS_JOGO = Object.freeze({
  BOOT_CONCLUIDO: 'sistema:boot_concluido',
  DADOS_CARREGADOS: 'sistema:dados_carregados',
  CENA_ALTERADA: 'cena:alterada',
  SAVE_SALVO: 'persistencia:salvo',
  SAVE_CARREGADO: 'persistencia:carregado',
  SAVE_REMOVIDO: 'persistencia:removido',
  ERRO_SISTEMA: 'sistema:erro',

  // Recursos Gráficos HD
  ASSETS_PRONTOS: 'assets:prontos',
  ASSET_AUSENTE: 'assets:ausente',

  // Criação, Progressão, Inventário, Tripulação, Missões e Reputação (Fase 7)
  PERSONAGEM_CRIADO: 'personagem:criado',
  JOGADOR_SUBIU_NIVEL: 'personagem:subiu_nivel',
  INVENTARIO_ATUALIZADO: 'inventario:atualizado',
  EQUIPAMENTO_ALTERADO: 'equipamento:alterado',
  APARENCIA_ATUALIZADA: 'personagem:aparencia_atualizada',
  TRIPULACAO_ATUALIZADA: 'tripulacao:atualizada',
  MISSAO_ATUALIZADA: 'missao:atualizada',
  MISSAO_CONCLUIDA: 'missao:concluida',
  REPUTACAO_ATUALIZADA: 'reputacao:atualizada',
  BOUNTY_ATUALIZADA: 'bounty:atualizada',
  CARTAZ_ATUALIZADO: 'bounty:cartaz_atualizado',
  BOUNTY_TRIPULANTE_ATUALIZADA: 'bounty:tripulante_atualizada',
  NOTORIEDADE_CONSULTADA: 'bounty:notoriedade_consultada',
  CONFIGURACOES_ATUALIZADAS: 'sistema:configuracoes_atualizadas',

  // Exploração Terrestre
  JOGADOR_MOVEU: 'exploracao:jogador_moveu',
  JOGADOR_ESTADO_ATUALIZADO: 'jogador:estado_atualizado',
  INTERACAO_DISPONIVEL: 'exploracao:interacao_disponivel',
  INTERACAO_EXECUTADA: 'exploracao:interacao_executada',
  DIALOGO_ABERTO: 'dialogo:aberto',
  DIALOGO_FECHADO: 'dialogo:fechado',
  TRANSICAO_MAPA_SOLICITADA: 'mapa:transicao_solicitada',
  ESTADO_MUNDO_ATUALIZADO: 'mundo:estado_atualizado',
  ILHA_CONQUISTADA: 'ilha:conquistada',
  CONTROLE_ILHA_ALTERADO: 'ilha:controle_alterado',
  MINI_CHEFE_ILHA_DERROTADO: 'ilha:mini_chefe_derrotado',
  REGIAO_ENTRADA: 'territorio:regiao_entrada',
  REGIAO_LIBERTADA: 'territorio:regiao_libertada',

  // Navegação Marítima
  NAVIO_MOVEU: 'navegacao:navio_moveu',
  NAVIO_ESTADO_ATUALIZADO: 'navegacao:navio_estado_atualizado',
  CLIMA_ALTERADO: 'navegacao:clima_alterado',
  TELEPORTE_NAVIO_SOLICITADO: 'navegacao:teleporte_solicitado',

  // Combate Tático
  COMBATE_SOLICITADO: 'combate:solicitado',
  COMBATE_ESTADO_ATUALIZADO: 'combate:estado_atualizado',
  COMBATE_ENCERRADO: 'combate:encerrado',

  LOG_REGISTRADO: 'ui:log_registrado'
});

/**
 * Barramento de eventos desacoplado com validação por convenção.
 */
export class EventBus {
  constructor() {
    this.ouvintes = new Map();
  }

  on(evento, callback, contexto = null) {
    if (!evento || typeof callback !== 'function') {
      throw new TypeError('EventBus.on requer um nome de evento válido e uma função callback.');
    }

    if (!this.ouvintes.has(evento)) {
      this.ouvintes.set(evento, new Set());
    }

    const registro = { callback, contexto };
    this.ouvintes.get(evento).add(registro);

    return () => this.off(evento, callback, contexto);
  }

  once(evento, callback, contexto = null) {
    const remover = this.on(
      evento,
      (payload) => {
        remover();
        callback.call(contexto, payload);
      },
      contexto
    );
    return remover;
  }

  off(evento, callback, contexto = null) {
    const grupo = this.ouvintes.get(evento);
    if (!grupo) return;

    for (const registro of grupo) {
      if (registro.callback === callback && registro.contexto === contexto) {
        grupo.delete(registro);
      }
    }

    if (grupo.size === 0) {
      this.ouvintes.delete(evento);
    }
  }

  emit(evento, payload = {}) {
    const grupo = this.ouvintes.get(evento);
    if (!grupo) return 0;

    let executados = 0;
    for (const registro of [...grupo]) {
      registro.callback.call(registro.contexto, payload);
      executados += 1;
    }
    return executados;
  }

  limpar(evento = null) {
    if (evento) {
      this.ouvintes.delete(evento);
    } else {
      this.ouvintes.clear();
    }
  }
}

export const eventBus = new EventBus();
