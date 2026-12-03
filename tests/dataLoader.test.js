import { describe, it, expect, vi } from 'vitest';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';

describe('DataLoaderService', () => {
  it('deve carregar e validar todos os catálogos JSON do jogo', async () => {
    const bus = new EventBus();
    const listener = vi.fn();
    bus.on(EVENTOS_JOGO.DADOS_CARREGADOS, listener);

    const loader = new DataLoaderService(bus);
    const dados = await loader.carregarTodos();

    expect(dados.mundo.ilhas.length).toBeGreaterThanOrEqual(30);
    expect(dados.racasClasses.racas).toHaveLength(7);
    expect(dados.racasClasses.classes).toHaveLength(8);
    expect(dados.poderes.akuma_no_mi).toHaveLength(12);
    expect(dados.poderes.haki).toHaveLength(3);
    expect(dados.sprites.matriz_humanoide).toHaveLength(16);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
