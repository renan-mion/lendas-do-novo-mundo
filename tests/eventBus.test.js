import { describe, it, expect, vi } from 'vitest';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';

describe('EventBus', () => {
  it('deve registrar ouvintes, emitir eventos com payload e remover assinatura', () => {
    const bus = new EventBus();
    const handler = vi.fn();

    const cancelar = bus.on(EVENTOS_JOGO.CENA_ALTERADA, handler);
    const totalExecutados = bus.emit(EVENTOS_JOGO.CENA_ALTERADA, { atual: 'MenuScene' });

    expect(totalExecutados).toBe(1);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ atual: 'MenuScene' });

    cancelar();
    bus.emit(EVENTOS_JOGO.CENA_ALTERADA, { atual: 'ExplorationScene' });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('deve executar ouvintes once apenas uma única vez', () => {
    const bus = new EventBus();
    const handler = vi.fn();

    bus.once(EVENTOS_JOGO.BOOT_CONCLUIDO, handler);
    bus.emit(EVENTOS_JOGO.BOOT_CONCLUIDO, { ok: true });
    bus.emit(EVENTOS_JOGO.BOOT_CONCLUIDO, { ok: true });

    expect(handler).toHaveBeenCalledTimes(1);
  });
});
