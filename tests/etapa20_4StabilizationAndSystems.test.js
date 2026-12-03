import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import { CHAVES_CENAS } from '../src/core/SceneManager.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { MapRenderer } from '../src/world/maps/MapRenderer.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { CameraController } from '../src/rendering/camera/CameraController.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { InventorySystem, GRUPOS_INVENTARIO } from '../src/systems/inventory/InventorySystem.js';
import { EquipmentSystem } from '../src/systems/equipment/EquipmentSystem.js';
import { BountyManager } from '../src/systems/bounty/BountyManager.js';
import { WorldEventManager } from '../src/systems/world-events/WorldEventManager.js';
import { EnemyFinisherManager, DECISOES_FINALIZACAO } from '../src/systems/combat/EnemyFinisherManager.js';
import { EnemyLootManager } from '../src/systems/loot/EnemyLootManager.js';
import { WorldCombatController } from '../src/scenes/exploration/WorldCombatController.js';
import { InteractionManager } from '../src/world/interactions/InteractionManager.js';
import { ShipManager } from '../src/world/ships/ShipManager.js';
import { ShipShopService } from '../src/world/ships/ShipShopService.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { GameHudController } from '../src/ui/panels/GameHudController.js';
import { LendasGameApp as Game } from '../src/core/Game.js';
import { TIPOS_TILE } from '../src/world/tiles/TileCatalog.js';

function criarSceneRenderMock(mapaDados, colisao) {
  let imagensCriadas = 0;
  return {
    mapaAtual: mapaDados,
    collisionManager: colisao,
    textures: { exists: () => true },
    textureFactory: { gerarSpritesheetPersonagem: vi.fn(), gerarTilesetBioma: () => 'ts' },
    cameraController: { definirZoom: vi.fn(), centralizarImediatamente: vi.fn() },
    playerController: {
      tileX: 60,
      tileY: 60,
      direcao: 'baixo',
      sprite: { x: 60 * 32 + 16, y: 60 * 32 + 16, setDepth() { return this; } },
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
    cameras: { main: { shake: vi.fn(), width: 960, height: 540, worldView: { x: 0, y: 0, width: 640, height: 360, right: 640, bottom: 360 } } },
    add: {
      image: (x, y) => {
        imagensCriadas += 1;
        return {
          x,
          y,
          visible: true,
          setDepth() { return this; },
          setAlpha() { return this; },
          setDisplaySize() { return this; },
          setVisible(v) { this.visible = v; return this; },
          destroy: vi.fn()
        };
      },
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
        setScale() { return this; },
        setResolution() { return this; },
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
    },
    obterTotalImagens: () => imagensCriadas
  };
}

describe('Etapa 20.4 — Correção de Bugs, Interiores, Novo Jogo, Inventário, Menu e Destino Visual', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Interiores carregam completamente sem ReferenceError em MapRenderer.limpar() e câmera centraliza o cômodo', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });

    const casa = mapManager.carregarMapa('foosha_int_casa_oeste', { tipoInterior: 'casa' });
    const taverna = mapManager.carregarMapa('foosha_int_taverna', { tipoInterior: 'taverna' });
    expect(casa.ehInterior).toBe(true);
    expect(casa.camadas.terreno[0][0]).toBe(TIPOS_TILE.PAREDE_INTERIOR);
    expect(casa.camadas.terreno[2][2]).toBe(TIPOS_TILE.PISO_MADEIRA);

    const sceneMock = criarSceneRenderMock(casa, new CollisionManager(casa));
    const renderer = new MapRenderer(sceneMock, sceneMock.textureFactory);

    // Renderizar casa e depois taverna chama limpar() duas vezes — não pode lançar ReferenceError!
    expect(() => renderer.renderizar(casa)).not.toThrow();
    expect(sceneMock.obterTotalImagens()).toBeGreaterThan(casa.largura * casa.altura * 0.8);
    expect(document.querySelectorAll('#camada-rotulos-mundo .rotulo-local-hd').length).toBeGreaterThanOrEqual(1);

    expect(() => renderer.renderizar(taverna)).not.toThrow();
    expect(() => renderer.limpar()).not.toThrow();

    // CameraController enquadra interior pequeno com margens simétricas sem empurrar para o canto
    const camMock = {
      width: 960,
      height: 540,
      setZoom: vi.fn(),
      setRoundPixels: vi.fn(),
      setBounds: vi.fn(),
      centerOn: vi.fn(),
      startFollow: vi.fn()
    };
    const camCtrl = new CameraController(camMock, casa, { zoom: 1.65 });
    camCtrl.configurar({ x: 200, y: 200 });
    expect(camMock.setBounds).toHaveBeenCalled();
    const [bx, by] = camMock.setBounds.mock.calls[0];
    expect(bx).toBeLessThanOrEqual(0);
    expect(by).toBeLessThanOrEqual(0);
    expect(camMock.centerOn).toHaveBeenCalledWith(200, 200);
  });

  it('2. Destino dos inimigos destaca individualmente e globalmente ("Aplicar a todos") e aplica exatamente o selecionado', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const appMock = {
      playerService,
      shipService: new ShipStateService(bus),
      crewSystem: new CrewManagementSystem(bus),
      questManager: new QuestManager(bus),
      reputationSystem: new ReputationAndWorldSystem(bus),
      sceneManager: { cenaAtual: CHAVES_CENAS.EXPLORATION, irPara: vi.fn() },
      obterCenaAtiva: () => null,
      dataLoader: { cache: catalogos }
    };

    const hud = new GameHudController(appMock, bus);
    hud.iniciar();

    let decisoesConfirmadas = null;
    bus.emit('combate:finalizacao_solicitada', {
      combateId: 'cmb_dest_1',
      inimigosDerrotados: [
        { id: 'ini_1', nome: 'Bandido A' },
        { id: 'ini_2', nome: 'Bandido B' }
      ],
      confirmarDecisoes: (dec) => {
        decisoesConfirmadas = dec;
      }
    });

    // Seleção individual: clica em "Matar" para ini_1 e "Deixar Fugir" para ini_2
    document.querySelector('[data-finisher-ini="ini_1"][data-finisher-val="matar"]').click();
    document.querySelector('[data-finisher-ini="ini_2"][data-finisher-val="deixar_fugir"]').click();

    const btnIni1Matar = document.querySelector('[data-finisher-ini="ini_1"][data-finisher-val="matar"]');
    const btnIni1Inc = document.querySelector('[data-finisher-ini="ini_1"][data-finisher-val="deixar_inconsciente"]');
    const btnIni2Fugir = document.querySelector('[data-finisher-ini="ini_2"][data-finisher-val="deixar_fugir"]');

    expect(btnIni1Matar.classList.contains('btn-finisher-selecionada')).toBe(true);
    expect(btnIni1Matar.getAttribute('aria-pressed')).toBe('true');
    expect(btnIni1Inc.classList.contains('btn-finisher-selecionada')).toBe(false);
    expect(btnIni2Fugir.classList.contains('btn-finisher-selecionada')).toBe(true);

    // Usar "Aplicar a todos: Matar" destaca todos os inimigos E o botão global
    document.querySelector('[data-finisher-todos="matar"]').click();
    expect(document.querySelector('[data-finisher-todos="matar"]').classList.contains('btn-finisher-selecionada')).toBe(true);
    expect(document.querySelector('[data-finisher-ini="ini_1"][data-finisher-val="matar"]').classList.contains('btn-finisher-selecionada')).toBe(true);
    expect(document.querySelector('[data-finisher-ini="ini_2"][data-finisher-val="matar"]').classList.contains('btn-finisher-selecionada')).toBe(true);

    // Ajusta ini_2 de volta para inconsciente antes de confirmar
    document.querySelector('[data-finisher-ini="ini_2"][data-finisher-val="deixar_inconsciente"]').click();
    document.getElementById('btn-confirmar-finalizacao').click();

    expect(decisoesConfirmadas).toEqual({
      ini_1: DECISOES_FINALIZACAO.MATAR,
      ini_2: DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE
    });

    hud.menuNavigator.destruir();
  });

  it('3. Saque: indicador [E] só aparece enquanto o corpo puder ser saqueado e desaparece após pilhar', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const inventorySystem = new InventorySystem(catalogos.itens, bus);
    const lootMgr = new EnemyLootManager({ bus, playerService, inventorySystem });
    const foosha = new MapManager({ bus, playerService }).carregarMapa({ id: 'foosha_village' });

    const corpo = lootMgr.registrarCorpoDerrotado({
      mapaId: 'foosha_village',
      combateId: 'cmb_204',
      inimigo: { id: 'ini_1', nome: 'Líder Bandido', categoriaInimigo: 'chefe_bandido', x: 61, y: 60 },
      estadoFinal: DECISOES_FINALIZACAO.MATAR,
      rng: () => 0.05
    });

    const interaction = new InteractionManager(foosha, { obterNpcEm: () => null }, playerService, bus, {
      enemyLootManager: lootMgr
    });

    // Longe do corpo -> nenhum indicador
    expect(interaction.atualizarAlvoProximo(50, 50, 'direita')).toBeNull();

    // Perto do corpo não saqueado -> indicador [E] aparece
    const alvoAntes = interaction.atualizarAlvoProximo(60, 60, 'direita');
    expect(alvoAntes?.tipo).toBe('corpo_saque');
    expect(alvoAntes?.rotuloCurto).toContain('[E]');

    // Após saquear -> corpo permanece no mapa, mas indicador [E] NÃO aparece mais
    expect(lootMgr.saquearTudo('foosha_village', corpo.uid).ok).toBe(true);
    expect(lootMgr.obterCorpoEm('foosha_village', 61, 60)).not.toBeNull();
    const alvoDepois = interaction.atualizarAlvoProximo(60, 60, 'direita');
    expect(alvoDepois?.tipo).not.toBe('corpo_saque');
  });

  it('4. Inventário funcional: categorias, uso de consumível com efeito real, bloqueio de item inexistente e persistência em save', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const inventorySystem = new InventorySystem(catalogos.itens, bus);
    const equipmentSystem = new EquipmentSystem(inventorySystem, bus);
    const lootMgr = new EnemyLootManager({ bus, playerService, inventorySystem });

    const jogador = playerService.obterEstado();
    jogador.hpMax = 30;
    jogador.hpAtual = 10;

    // Adiciona item por saque + compra/coleta
    const corpo = lootMgr.registrarCorpoDerrotado({
      mapaId: 'foosha_village',
      combateId: 'cmb_inv',
      inimigo: { id: 'ini_inv', nome: 'Líder Bandido', categoriaInimigo: 'chefe_bandido', x: 61, y: 60 },
      estadoFinal: DECISOES_FINALIZACAO.MATAR,
      rng: () => 0.1
    });
    lootMgr.saquearTudo('foosha_village', corpo.uid);
    inventorySystem.adicionarItem(jogador, 'carne_assada', 1);
    inventorySystem.adicionarItem(jogador, 'madeira_adam', 2);

    const appMock = {
      playerService,
      inventorySystem,
      equipmentSystem,
      shipService: new ShipStateService(bus),
      crewSystem: new CrewManagementSystem(bus),
      questManager: new QuestManager(bus),
      reputationSystem: new ReputationAndWorldSystem(bus),
      sceneManager: { cenaAtual: CHAVES_CENAS.EXPLORATION, irPara: vi.fn() },
      obterCenaAtiva: () => null,
      dataLoader: { cache: catalogos }
    };
    const hud = new GameHudController(appMock, bus);
    hud.iniciar();

    // Abre inventário, verifica categorias e utiliza consumível
    hud.inventoryModal.abrir();
    expect(hud.inventoryModal.estaAberto()).toBe(true);
    expect(inventorySystem.listarPorCategoria(jogador, GRUPOS_INVENTARIO.CONSUMIVEIS).length).toBeGreaterThanOrEqual(1);
    expect(inventorySystem.listarPorCategoria(jogador, GRUPOS_INVENTARIO.MATERIAIS).length).toBeGreaterThanOrEqual(1);

    const qtdCarneAntes = jogador.inventario.find((i) => i.id === 'carne_assada').quantidade;
    const resUsar = inventorySystem.usarConsumivel(jogador, 'carne_assada');
    expect(resUsar.ok).toBe(true);
    expect(jogador.hpAtual).toBe(28); // 10 + 18 HP
    const carneRestante = jogador.inventario.find((i) => i.id === 'carne_assada')?.quantidade || 0;
    expect(carneRestante).toBe(qtdCarneAntes - 1);

    // Impede usar item inexistente
    expect(inventorySystem.usarConsumivel(jogador, 'pocao_ficticia').ok).toBe(false);

    // Salva e carrega preservando o inventário
    const mem = new Map();
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k)
    });
    storage.salvar({ cenaAtual: CHAVES_CENAS.EXPLORATION, jogador: playerService.obterEstado() });
    const restaurado = storage.carregar();
    expect(restaurado.jogador.inventario.some((i) => i.id === 'madeira_adam' && i.quantidade === 2)).toBe(true);

    hud.inventoryModal.fechar();
    expect(hud.inventoryModal.estaAberto()).toBe(false);
    hud.menuNavigator.destruir();
  });

  it('5. Menu Principal possui botão funcional para fechar e retornar à partida sem perder estado nem duplicar eventos', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const jogador = playerService.obterEstado();
    jogador.hpAtual = 17;
    jogador.posicaoIlha = { x: 63, y: 58 };

    const appMock = {
      playerService,
      shipService: new ShipStateService(bus),
      crewSystem: new CrewManagementSystem(bus),
      questManager: new QuestManager(bus),
      reputationSystem: new ReputationAndWorldSystem(bus),
      sceneManager: { cenaAtual: CHAVES_CENAS.EXPLORATION, irPara: vi.fn() },
      obterCenaAtiva: () => null,
      dataLoader: { cache: catalogos }
    };
    const hud = new GameHudController(appMock, bus);
    hud.iniciar();

    // Abre e fecha repetidamente pelo botão de fechar
    for (let i = 0; i < 3; i++) {
      await hud.mainMenu.abrir();
      const btnFechar = document.getElementById('btn-menu-fechar');
      expect(btnFechar.classList.contains('oculto')).toBe(false);
      expect(btnFechar.disabled).toBe(false);
      btnFechar.click();
      expect(document.getElementById('tela-menu-inicial').classList.contains('oculto')).toBe(true);
      expect(hud.menuNavigator.estaAtivo()).toBe(false);
    }

    // Estado da partida permanece intacto
    expect(playerService.obterEstado().hpAtual).toBe(17);
    expect(playerService.obterEstado().posicaoIlha).toEqual({ x: 63, y: 58 });
    hud.menuNavigator.destruir();
  });

  it('6. Novo Jogo consecutivo sem recarregar a página limpa estado anterior (corpos, mundo, missões, navios) e reinicia limpo', () => {
    const game = new Game();
    const irParaSpy = vi.fn();
    game.sceneManager = { cenaAtual: CHAVES_CENAS.EXPLORATION, irPara: irParaSpy };
    game.obterCenaAtiva = () => null;

    // Simula sujeira de uma partida anterior
    game.mapManager.worldState.marcarObjetoColetado('foosha_village', 'poi_foosha_bau_costa');
    game.enemyLootManager.registrarCorpoDerrotado({
      mapaId: 'foosha_village',
      combateId: 'cmb_antigo',
      inimigo: { id: 'ini_old', nome: 'Bandido Antigo', x: 61, y: 60 },
      estadoFinal: DECISOES_FINALIZACAO.MATAR
    });
    game.shipManager.adquirirNavio('barco_costeiro_vela');
    game.questManager.inicializarCampanha();
    game.questManager.concluirMissao('mq_consiga_um_barco', game.playerService, null, null);

    // Inicia Nova Partida #1 e depois Nova Partida #2 consecutivamente
    for (const nomeCapitao of ['Rael 1', 'Rael 2']) {
      const ok = game.reiniciarNovaCampanha({
        nome: nomeCapitao,
        faccao: 'pirata',
        rotaId: 'pirate',
        ilhaAtualId: 'foosha_village',
        posicaoIlha: { x: 60, y: 60 },
        hpMax: 26,
        hpAtual: 26,
        energiaMax: 45,
        energiaAtual: 45,
        berries: 5000,
        inventario: []
      });
      expect(ok).toBe(true);
      expect(game.playerService.obterEstado().nome).toBe(nomeCapitao);
      expect(game.mapManager.worldState.foiObjetoColetado('foosha_village', 'poi_foosha_bau_costa')).toBe(false);
      expect(game.enemyLootManager.listarCorposNoMapa('foosha_village')).toHaveLength(0);
      expect(game.shipManager.possuiNavioAdquirido()).toBe(false);
      expect(game.questManager.concluidas).toEqual([]);
      expect(game.questManager.ativas.some((m) => m.id === 'mq_consiga_um_barco')).toBe(true);
      expect(game.questManager.ativas.some((m) => m.id === 'mq_recrute_companheiros')).toBe(true);
    }

    expect(irParaSpy).toHaveBeenCalledTimes(2);
    expect(irParaSpy).toHaveBeenLastCalledWith(CHAVES_CENAS.EXPLORATION, {
      ilhaConfig: { id: 'foosha_village' },
      pontoEntrada: null
    });
  });
});
