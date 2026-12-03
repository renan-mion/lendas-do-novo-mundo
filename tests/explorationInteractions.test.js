import { describe, it, expect, vi } from 'vitest';
import { MapLoader } from '../src/world/maps/MapLoader.js';
import { InteractionManager } from '../src/world/interactions/InteractionManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';

describe('InteractionManager e PlayerStateService', () => {
  it('deve detectar NPC à frente e executar diálogo com recuperação de HP', () => {
    const bus = new EventBus();
    const loader = new MapLoader();
    const mapa = loader.carregarMapaIlha({ id: 'foosha_village' });
    const playerService = new PlayerStateService(bus);
    playerService.obterEstado().hpAtual = 10;

    const npcMock = {
      obterNpcEm: (x, y) => mapa.npcs.find((n) => n.x === x && n.y === y) || null
    };

    const manager = new InteractionManager(mapa, npcMock, playerService, bus);
    // Makino está em (9, 13); jogador em (9, 14) olhando para cima
    const alvo = manager.atualizarAlvoProximo(55, 60, 'cima');
    expect(alvo?.tipo).toBe('npc');
    expect(alvo?.entidade.id).toBe('npc_makino');

    const dialogo = manager.interagir();
    expect(dialogo.titulo).toContain('Makino');

    const opcaoDescanso = dialogo.opcoes.find((o) => o.rotulo.includes('Descansar'));
    opcaoDescanso.executar();
    expect(playerService.obterEstado().hpAtual).toBe(15);
  });

  it('deve executar interação única de treino no Dojo e conceder XP apenas uma vez', () => {
    const bus = new EventBus();
    const loader = new MapLoader();
    const mapa = loader.carregarMapaIlha({ id: 'foosha_village' });
    const playerService = new PlayerStateService(bus);
    const npcMock = { obterNpcEm: () => null };

    const manager = new InteractionManager(mapa, npcMock, playerService, bus);
    // Dojo de Foosha fica em (18, 12)
    const alvo = manager.atualizarAlvoProximo(64, 58, 'cima');
    expect(alvo?.tipo).toBe('poi');
    expect(alvo?.entidade.tipo).toBe('dojo');

    const dialogo1 = manager.interagir();
    const opcaoTreino = dialogo1.opcoes.find((o) => o.unica);
    expect(opcaoTreino).toBeDefined();

    opcaoTreino.executar();
    // Dojo concede 45 de XP; o jogador padrão é Humano (+10% de experiência) = 50
    expect(playerService.obterEstado().xp).toBe(50);
    expect(playerService.obterEstado().energiaAtual).toBe(35);

    // Ao reabrir o diálogo do Dojo, a opção única não deve mais aparecer
    const dialogo2 = manager.interagir();
    expect(dialogo2.opcoes.some((o) => o.unica)).toBe(false);
  });

  it('deve emitir evento de combate ao desafiar a Base da Marinha como Pirata', () => {
    const bus = new EventBus();
    const combateSpy = vi.fn();
    bus.on(EVENTOS_JOGO.COMBATE_SOLICITADO, combateSpy);

    const loader = new MapLoader();
    const mapa = loader.carregarMapaIlha({ id: 'foosha_village' });
    const playerService = new PlayerStateService(bus);
    const npcMock = { obterNpcEm: () => null };

    const manager = new InteractionManager(mapa, npcMock, playerService, bus);
    // Base da Marinha em (14, 8)
    manager.atualizarAlvoProximo(60, 54, 'cima');
    const dialogo = manager.interagir();
    dialogo.opcoes[0].executar();

    expect(combateSpy).toHaveBeenCalledWith({
      tipoEncontro: 'patrulha_marinha',
      origem: 'poi_base_marinha'
    });
  });
});
