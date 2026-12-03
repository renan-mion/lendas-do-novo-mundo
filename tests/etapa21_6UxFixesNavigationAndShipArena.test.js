import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus } from '../src/core/EventBus.js';
import { WorldCombatOverlayRenderer } from '../src/rendering/combat/WorldCombatOverlayRenderer.js';
import { DECISOES_FINALIZACAO } from '../src/systems/combat/EnemyFinisherManager.js';
import { EnemyLootManager } from '../src/systems/loot/EnemyLootManager.js';
import { EnemyLootModalController } from '../src/ui/loot/EnemyLootModalController.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { InputManager, COMANDOS_ENTRADA } from '../src/input/InputManager.js';
import { ShipManager } from '../src/world/ships/ShipManager.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { ShipShopService } from '../src/world/ships/ShipShopService.js';
import { RouteAndPoseSystem } from '../src/systems/navigation/RouteAndPoseSystem.js';
import { CombatBoard, TERRENOS_COMBATE } from '../src/systems/combat/CombatBoard.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { CombatRenderer } from '../src/rendering/assets/CombatRenderer.js';
import itemsData from '../src/data/items/items_catalog.json';
import mundoData from '../src/data/world/mundo_one_piece.json';

function criarMockScenePhaser() {
  const criados = [];
  const makeDisplayObj = (tipo, extra = {}) => {
    const obj = {
      tipo,
      visivel: true,
      destruido: false,
      ...extra,
      setOrigin() { return this; },
      setDepth() { return this; },
      setStrokeStyle() { return this; },
      setAlpha() { return this; },
      setAngle() { return this; },
      setPosition() { return this; },
      setDisplaySize() { return this; },
      setVisible(v) { this.visivel = v; return this; },
      destroy() { this.destruido = true; }
    };
    criados.push(obj);
    return obj;
  };
  return {
    scale: { width: 960, height: 540 },
    criados,
    textures: { exists: () => false, addCanvas: () => {} },
    tweens: { add: vi.fn() },
    add: {
      rectangle: (x, y, w, h, c) => makeDisplayObj('rect', { x, y, w, h, c }),
      text: (x, y, text) => makeDisplayObj('text', { x, y, text }),
      sprite: (x, y, key) => makeDisplayObj('sprite', { x, y, key }),
      image: (x, y, key) => makeDisplayObj('image', { x, y, key })
    }
  };
}

describe('Etapa 21.6 — Correções de UX, Atalhos, Spawn Marítimo e Arena Própria de Navio', () => {
  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Exibe indicador "E" flutuante sobre inimigos caídos saqueáveis e oculta ao saquear', () => {
    const scene = criarMockScenePhaser();
    const overlay = new WorldCombatOverlayRenderer(scene, { gerarSpritesheetPersonagem: () => {} }, 32);

    const entrada = overlay.renderizarCorpoPersistente({
      uid: 'corpo_1',
      inimigoId: 'bandido_1',
      estadoFinal: DECISOES_FINALIZACAO.MATAR,
      x: 10,
      y: 12,
      saqueado: false,
      aparencia: {}
    });

    expect(entrada.iconeSaque.text).toBe('E');
    expect(entrada.iconeSaque.visivel).toBe(true);
    expect(entrada.badgeFundoSaque.visivel).toBe(true);
    expect(scene.tweens.add).toHaveBeenCalled();

    overlay.atualizarIndicadorCorpoSaqueado('corpo_1', true);
    expect(entrada.iconeSaque.visivel).toBe(false);
    expect(entrada.badgeFundoSaque.visivel).toBe(false);
  });

  it('2. Saque 100% sem mouse: [1..9] coleta cada item individualmente e [F] pega tudo', () => {
    const bus = new EventBus();
    const ps = new PlayerStateService(bus);
    const inv = new InventorySystem(itemsData.itens, bus);
    const lootMgr = new EnemyLootManager({ bus, playerService: ps, inventorySystem: inv });

    const corpo = lootMgr.registrarCorpoDerrotado({
      mapaId: 'foosha_village',
      combateId: 'teste_saque_teclado',
      inimigo: { id: 'pirata_1', nome: 'Pirata da Costa', x: 61, y: 60, faccao: 'pirata', categoriaInimigo: 'chefe_pirata' },
      estadoFinal: DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE,
      rng: () => 0.1
    });
    expect(corpo.berries).toBeGreaterThan(0);
    expect(corpo.itens.length).toBeGreaterThan(0);

    const modalCtrl = new EnemyLootModalController({ enemyLootManager: lootMgr }, bus);
    modalCtrl.iniciar();
    modalCtrl.abrir('foosha_village', corpo.uid);

    expect(document.getElementById('btn-saque-berries').textContent).toContain('[1]');
    expect(document.getElementById('btn-saque-pegar-tudo').textContent).toContain('[F]');

    const berriesAntes = ps.obterEstado().berries;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', bubbles: true }));
    expect(ps.obterEstado().berries).toBeGreaterThan(berriesAntes);
    expect(lootMgr.obterCorpoPorUid('foosha_village', corpo.uid).berries).toBe(0);
    expect(lootMgr.obterCorpoPorUid('foosha_village', corpo.uid).saqueado).toBe(false);

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', bubbles: true }));
    expect(lootMgr.obterCorpoPorUid('foosha_village', corpo.uid).saqueado).toBe(true);
    modalCtrl.fechar();
  });

  it('3. Atalhos de teclado dedicados para cada seção do jogo (I, C, B, P, J, G, M, K, Tab, O, F5, F8)', () => {
    const bus = new EventBus();
    const input = new InputManager({ bus });
    const recebidos = [];

    const pares = [
      ['KeyI', COMANDOS_ENTRADA.ABRIR_INVENTARIO],
      ['KeyC', COMANDOS_ENTRADA.ABRIR_FICHA],
      ['KeyB', COMANDOS_ENTRADA.ABRIR_MOCHILA],
      ['KeyP', COMANDOS_ENTRADA.ABRIR_TRIPULACAO],
      ['KeyJ', COMANDOS_ENTRADA.ABRIR_MISSOES],
      ['KeyG', COMANDOS_ENTRADA.ABRIR_PROVISOES],
      ['KeyM', COMANDOS_ENTRADA.ABRIR_MAPA],
      ['KeyK', COMANDOS_ENTRADA.ABRIR_REPUTACAO],
      ['Tab', COMANDOS_ENTRADA.ALTERNAR_CAMPANHA],
      ['KeyO', COMANDOS_ENTRADA.ABRIR_OPCOES],
      ['F5', COMANDOS_ENTRADA.SALVAR_RAPIDO],
      ['F8', COMANDOS_ENTRADA.CARREGAR_RAPIDO]
    ];

    for (const [, cmd] of pares) {
      input.onComando(cmd, () => recebidos.push(cmd));
    }

    for (const [code] of pares) {
      input.keyboard.handleKeyDown({ code, repeat: false, preventDefault: () => {} });
    }

    expect(recebidos).toEqual(pares.map(([, cmd]) => cmd));
  });

  it('4. Navio parte no East Blue (185, 22) ao escolher East Blue e preserva a região após compra no estaleiro', () => {
    const bus = new EventBus();
    const shipMgr = new ShipManager({ bus });
    const shipSvc = new ShipStateService(bus);
    const route = new RouteAndPoseSystem(mundoData);

    const navioPadrao = shipMgr.obterNavioJogador();
    expect(navioPadrao.posicao).toEqual({ x: 185, y: 22 });
    expect(route.identificarRegiao(navioPadrao.posicao.x, navioPadrao.posicao.y)).toBe('East Blue');

    const ps = new PlayerStateService(bus);
    ps.obterEstado().berries = 20000;
    shipSvc.atualizarPosicao(185, 22);
    const shop = new ShipShopService({
      shipManager: shipMgr,
      shipService: shipSvc,
      playerService: ps,
      bus
    });
    const resCompra = shop.comprarNavio('caravela_alvorada');
    expect(resCompra.ok).toBe(true);
    expect(shipSvc.obterEstado().posicao).toEqual({ x: 185, y: 22 });
    expect(route.identificarRegiao(shipSvc.obterEstado().posicao.x, shipSvc.obterEstado().posicao.y)).toBe('East Blue');
  });

  it('5. Arena de combate marítimo possui design próprio de navio (convés único e abordagem entre dois navios)', () => {
    const board = new CombatBoard(10, 10);

    board.gerarArena('fera_marinha', () => 0.9);
    expect(board.ehTipoNaval()).toBe(true);
    expect(board.obterTerreno(0, 0)).toBe(TERRENOS_COMBATE.AGUA);
    expect(board.obterTerreno(2, 5)).toBe(TERRENOS_COMBATE.CONVES);
    expect(board.obterTerreno(4, 4)).toBe(TERRENOS_COMBATE.MASTRO);
    expect(board.obterTerreno(3, 1)).toBe(TERRENOS_COMBATE.CANHAO);

    const engineFera = new TacticalCombatEngine(10, 10);
    engineFera.iniciarBatalha(new PlayerStateService().obterEstado(), 'fera_marinha', () => 0.9);
    expect(engineFera.unidades.some((u) => u.nome.includes('Rei dos Mares'))).toBe(true);

    board.gerarArena('abordagem_naval', () => 0.9);
    expect(board.obterTerreno(2, 5)).toBe(TERRENOS_COMBATE.CONVES);
    expect(board.obterTerreno(4, 5)).toBe(TERRENOS_COMBATE.PRANCHA);
    expect(board.obterTerreno(4, 2)).toBe(TERRENOS_COMBATE.AGUA);
    expect(board.obterTerreno(7, 5)).toBe(TERRENOS_COMBATE.CONVES);

    const scene = criarMockScenePhaser();
    const renderer = new CombatRenderer(
      scene,
      { gerarSpritesheetPersonagem: () => {} },
      {},
      42,
      { tipoEncontro: 'abordagem_naval', navioJogadorInfo: { nome: 'Going Merry', aparencia: { corCasco: '#78350f' } } }
    );
    renderer.renderizarTudo(board.grid, engineFera.unidades, [], 'mover');
    expect(scene.criados.some((o) => o.tipo === 'text' && String(o.text).includes('Going Merry'))).toBe(true);
  });
});
