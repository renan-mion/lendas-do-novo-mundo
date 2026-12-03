/**
 * Eventos relacionados à rota do personagem (Pirata e rotas futuras).
 * Mantidos fora do EventBus global para que o sistema de rotas seja autocontido.
 */
export const EVENTOS_ROTA = Object.freeze({
  ROTA_DEFINIDA: 'rota:definida',
  ROTA_ALTERADA: 'rota:alterada',
  ROTA_RECUSADA: 'rota:recusada'
});

export function emitirRotaDefinida(bus, { rotaId, jogadorNome = null }) {
  bus?.emit(EVENTOS_ROTA.ROTA_DEFINIDA, { rotaId, jogadorNome });
}

export function emitirRotaAlterada(bus, { de, para, jogadorNome = null }) {
  bus?.emit(EVENTOS_ROTA.ROTA_ALTERADA, { de, para, jogadorNome });
}

export function emitirRotaRecusada(bus, { rotaId, motivo }) {
  bus?.emit(EVENTOS_ROTA.ROTA_RECUSADA, { rotaId, motivo });
}
