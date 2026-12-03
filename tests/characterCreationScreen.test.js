import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { CharacterCreationScreenController } from '../src/ui/screens/CharacterCreationScreenController.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { RouteManager } from '../src/systems/progression/RouteManager.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';

describe('Tela de criação de personagem (Etapa 9)', () => {
  let catalogos;
  let app;
  let bus;
  let criado;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));

    bus = new EventBus();
    criado = vi.fn();
    bus.on(EVENTOS_JOGO.PERSONAGEM_CRIADO, criado);

    app = {
      dataLoader: { cache: catalogos },
      routeManager: new RouteManager(bus),
      abilityManager: null,
      playerService: new PlayerStateService(bus),
      shipService: { sincronizarComJogador: vi.fn() },
      reputationSystem: { inicializarParaFaccao: vi.fn() },
      questManager: { inicializarCampanha: vi.fn() },
      crewSystem: { definirEstado: vi.fn() },
      sceneManager: { irPara: vi.fn() }
    };
  });

  it('oferece apenas a rota Pirata e não oferece Akuma no Mi nem Haki', () => {
    const tela = new CharacterCreationScreenController(app, bus);
    tela.abrir();

    const opcoes = [...document.getElementById('criacao-rota').options].map((o) => o.value);
    expect(opcoes).toEqual(['pirate']);
    expect(document.getElementById('criacao-haki')).toBeNull();
    expect(document.getElementById('criacao-akuma')).toBeNull();
    expect(document.getElementById('criacao-resumo-status').textContent).toContain('Natação: Sim');
  });

  it('cria o personagem como Pirata, sem poderes, e inicia a exploração', () => {
    const tela = new CharacterCreationScreenController(app, bus);
    tela.abrir();
    document.getElementById('criacao-nome').value = 'Luffy Teste';
    tela.confirmarCriacao();

    const jogador = app.playerService.obterEstado();
    expect(jogador.nome).toBe('Luffy Teste');
    expect(jogador.rotaId).toBe('pirate');
    expect(jogador.faccao).toBe('pirata');
    expect(jogador.akumaNoMi).toBeNull();
    expect(jogador.haki).toEqual([]);
    expect(app.reputationSystem.inicializarParaFaccao).toHaveBeenCalledWith('pirata');
    expect(app.sceneManager.irPara).toHaveBeenCalledTimes(1);
    expect(criado).toHaveBeenCalledTimes(1);
  });
});
