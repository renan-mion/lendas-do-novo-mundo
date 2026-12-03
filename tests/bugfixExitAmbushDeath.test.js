import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import { SceneManager, CHAVES_CENAS } from '../src/core/SceneManager.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { WorldEventManager } from '../src/systems/world-events/WorldEventManager.js';
import { WorldCombatController } from '../src/scenes/exploration/WorldCombatController.js';
import { EnemyFinisherManager } from '../src/systems/combat/EnemyFinisherManager.js';
import { EnemyLootManager } from '../src/systems/loot/EnemyLootManager.js';
import { InteractionManager } from '../src/world/interactions/InteractionManager.js';
import { GameHudController } from '../src/ui/panels/GameHudController.js';

function criarSceneMock(mapaDados, colisao, pos = { x: 60, y: 60 }) {
  const spriteJog = {
    x: pos.x * 32 + 16,
    y: pos.y * 32 + 16,
    angle: 0,
    alpha: 1,
    tint: null,
    setPosition(nx, ny) { this.x = nx; this.y = ny; return this; },
    setDepth() { return this; },
    setAngle(a) { this.angle = a; return this; },
    setAlpha(a) { this.alpha = a; return this; },
    setTint(t) { this.tint = t; return this; },
    clearTint() { this.tint = null; return this; }
  };

  return {
    mapaAtual: mapaDados,
    collisionManager: colisao,
    usaStreamingChunks: false,
    textureFactory: { gerarSpritesheetPersonagem: vi.fn() },
    cameraController: { definirZoom: vi.fn(), centralizarImediatamente: vi.fn() },
    playerController: {
      tileX: pos.x,
      tileY: pos.y,
      direcao: 'baixo',
      sprite: spriteJog,
      animations: {
        reproduzirCaminhada: vi.fn(),
        reproduzirRepouso: vi.fn(),
        reproduzirAtaque: (_s, cb) => cb?.()
      },
      definirBloqueioDialogo: vi.fn(),
      atualizarProfundidade: vi.fn(),
      sincronizarEstadoEAlvo: vi.fn()
    },
    input: { on: vi.fn(), off: vi.fn() },
    time: { delayedCall: (_ms, cb) => cb?.() },
    cameras: { main: { shake: vi.fn() } },
    add: {
      sprite: (x, y) => ({
        x,
        y,
        angle: 0,
        alpha: 1,
        setPosition(nx, ny) { this.x = nx; this.y = ny; return this; },
        setDepth() { return this; },
        setAlpha(a) { this.alpha = a; return this; },
        setAngle(a) { this.angle = a; return this; },
        destroy: vi.fn()
      }),
      rectangle: (x, y, w, h) => ({
        x,
        y,
        w,
        h,
        visible: true,
        setDepth() { return this; },
        setStrokeStyle() { return this; },
        setVisible(v) { this.visible = v; return this; },
        setPosition(nx, ny) { this.x = nx; this.y = ny; return this; },
        setDisplaySize(nw, nh) { this.w = nw; this.h = nh; return this; },
        destroy: vi.fn()
      }),
      text: (x, y, txt) => ({
        x,
        y,
        txt,
        visible: true,
        setOrigin() { return this; },
        setDepth() { return this; },
        setVisible(v) { this.visible = v; return this; },
        destroy: vi.fn()
      })
    },
    tweens: {
      add: ({ targets, x, y, onUpdate, onComplete }) => {
        const list = Array.isArray(targets) ? targets : [targets];
        for (const item of list) {
          if (typeof x === 'number') item.x = x;
          if (typeof y === 'number') item.y = y;
        }
        onUpdate?.();
        onComplete?.();
      }
    }
  };
}

describe('Correções Críticas — Saída de Interiores, Aparição dos Bandidos na Emboscada e Morte em 0 HP', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Sair de interior reinicia corretamente a ExplorationScene ativa voltando ao mundo aberto', () => {
    const bus = new EventBus();
    const restartSpy = vi.fn();
    const startSpy = vi.fn();
    const stopSpy = vi.fn();

    const phaserGameMock = {
      scene: {
        isActive: (key) => key === CHAVES_CENAS.EXPLORATION,
        getScene: (key) => (key === CHAVES_CENAS.EXPLORATION ? { scene: { restart: restartSpy } } : null),
        start: startSpy,
        stop: stopSpy
      }
    };

    const sceneMgr = new SceneManager(phaserGameMock, bus);
    sceneMgr.cenaAtual = CHAVES_CENAS.EXPLORATION;

    // Simula sair da casa para Vila Foosha (mesma cena ExplorationScene já ativa)
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const entCasa = foosha.entradas.find((e) => e.id === 'ent_foosha_casa_oeste');

    mapManager.transitionManager.executarEntrada(entCasa, foosha);
    const casa = mapManager.carregarMapa(entCasa.mapaDestino, { tipoInterior: 'casa' });

    bus.on(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, (payload) => {
      if (payload.destinoTipo === 'ilha') {
        sceneMgr.irPara(CHAVES_CENAS.EXPLORATION, {
          ilhaConfig: payload.ilhaConfig,
          pontoEntrada: payload.destinoCoord
        });
      }
    });

    const interaction = new InteractionManager(casa, { obterNpcEm: () => null }, playerService, bus, {
      entranceManager: mapManager.entranceManager,
      transitionManager: mapManager.transitionManager,
      worldState: mapManager.worldState
    });

    const alvoSaida = interaction.atualizarAlvoProximo(casa.portaSaida.x, casa.portaSaida.y, 'direita');
    expect(alvoSaida?.tipo).toBe('saida_interior');
    interaction.interagir();

    // SceneManager DEVE chamar scene.restart() na ExplorationScene ativa com foosha_village
    expect(restartSpy).toHaveBeenCalledTimes(1);
    expect(restartSpy).toHaveBeenCalledWith({
      ilhaConfig: { id: 'foosha_village' },
      pontoEntrada: { x: entCasa.coordOrigem.x, y: entCasa.coordOrigem.y }
    });
  });

  it('2. Bandidos aparecem imediatamente ao redor do jogador quando a emboscada/roubo é ativada e permanecem no combate', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(foosha);
    const sceneMock = criarSceneMock(foosha, colisao, { x: 60, y: 60 });

    const worldCombat = new WorldCombatController(sceneMock, {
      bus,
      playerService,
      enemyFinisherManager: new EnemyFinisherManager({ bus }),
      enemyLootManager: new EnemyLootManager({ bus, playerService })
    });

    const eventMgr = new WorldEventManager({ bus, playerService });
    const disparado = eventMgr.dispararEncontro(
      {
        ilhaId: 'foosha_village',
        mapaDados: foosha,
        jogadorX: 60,
        jogadorY: 60,
        regiaoDef: { id: 'reg_foosha_bosque_norte', tipo: 'floresta' },
        recompensaCapitao: 0,
        procurado: false
      },
      () => 0.01
    );

    // 1) Assim que a emboscada é ativada (antes mesmo de clicar em "Reagir"), TODOS os 3 bandidos aparecem no mapa!
    const apresentados = await worldCombat.apresentarGrupoEmboscada(disparado.encontro);
    expect(apresentados).toHaveLength(3);
    expect(worldCombat.overlay.spritesInimigos.size).toBe(3);

    // 2) Ao escolher "Reagir e enfrentar os assaltantes", o combate reutiliza exatamente esses 3 bandidos!
    await worldCombat.iniciarCombateNoMundo({
      tipoEncontro: 'bando_pirata',
      encontroDados: {
        encontroId: disparado.encontro.id,
        unidadesInimigas: disparado.encontro.unidadesInimigas
      }
    });
    expect(worldCombat.estaAtivo()).toBe(true);
    expect(worldCombat.overlay.spritesInimigos.size).toBe(3);
    for (const ini of worldCombat.engine.unidades.filter((u) => u.lado === 'inimigo')) {
      expect(worldCombat.overlay.spritesInimigos.get(ini.id)?.unidade).toBe(ini);
    }
  });

  it('3. Golpe letal que leva o jogador a 0 HP derruba o personagem, exibe tela obrigatória de Morte e aplica penalidade real ao ressurgir', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const jogador = playerService.obterEstado();
    jogador.hpMax = 26;
    jogador.hpAtual = 4;
    jogador.berries = 5000;

    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(foosha);
    const sceneMock = criarSceneMock(foosha, colisao, { x: 30, y: 30 });

    const worldCombat = new WorldCombatController(sceneMock, {
      bus,
      playerService,
      enemyFinisherManager: new EnemyFinisherManager({ bus }),
      enemyLootManager: new EnemyLootManager({ bus, playerService })
    });

    const appMock = {
      playerService,
      shipService: new ShipStateService(bus),
      crewSystem: new CrewManagementSystem(bus),
      questManager: new QuestManager(bus),
      reputationSystem: new ReputationAndWorldSystem(bus),
      sceneManager: { cenaAtual: CHAVES_CENAS.EXPLORATION, irPara: vi.fn() },
      obterCenaAtiva: (k) => (k === CHAVES_CENAS.EXPLORATION ? { worldCombat } : null),
      dataLoader: { cache: catalogos }
    };
    const hud = new GameHudController(appMock, bus);
    hud.iniciar();

    await worldCombat.iniciarCombateNoMundo({
      tipoEncontro: 'bando_pirata',
      encontroDados: {
        unidadesInimigas: [
          { id: 'ini_letal', nome: 'Líder Bandido', lado: 'inimigo', hpAtual: 26, hpMax: 26, defesa: 11, movimentoMax: 5, danoBase: 10 }
        ]
      }
    });

    // Posiciona bandido adjacente e executa turno inimigo letal (4 HP -> 0 HP)
    const ini = worldCombat.engine.unidades.find((u) => u.id === 'ini_letal');
    ini.x = 31;
    ini.y = 30;
    await worldCombat.encerrarTurnoJogador();

    // Personagem morreu: HP fica em 0 na engine e na HUD, sprite cai (angle 90), combate NÃO encerra silenciosamente!
    expect(playerService.obterEstado().hpAtual).toBe(0);
    expect(document.getElementById('hud-hp').textContent).toBe('0/26');
    expect(sceneMock.playerController.sprite.angle).toBe(90);
    expect(worldCombat.aguardandoDerrota).toBe(true);
    expect(worldCombat.estaAtivo()).toBe(true);

    // Modal obrigatório de Morte está visível e não pode ser fechado por Escape
    const modalDerrota = document.getElementById('modal-derrota-jogador');
    expect(modalDerrota.classList.contains('oculto')).toBe(false);
    expect(hud.menuNavigator.tentarCancelar()).toBe(false);

    // Jogador escolhe "Ser Resgatado na Vila" -> perde 20% dos Berries (1000), acorda em (60,60) com 50% HP (13/26)
    document.getElementById('btn-derrota-ressurgir-vila').click();
    expect(modalDerrota.classList.contains('oculto')).toBe(true);
    expect(worldCombat.estaAtivo()).toBe(false);
    expect(playerService.obterEstado().berries).toBe(4000);
    expect(playerService.obterEstado().hpAtual).toBe(13);
    expect(sceneMock.playerController.tileX).toBe(60);
    expect(sceneMock.playerController.tileY).toBe(60);
    expect(sceneMock.playerController.sprite.angle).toBe(0);

    hud.menuNavigator.destruir();
  });
});
