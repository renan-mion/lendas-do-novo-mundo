import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StorageService, VERSAO_SCHEMA_SAVE } from '../src/services/persistence/StorageService.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';

describe('StorageService', () => {
  let storageMock;

  beforeEach(() => {
    const mapa = new Map();
    storageMock = {
      getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
      setItem: (k, v) => mapa.set(k, String(v)),
      removeItem: (k) => mapa.delete(k)
    };
  });

  it('deve salvar, carregar e remover dados versionados corretamente', () => {
    const bus = new EventBus();
    const onSalvo = vi.fn();
    const onCarregado = vi.fn();

    bus.on(EVENTOS_JOGO.SAVE_SALVO, onSalvo);
    bus.on(EVENTOS_JOGO.SAVE_CARREGADO, onCarregado);

    const service = new StorageService(bus, 'teste_save_key', storageMock);
    expect(service.existeSave()).toBe(false);

    const jogador = { nome: 'Rael', nivel: 3, berries: 12500 };
    service.salvar({ jogador });

    expect(service.existeSave()).toBe(true);
    expect(onSalvo).toHaveBeenCalledTimes(1);

    const recuperado = service.carregar();
    // O save é versionado e normalizado: os dados do jogador são preservados
    expect(recuperado.versaoMigradaDe).toBe(VERSAO_SCHEMA_SAVE);
    expect(recuperado.jogador).toMatchObject(jogador);
    expect(recuperado.jogador.rotaId).toBeUndefined();
    expect(recuperado.jogador.poderes).toEqual({
      akumaNoMi: { adquirida: false, frutaId: null },
      haki: { tipos: [] }
    });
    expect(onCarregado).toHaveBeenCalledTimes(1);

    service.remover();
    expect(service.existeSave()).toBe(false);
  });
});
