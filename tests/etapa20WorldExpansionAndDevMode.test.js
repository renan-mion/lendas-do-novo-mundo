import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { WorldEventManager } from '../src/systems/world-events/WorldEventManager.js';
import { AmbushSpotResolver } from '../src/systems/world-events/AmbushSpotResolver.js';
import { AmbushEntranceAnimator } from '../src/rendering/effects/AmbushEntranceAnimator.js';
import { NPCManager } from '../src/entities/npc/NPCManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { HakiManager } from '../src/systems/haki/HakiManager.js';
import { DevilFruitManager } from '../src/systems/devil-fruits/DevilFruitManager.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { IslandRegistry } from '../src/world/islands/IslandRegistry.js';
import { IslandLoader } from '../src/world/islands/IslandLoader.js';
import { DevModeManager } from '../src/systems/dev/DevModeManager.js';
import { DevModePanelController } from '../src/ui/dev/DevModePanelController.js';
import { GameHudController } from '../src/ui/panels/GameHudController.js';

describe('Etapa 20 — Expansão do Mundo, Interiores Povoados, Emboscadas e Modo Desenvolvedor', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. HUD superior e Registro de Eventos possuem posicionamento independente sem sobreposição e categorização visual', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/main.css'), 'utf-8');
    // Verifica posicionamento separado do registro de bordo abaixo do cartão do capitão
    expect(css).toContain('top: calc(8.4rem + env(safe-area-inset-top, 0px))');

    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const appMock = {
      playerService,
      shipService: new ShipStateService(bus),
      crewSystem: new CrewManagementSystem(bus),
      questManager: new QuestManager(bus),
      reputationSystem: new ReputationAndWorldSystem(bus),
      sceneManager: { cenaAtual: 'ExplorationScene', irPara: vi.fn() },
      obterCenaAtiva: () => null,
      dataLoader: { cache: catalogos }
    };

    const hud = new GameHudController(appMock, bus);
    hud.iniciar();

    hud.registrarLog('⚔️ Emboscada detectada!');
    hud.registrarLog('🏆 MISSÃO CONCLUÍDA: Teste!');
    hud.registrarLog('✨ NOVO HAKI DESBLOQUEADO!');

    const items = [...document.querySelectorAll('#lista-log li')];
    expect(items[0].className).toBe('log-item-importante');
    expect(items[1].className).toBe('log-item-recompensa');
    expect(items[2].className).toBe('log-item-combate');

    // Recolher / expandir registro de eventos
    const painelLog = document.getElementById('painel-lateral-exploracao');
    document.getElementById('btn-toggle-log').click();
    expect(painelLog.classList.contains('recolhido')).toBe(true);
    document.getElementById('btn-toggle-log').click();
    expect(painelLog.classList.contains('recolhido')).toBe(false);
  });

  it('2. Expansão real dos mapas (120x120 até 400x400 tiles) com áreas exploráveis e caminhos alternativos', () => {
    const mapManager = new MapManager();
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });

    // Vila Foosha expandida de 28x28 para 120x120 tiles (14.400 tiles reais)
    expect(foosha.largura).toBe(120);
    expect(foosha.altura).toBe(120);
    expect(foosha.pontosInteresse.length).toBeGreaterThanOrEqual(8);

    // Ilhas geradas por categoria de tamanho respeitam as dimensões recuperadas (120..400)
    const ilhaGrande = mapManager.carregarMapa({
      id: 'alabasta_teste',
      nome: 'Alabasta',
      categoriaTamanho: 'ilha_grande',
      bioma: 'deserto'
    });
    expect(ilhaGrande.largura).toBe(280);
    expect(ilhaGrande.altura).toBe(280);

    const territorioLendario = mapManager.carregarMapa({
      id: 'raftel_teste',
      nome: 'Ilha Final',
      categoriaTamanho: 'territorio_lendario'
    });
    expect(territorioLendario.largura).toBe(400);
    expect(territorioLendario.altura).toBe(400);
  });

  it('3. Emboscadas com frequência reduzida, cooldown pós-combate, esconderijos reais e animação de entrada', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });

    const eventMgr = new WorldEventManager({ bus, playerService });

    // Intervalo mínimo reduz frequência: nos primeiros passos não dispara mesmo com rng=0
    const passo1 = eventMgr.avaliarPassoExploracao(
      { ilhaId: 'foosha_village', mapaDados: foosha, jogadorX: 60, jogadorY: 28 },
      () => 0.0,
      1000
    );
    expect(passo1).toBeNull();

    // Avança passos suficientes fora de cooldown e dispara emboscada a partir de cobertura
    eventMgr.cooldown.passosDesdeUltimo = 45;
    eventMgr.cooldown.distanciaPercorrida = 40;
    eventMgr.cooldown.ultimoTimestamp = 0;
    const disparado = eventMgr.avaliarPassoExploracao(
      {
        ilhaId: 'foosha_village',
        mapaDados: foosha,
        jogadorX: 60,
        jogadorY: 28,
        regiaoDef: { id: 'reg_foosha_bosque_norte', tipo: 'floresta', gruposInimigos: ['bandidos_montanha'] }
      },
      () => 0.001,
      50000
    );

    expect(disparado).not.toBeNull();
    expect(disparado.encontro.cobertura).toBeDefined();
    expect(['arbusto', 'vegetacao_densa', 'beco_construcao', 'atras_construcao', 'cobertura_geral']).toContain(
      disparado.encontro.cobertura.tipoCobertura
    );

    // Animação de entrada do inimigo executa tween suave sem teletransporte
    const sceneMock = {
      add: {
        sprite: () => ({
          x: 0,
          y: 0,
          setDepth() { return this; },
          setAlpha() { return this; },
          setY() {},
          destroy: vi.fn()
        }),
        text: () => ({
          setOrigin() { return this; },
          setDepth() { return this; },
          setPosition() {},
          destroy: vi.fn()
        })
      },
      tweens: {
        add: ({ onUpdate, onComplete }) => {
          onUpdate?.();
          onComplete?.();
        }
      }
    };
    const animator = new AmbushEntranceAnimator(sceneMock, { gerarSpritesheetPersonagem: vi.fn() });
    const animRes = await animator.reproduzirEntrada({
      origemTile: { x: 58, y: 26 },
      destinoTile: { x: 60, y: 28 },
      animacaoEntrada: 'salto_arbusto'
    });
    expect(animRes.reproduzida).toBe(true);

    // Cooldown pós-combate bloqueia encontro imediato ao sair de batalha
    eventMgr.registrarPosCombate(30000);
    const posCombate = eventMgr.avaliarPassoExploracao(
      { ilhaId: 'foosha_village', mapaDados: foosha, jogadorX: 60, jogadorY: 28 },
      () => 0.0,
      31000
    );
    expect(posCombate).toBeNull();
  });

  it('4. Interiores detalhados e povoados com múltiplos NPCs ativos e comportamentos', () => {
    const mapManager = new MapManager();
    const taverna = mapManager.carregarMapa('foosha_int_taverna', { tipoInterior: 'taverna' });
    const dojo = mapManager.carregarMapa('foosha_int_dojo', { tipoInterior: 'dojo' });
    const hospedaria = mapManager.carregarMapa('foosha_int_hospedaria', { tipoInterior: 'hospedaria' });

    expect(taverna.largura).toBe(18);
    expect(taverna.altura).toBe(14);
    expect(taverna.npcs.length).toBeGreaterThanOrEqual(4);
    expect(taverna.pontosInteresse.length).toBeGreaterThanOrEqual(3);

    expect(dojo.npcs.length).toBeGreaterThanOrEqual(3);
    expect(hospedaria.npcs.length).toBeGreaterThanOrEqual(2);

    // Verifica comportamento autônomo de circulação de NPC
    const colisao = new CollisionManager(taverna);
    const sceneMock = {
      add: {
        sprite: () => ({
          setDepth() { return this; },
          setFrame() {},
          setPosition() {},
          destroy: vi.fn()
        }),
        text: () => ({
          setOrigin() { return this; },
          setDepth() { return this; },
          setPosition() {},
          destroy: vi.fn()
        })
      },
      tweens: { add: vi.fn() }
    };
    const npcMgr = new NPCManager(sceneMock, { gerarSpritesheetPersonagem: vi.fn() }, colisao);
    npcMgr.criarNpcsDoMapa(taverna.npcs, 32);

    const garcom = npcMgr.npcs.find((n) => n.comportamento === 'circular_area');
    expect(garcom).toBeDefined();
    const xAntes = garcom.x;
    npcMgr.atualizarComportamentos(1500, { x: 1, y: 1 });
    expect(garcom.x).not.toBe(xAntes);
  });

  it('5. Modo Desenvolvedor completo: Haki, Akuma no Mi, Progressão, Teletransporte e Restauração de Estado', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const hakiManager = new HakiManager({ bus });
    const devilFruitManager = new DevilFruitManager({ bus });
    const inventorySystem = new InventorySystem(catalogos.itens, bus);
    const islandRegistry = new IslandRegistry(bus);
    const islandLoader = new IslandLoader(islandRegistry);
    islandLoader.carregarCatalogoPadrao();
    const mapManager = new MapManager({ bus, playerService });
    mapManager.carregarMapa({ id: 'foosha_village' });

    const transicaoSpy = vi.fn();
    bus.on(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, transicaoSpy);

    const appMock = {
      playerService,
      hakiManager,
      devilFruitManager,
      inventorySystem,
      islandRegistry,
      mapManager,
      worldEventManager: new WorldEventManager({ bus, playerService }),
      sceneManager: { cenaAtual: 'ExplorationScene' },
      obterCenaAtiva: () => null
    };

    const devMgr = new DevModeManager(appMock, bus);
    const devPanel = new DevModePanelController(devMgr, bus);
    devPanel.iniciar();

    // Ativa Modo Desenvolvedor e valida badge visual
    expect(devMgr.alternarModo(true)).toBe(true);
    expect(document.getElementById('badge-dev-mode-ativo').classList.contains('oculto')).toBe(false);

    const jogador = playerService.obterEstado();
    const nivelOriginal = jogador.nivel;
    expect(jogador.akumaNoMi).toBeNull();
    expect(jogador.haki).toEqual([]);

    // 1. Habilitar Haki do Armamento Nível 3
    const resHaki = devMgr.definirHaki('haki_armamento', true, 3);
    expect(resHaki.ok).toBe(true);
    expect(hakiManager.possuiHaki(jogador, 'haki_armamento')).toBe(true);
    expect(hakiManager.obterHakiJogador(jogador, 'haki_armamento').nivelDominio).toBe(3);

    // 2. Conceder e trocar Akuma no Mi
    const resFruta = devMgr.concederOuTrocarAkumaNoMi('mera_mera', 2);
    expect(resFruta.ok).toBe(true);
    expect(jogador.akumaNoMi.id).toBe('mera_mera');
    expect(jogador.podeNadar).toBe(false);

    // 3. Alterar nível, Berries e itens
    devMgr.aplicarProgressaoDev({ nivel: 15, berriesDelta: 50000, itemId: 'espada_cutelo' });
    expect(jogador.nivel).toBe(15);
    expect(jogador.berries).toBe(55000);
    expect(jogador.inventario.some((i) => i.id === 'espada_cutelo')).toBe(true);

    // 4. Teletransporte direto para interior e retorno à posição anterior
    const destinos = devMgr.listarDestinosTeletransporte();
    const intTaverna = destinos.find((d) => d.id === 'interior:taverna');
    expect(intTaverna).toBeDefined();
    devMgr.teletransportar(intTaverna.payload);
    expect(transicaoSpy).toHaveBeenCalledTimes(1);

    devMgr.retornarPosicaoAnterior();
    expect(transicaoSpy).toHaveBeenCalledTimes(2);

    // 5. Restaurar estado original do jogador sem corromper progressão normal
    const resRestaurar = devMgr.restaurarEstadoAnteriorJogador();
    expect(resRestaurar.ok).toBe(true);
    const jogadorRestaurado = playerService.obterEstado();
    expect(jogadorRestaurado.nivel).toBe(nivelOriginal);
    expect(jogadorRestaurado.akumaNoMi).toBeNull();
    expect(jogadorRestaurado.haki).toEqual([]);
  });
});
