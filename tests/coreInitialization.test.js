import { describe, it, expect, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    AUTO: 0,
    Scale: {
      FIT: 3,
      CENTER_BOTH: 1
    }
  }
}));

import { criarConfigPhaser, DIMENSOES_BASE } from '../src/core/GameConfig.js';
import { SceneManager, CHAVES_CENAS } from '../src/core/SceneManager.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';

describe('Inicialização dos Módulos Core', () => {
  it('deve gerar a configuração do Phaser com Pixel Art habilitado', () => {
    const config = criarConfigPhaser('phaser-container', []);
    expect(config.parent).toBe('phaser-container');
    expect(config.width).toBe(DIMENSOES_BASE.largura);
    expect(config.height).toBe(DIMENSOES_BASE.altura);
    expect(config.pixelArt).toBe(true);
    expect(config.roundPixels).toBe(true);
    expect(config.antialias).toBe(false);
  });

  it('deve gerenciar transição de cenas via SceneManager e notificar o EventBus', () => {
    const bus = new EventBus();
    const eventosRecebidos = [];
    bus.on(EVENTOS_JOGO.CENA_ALTERADA, (e) => eventosRecebidos.push(e));

    const gameMock = {
      scene: {
        isActive: () => true,
        stop: () => {},
        start: () => {}
      }
    };

    const manager = new SceneManager(gameMock, bus);
    manager.irPara(CHAVES_CENAS.BOOT);
    manager.irPara(CHAVES_CENAS.MENU, { origem: 'teste' });

    expect(manager.cenaAtual).toBe(CHAVES_CENAS.MENU);
    expect(eventosRecebidos).toHaveLength(2);
    expect(eventosRecebidos[1].anterior).toBe(CHAVES_CENAS.BOOT);
    expect(eventosRecebidos[1].atual).toBe(CHAVES_CENAS.MENU);
  });
});
