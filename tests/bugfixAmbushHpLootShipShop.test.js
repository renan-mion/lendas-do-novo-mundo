import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { WorldEventManager } from '../src/systems/world-events/WorldEventManager.js';
import { EnemyFinisherManager, DECISOES_FINALIZACAO } from '../src/systems/combat/EnemyFinisherManager.js';
import { EnemyLootManager } from '../src/systems/loot/EnemyLootManager.js';
import { WorldCombatController } from '../src/scenes/exploration/WorldCombatController.js';
import { InteractionManager } from '../src/world/interactions/InteractionManager.js';
import { ShipManager } from '../src/world/ships/ShipManager.js';
import { ShipShopService } from '../src/world/ships/ShipShopService.js';
import { GameHudController } from '../src/ui/panels/GameHudController.js';
import { TIPOS_TILE } from '../src/world/tiles/TileCatalog.js';

function criarSceneMock(mapaDados, colisao) {
  const sprites = [];
  const textos = [];
  const rects = [];

  return {
    mapaAtual: mapaDados,
    collisionManager: colisao,
    textureFactory: { gerarSpritesheetPersonagem: vi.fn() },
    cameraController: {
      definirZoom: vi.fn(),
      centralizarImediatamente: vi.fn()
    },
    playerController: {
      tileX: 60,
      tileY: 60,
      direcao: 'baixo',
      sprite: {
        x: 60 * 32 + 16,
        y: 60 * 32 + 16,
        setDepth() { return this; }
      },
      animations: {
        reproduzirCaminhada: vi.fn(),
        reproduzirRepouso: vi.fn(),
        reproduzirAtaque: (_spr, cb) => cb?.()
      },
      definirBloqueioDialogo: vi.fn(),
      atualizarProfundidade: vi.fn(),
      sincronizarEstadoEAlvo: vi.fn()
    },
    input: { on: vi.fn(), off: vi.fn() },
    time: { delayedCall: (_ms, cb) => cb?.() },
    cameras: { main: { shake: vi.fn() } },
    add: {
      sprite: (x, y) => {
        const s = {
          x,
          y,
          angle: 0,
          alpha: 1,
          setPosition(nx, ny) { this.x = nx; this.y = ny; return this; },
          setDepth() { return this; },
          setAlpha(a) { this.alpha = a; return this; },
          setAngle(a) { this.angle = a; return this; },
          destroy: vi.fn()
        };
        sprites.push(s);
        return s;
      },
      rectangle: (x, y, w, h, cor, alpha) => {
        const r = {
          x,
          y,
          w,
          h,
          cor,
          alpha,
          visible: true,
          setDepth() { return this; },
          setStrokeStyle() { return this; },
          setVisible(v) { this.visible = v; return this; },
          setPosition(nx, ny) { this.x = nx; this.y = ny; return this; },
          setDisplaySize(nw, nh) { this.w = nw; this.h = nh; return this; },
          destroy: vi.fn()
        };
        rects.push(r);
        return r;
      },
      text: (x, y, txt) => {
        const t = {
          x,
          y,
          txt,
          visible: true,
          setOrigin() { return this; },
          setDepth() { return this; },
          setVisible(v) { this.visible = v; return this; },
          destroy: vi.fn()
        };
        textos.push(t);
        return t;
      }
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
    },
    _sprites: sprites,
    _textos: textos,
    _rects: rects
  };
}

describe('Correção de Bugs — Emboscadas, HP em Combate, Saque de Inimigos e Estaleiro Naval', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Emboscada posiciona todos os integrantes reais do grupo ao redor do jogador no mapa atual sem sobrescrever o combate', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(foosha);
    const sceneMock = criarSceneMock(foosha, colisao);

    const worldCombat = new WorldCombatController(sceneMock, {
      bus,
      playerService,
      enemyFinisherManager: new EnemyFinisherManager({ bus }),
      enemyLootManager: new EnemyLootManager({ bus, playerService })
    });

    const eventMgr = new WorldEventManager({ bus, playerService });
    let combatePayload = null;
    bus.on(EVENTOS_JOGO.COMBATE_SOLICITADO, (p) => {
      combatePayload = p;
    });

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

    expect(disparado).not.toBeNull();
    // Grupo real de bandidos da colina possui 3 integrantes
    expect(disparado.encontro.unidadesInimigas.length).toBe(3);

    const opcaoLutar = disparado.dialogo.opcoes.find((o) => o.iniciaCombate);
    expect(opcaoLutar).toBeDefined();
    opcaoLutar.executar();

    expect(combatePayload).not.toBeNull();
    expect(combatePayload.encontroDados.unidadesInimigas.length).toBe(3);

    // Inicia combate integrado no mesmo mapa e valida posicionamento de todos os 3 inimigos
    await worldCombat.iniciarCombateNoMundo({
      tipoEncontro: combatePayload.tipoEncontro,
      encontroDados: combatePayload.encontroDados
    });

    const inimigosAtivos = worldCombat.engine.unidades.filter((u) => u.lado === 'inimigo');
    expect(inimigosAtivos).toHaveLength(3);
    expect(worldCombat.overlay.spritesInimigos.size).toBe(3);

    const ocupadas = new Set(['60,60']);
    for (const ini of inimigosAtivos) {
      const k = `${ini.x},${ini.y}`;
      expect(ocupadas.has(k)).toBe(false);
      ocupadas.add(k);
      expect(colisao.podeMoverPara(ini.x, ini.y)).toBe(true);
      expect(foosha.camadas.terreno[ini.y][ini.x]).not.toBe(TIPOS_TILE.AGUA_PROFUNDA);
      // Sprite no overlay aponta para a MESMA instância da engine (sem desync!)
      expect(worldCombat.overlay.spritesInimigos.get(ini.id).unidade).toBe(ini);
    }
  });

  it('2. HP do jogador e dos inimigos diminui em tempo real, atualiza a HUD/barras e persiste após retornar à exploração', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const jogadorGlobal = playerService.obterEstado();
    jogadorGlobal.hpMax = 26;
    jogadorGlobal.hpAtual = 26;
    jogadorGlobal.defesa = 12;

    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(foosha);
    const sceneMock = criarSceneMock(foosha, colisao);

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
      sceneManager: { cenaAtual: 'ExplorationScene', irPara: vi.fn() },
      obterCenaAtiva: (k) => (k === 'ExplorationScene' ? { worldCombat } : null),
      dataLoader: { cache: catalogos }
    };

    const hud = new GameHudController(appMock, bus);
    hud.iniciar();

    expect(document.getElementById('hud-hp').textContent).toBe('26/26');

    await worldCombat.iniciarCombateNoMundo({
      tipoEncontro: 'bando_pirata',
      encontroDados: {
        unidadesInimigas: [
          { id: 'ini_hp_1', nome: 'Bandido Teste', lado: 'inimigo', hpAtual: 20, hpMax: 20, defesa: 10, movimentoMax: 5, danoBase: 8 }
        ]
      }
    });

    const ini = worldCombat.engine.unidades.find((u) => u.id === 'ini_hp_1');
    const regIni = worldCombat.overlay.spritesInimigos.get('ini_hp_1');
    // Coloca inimigo adjacente ao jogador para atacar e contra-atacar
    ini.x = 61;
    ini.y = 60;

    // 1) Jogador ataca inimigo -> HP do inimigo diminui e barra do inimigo encolhe imediatamente
    const largBarraAntes = regIni.fgHp.w;
    worldCombat.selecionarAcao('atacar');
    await worldCombat.executarCliqueCelula(61, 60);
    expect(ini.hpAtual).toBeLessThan(20);
    expect(regIni.fgHp.w).toBeLessThan(largBarraAntes);

    // 2) Turno do inimigo -> inimigo ataca jogador -> HP do jogador diminui no estado global E na HUD!
    await worldCombat.encerrarTurnoJogador();
    expect(worldCombat.engine.obterJogador().hpAtual).toBeLessThan(26);
    expect(playerService.obterEstado().hpAtual).toBe(worldCombat.engine.obterJogador().hpAtual);
    expect(document.getElementById('hud-hp').textContent).toBe(`${playerService.obterEstado().hpAtual}/26`);

    // 3) Jogador vence o combate -> dano recebido PERMANECE registrado na exploração!
    const hpAposAtaque = playerService.obterEstado().hpAtual;
    ini.hpAtual = 0;
    worldCombat.verificarEncerramento();
    await worldCombat.confirmarFinalizacao({ ini_hp_1: DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE });
    expect(playerService.obterEstado().hpAtual).toBe(hpAposAtaque);
    expect(playerService.obterEstado().hpAtual).toBeLessThan(26);

    hud.menuNavigator.destruir();
  });

  it('3. Sistema de saque funciona em inimigos mortos e inconscientes (Zzz...), transfere itens/Berries reais e bloqueia saque repetido', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const inventorySystem = new InventorySystem(catalogos.itens, bus);
    const lootManager = new EnemyLootManager({ bus, playerService, inventorySystem });

    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });

    const jogador = playerService.obterEstado();
    const berriesIniciais = jogador.berries;

    // Registra 1 inimigo MORTO e 1 inimigo INCONSCIENTE
    const corpoMorto = lootManager.registrarCorpoDerrotado({
      mapaId: 'foosha_village',
      combateId: 'cmb_loot_1',
      inimigo: { id: 'ini_morto', nome: 'Líder dos Bandidos', categoriaInimigo: 'chefe_bandido', x: 61, y: 60 },
      estadoFinal: DECISOES_FINALIZACAO.MATAR,
      rng: () => 0.1
    });

    const corpoInconsciente = lootManager.registrarCorpoDerrotado({
      mapaId: 'foosha_village',
      combateId: 'cmb_loot_1',
      inimigo: { id: 'ini_sono', nome: 'Bandido da Montanha', categoriaInimigo: 'bandido', x: 59, y: 60 },
      estadoFinal: DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE,
      rng: () => 0.1
    });

    expect(corpoMorto.berries).toBeGreaterThan(0);
    expect(corpoMorto.itens.length).toBeGreaterThan(0);
    expect(corpoInconsciente.berries).toBeGreaterThan(0);

    // InteractionManager detecta o corpo ao se aproximar e emite abertura da janela de saque ao pressionar E
    let saqueSolicitado = null;
    bus.on('ui:abrir_saque_inimigo', (p) => {
      saqueSolicitado = p;
    });
    const interaction = new InteractionManager(foosha, { obterNpcEm: () => null }, playerService, bus, {
      enemyLootManager: lootManager
    });
    const alvo = interaction.atualizarAlvoProximo(60, 60, 'direita');
    expect(alvo?.tipo).toBe('corpo_saque');
    expect(alvo?.rotuloCurto).toContain('Saquear');
    interaction.interagir();
    expect(saqueSolicitado).toEqual({ mapaId: 'foosha_village', uid: corpoMorto.uid });

    // Saqueia tudo do inimigo morto -> Berries e itens entram no inventário real do jogador
    const itensEsperados = corpoMorto.itens.map((i) => i.id);
    const berriesEsperados = corpoMorto.berries;
    const res1 = lootManager.saquearTudo('foosha_village', corpoMorto.uid);
    expect(res1.ok).toBe(true);
    expect(jogador.berries).toBe(berriesIniciais + berriesEsperados);
    for (const itemId of itensEsperados) {
      expect(jogador.inventario.some((i) => i.id === itemId && i.quantidade >= 1)).toBe(true);
    }

    // Corpo permanece no mapa, mas NÃO pode ser saqueado novamente!
    expect(lootManager.obterCorpoEm('foosha_village', 61, 60)).not.toBeNull();
    expect(lootManager.obterCorpoEm('foosha_village', 61, 60).saqueado).toBe(true);
    const berriesAposSaque = jogador.berries;
    const resRepetido = lootManager.saquearTudo('foosha_village', corpoMorto.uid);
    expect(resRepetido.ok).toBe(false);
    expect(jogador.berries).toBe(berriesAposSaque);

    // Também funciona para o inimigo inconsciente
    const resInconsciente = lootManager.saquearTudo('foosha_village', corpoInconsciente.uid);
    expect(resInconsciente.ok).toBe(true);
    expect(corpoInconsciente.saqueado).toBe(true);

    // Serialização / restauração preserva corpos saqueados e não saqueados
    const snap = lootManager.serializar();
    const lootMgr2 = new EnemyLootManager();
    lootMgr2.restaurar(snap);
    expect(lootMgr2.listarCorposNoMapa('foosha_village')).toHaveLength(2);
    expect(lootMgr2.obterCorpoPorUid('foosha_village', corpoMorto.uid).saqueado).toBe(true);
  });

  it('4. Estaleiro Naval lista corretamente embarcações do ShipRegistry, valida 8.000 Berries, deduz saldo e registra no sistema naval', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const shipService = new ShipStateService(bus);
    const shipManager = new ShipManager({ bus });
    const questManager = new QuestManager(bus);
    questManager.inicializarCampanha();
    shipManager.stateManager.resetarParaNovaCampanha();

    const shopService = new ShipShopService({
      shipManager,
      shipService,
      playerService,
      questManager,
      bus
    });

    const jogador = playerService.obterEstado();
    jogador.berries = 8000;

    // Lista de embarcações NÃO pode estar vazia (Bug corrigido: ShipRegistry.listar / listarTodos)
    const ofertas = shopService.listarOfertas(jogador);
    expect(ofertas.length).toBeGreaterThanOrEqual(3);
    expect(ofertas.map((o) => o.id)).toEqual(
      expect.arrayContaining(['barco_costeiro_vela', 'caravela_alvorada', 'bergantim_corsario'])
    );

    // Renderiza a interface real do Estaleiro Naval com 8.000 Berries
    const appMock = {
      playerService,
      shipService,
      shipManager,
      shipShopService: shopService,
      crewSystem: new CrewManagementSystem(bus),
      questManager,
      reputationSystem: new ReputationAndWorldSystem(bus),
      sceneManager: { cenaAtual: 'ExplorationScene', irPara: vi.fn() },
      obterCenaAtiva: () => null,
      dataLoader: { cache: catalogos }
    };
    const hud = new GameHudController(appMock, bus);
    hud.iniciar();
    hud.shipShopModal.abrir();

    const cards = document.querySelectorAll('#lista-navios-estaleiro .card-navio-estaleiro');
    expect(cards.length).toBeGreaterThanOrEqual(3);
    expect(document.getElementById('estaleiro-berries-atual').textContent).toContain('8.000');

    // Com 8.000 Berries: pode comprar Caravela Alvorada (6.500), mas NÃO Bergantim (14.000)
    expect(shopService.comprarNavio('bergantim_corsario').ok).toBe(false);
    expect(jogador.berries).toBe(8000);

    const resCompra = shopService.comprarNavio('caravela_alvorada');
    expect(resCompra.ok).toBe(true);
    expect(shipManager.possuiNavioAdquirido()).toBe(true);
    expect(shipManager.possuiModelo('caravela_alvorada')).toBe(true);
    expect(shipManager.obterNavioJogador().modeloId).toBe('caravela_alvorada');
    expect(shipService.obterEstado().modeloId).toBe('caravela_alvorada');
    expect(questManager.concluidas).toContain('mq_consiga_um_barco');
    // 8000 - 6500 + 800 (recompensa da missão Consiga um barco) = 2300
    expect(jogador.berries).toBe(2300);

    // Impede comprar novamente a mesma embarcação
    expect(shopService.comprarNavio('caravela_alvorada').ok).toBe(false);

    hud.menuNavigator.destruir();
  });
});
