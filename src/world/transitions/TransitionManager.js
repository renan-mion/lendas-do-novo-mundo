import { EVENTOS_JOGO } from '../../core/EventBus.js';

/**
 * Executa transições entre mapas exteriores, interiores e retornos,
 * validando condições, salvando coordenadas de retorno e emitindo eventos.
 */
export class TransitionManager {
  constructor(entranceManager, worldStateManager, playerService, bus = null) {
    this.entranceManager = entranceManager;
    this.worldStateManager = worldStateManager;
    this.playerService = playerService;
    this.bus = bus;
  }

  executarEntrada(entrada, mapaAtual) {
    if (!entrada) return { ok: false, motivo: 'Entrada inválida.' };

    const jogador = this.playerService.obterEstado();
    const check = this.entranceManager.validarCondicao(entrada, jogador);
    if (!check.permitido) {
      return { ok: false, motivo: check.motivo };
    }

    // Se estamos saindo de um mapa exterior para um interior, empilha posição exata de retorno
    if (!mapaAtual?.ehInterior && entrada.tipoInterior) {
      this.worldStateManager?.empilharPontoRetorno({
        mapaId: mapaAtual.id,
        x: entrada.coordOrigem.x,
        y: entrada.coordOrigem.y
      });
    }

    const payload = {
      entradaId: entrada.id,
      destinoTipo: entrada.tipoInterior ? 'interior' : 'ilha',
      mapaDestinoId: entrada.mapaDestino,
      tipoInterior: entrada.tipoInterior,
      nomeDestino: entrada.nomeDestino,
      destinoCoord: { ...entrada.coordDestino },
      efeitoTransicao: entrada.efeitoTransicao
    };

    this.bus?.emit(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, payload);
    return { ok: true, payload };
  }

  sairDeInterior(mapaInteriorAtual) {
    const retorno = this.worldStateManager?.desempilharPontoRetorno();
    const destinoId = retorno?.mapaId || 'foosha_village';
    const destinoCoord = retorno ? { x: retorno.x, y: retorno.y } : null;

    const payload = {
      origemInteriorId: mapaInteriorAtual?.id || null,
      destinoTipo: 'ilha',
      mapaDestinoId: destinoId,
      ilhaConfig: { id: destinoId },
      destinoCoord,
      efeitoTransicao: 'fade'
    };

    this.bus?.emit(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, payload);
    return { ok: true, payload };
  }
}
