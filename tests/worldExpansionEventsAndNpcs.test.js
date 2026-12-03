import { describe, it, expect, beforeEach } from 'vitest';
import { WorldNPCManager } from '../src/world/npcs/NPCManager.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { POIRegistry } from '../src/world/poi/POIRegistry.js';
import { WorldEventManager } from '../src/systems/world-events/WorldEventManager.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { InteractionManager } from '../src/world/interactions/InteractionManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { EquipmentSystem } from '../src/systems/equipment/EquipmentSystem.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import itemsData from '../src/data/items/items_catalog.json';

describe('Etapa 13 — Expansão dos Mapas, NPCs, Missões e Eventos Terrestres', () => {
  let bus;
  let playerService;
  let mapManager;
  let questManager;
  let worldNpcManager;
  let inventorySystem;
  let equipmentSystem;

  beforeEach(() => {
    bus = new EventBus();
    playerService = new PlayerStateService(bus);
    mapManager = new MapManager({ bus, playerService });
    questManager = new QuestManager(bus);
    worldNpcManager = new WorldNPCManager({ questManager, playerService });
    inventorySystem = new InventorySystem(itemsData.itens, bus);
    equipmentSystem = new EquipmentSystem(inventorySystem, bus);
  });

  it('deve carregar NPCs espalhados pela ilha, persistir estados/relações e liberar NPCs pós-conquista', () => {
    const mapaFoosha = mapManager.carregarMapa('foosha_village');

    // Antes da conquista: Velho Tomás e Lina Cartógrafa estão ativos; Kaio Vigia exige conquista
    const npcsAntes = worldNpcManager.resolverNpcsParaMapa(mapaFoosha, {
      ilhaConquistada: false,
      nivelJogador: 1
    });
    expect(npcsAntes.some((n) => n.id === 'npc_foosha_pescador_tomas')).toBe(true);
    expect(npcsAntes.some((n) => n.id === 'npc_foosha_exploradora_lina')).toBe(true);
    expect(npcsAntes.some((n) => n.id === 'npc_foosha_rebelde_kaio')).toBe(false);

    // Após conquista da ilha: Kaio Vigia passa a ficar disponível
    const npcsPosConquista = worldNpcManager.resolverNpcsParaMapa(mapaFoosha, {
      ilhaConquistada: true,
      nivelJogador: 6
    });
    expect(npcsPosConquista.some((n) => n.id === 'npc_foosha_rebelde_kaio')).toBe(true);

    // Interação atualiza relacionamento e persiste no save
    const tomas = npcsAntes.find((n) => n.id === 'npc_foosha_pescador_tomas');
    worldNpcManager.interactionService.criarDialogoInteracao(tomas, { ilhaConquistada: false });
    const snapshot = worldNpcManager.serializar();

    const novoNpcMgr = new WorldNPCManager({ questManager, playerService });
    novoNpcMgr.restaurar(snapshot);
    const stRestaurado = novoNpcMgr.stateManager.estados.get('npc_foosha_pescador_tomas');
    expect(stRestaurado.interacoesRealizadas).toBe(1);
    expect(stRestaurado.relacaoJogador).toBe(12);
  });

  it('deve permitir que NPCs ofereçam missões secundárias configuradas por dados e concluí-las via POIs', () => {
    const mapaFoosha = mapManager.carregarMapa('foosha_village');
    const npcs = worldNpcManager.resolverNpcsParaMapa(mapaFoosha, { ilhaConquistada: false });
    const lina = npcs.find((n) => n.id === 'npc_foosha_exploradora_lina');

    const dialogoLina = worldNpcManager.interactionService.criarDialogoInteracao(lina, {
      ilhaConquistada: false
    });
    const opcaoMissao = dialogoLina.opcoes.find((o) => o.rotulo.includes('Segredos da Caverna Costeira'));
    expect(opcaoMissao).toBeDefined();

    // Jogador aceita a missão pelo diálogo do NPC
    opcaoMissao.executar();
    expect(questManager.ativas.some((m) => m.id === 'sq_foosha_mapa_caverna')).toBe(true);

    // Jogador entra na caverna e coleta o baú antigo -> completa objetivo poi_coletado
    const intCaverna = mapManager.carregarMapa('foosha_int_caverna', { tipoInterior: 'caverna' });
    const bauCaverna = intCaverna.pontosInteresse.find((p) => p.id === 'foosha_int_caverna:obj_bau_caverna');
    const interaction = new InteractionManager(intCaverna, { obterNpcEm: () => null }, playerService, bus, {
      worldState: mapManager.worldState,
      inventorySystem
    });
    interaction.atualizarAlvoProximo(bauCaverna.x, bauCaverna.y, 'cima');
    const dialogoBau = interaction.interagir();
    dialogoBau.opcoes[0].executar();

    questManager.avaliarProgresso(
      { poiColetadoId: 'foosha_int_caverna:obj_bau_caverna', nivelJogador: 1 },
      playerService,
      inventorySystem,
      null
    );
    expect(questManager.concluidas).toContain('sq_foosha_mapa_caverna');
  });

  it('deve registrar pontos de interesse da ilha e manter estado coletado após sair e retornar', () => {
    const poiRegistry = new POIRegistry(mapManager.worldState);
    const mapaFoosha = mapManager.carregarMapa('foosha_village');
    poiRegistry.registrarMapa(mapaFoosha);

    const poisPorto = poiRegistry.listarPorRegiao('foosha_village', 'reg_foosha_porto');
    expect(poisPorto.some((p) => p.id === 'poi_foosha_bau_costa')).toBe(true);

    // Coleta o baú enterrado na praia
    const bauPraia = mapaFoosha.pontosInteresse.find((p) => p.id === 'poi_foosha_bau_costa');
    const interaction = new InteractionManager(mapaFoosha, { obterNpcEm: () => null }, playerService, bus, {
      worldState: mapManager.worldState,
      inventorySystem
    });
    interaction.atualizarAlvoProximo(bauPraia.x, bauPraia.y, 'cima');
    interaction.interagir().opcoes[0].executar();

    // Descarrega o mapa e recarrega novamente: baú permanece coletado
    mapManager.descarregarMapa('foosha_village');
    const mapaRecarregado = mapManager.carregarMapa('foosha_village');
    const bauRecarregado = mapaRecarregado.pontosInteresse.find((p) => p.id === 'poi_foosha_bau_costa');
    expect(bauRecarregado.coletado).toBe(true);
    expect(poiRegistry.listarPorIlha('foosha_village').find((p) => p.id === 'poi_foosha_bau_costa').coletado).toBe(true);
  });

  it('deve disparar emboscadas e roubos terrestres respeitando cooldowns, interiores seguros e limites de perda', () => {
    const eventMgr = new WorldEventManager({ bus, playerService, inventorySystem });
    const jogador = playerService.obterEstado();
    jogador.berries = 2000;

    // Equipa uma espada e adiciona item essencial + consumível para testar proteção no roubo
    inventorySystem.adicionarItem(jogador, 'espada_cutelo', 1);
    equipmentSystem.equipar(jogador, 'espada_cutelo');
    inventorySystem.adicionarItem(jogador, 'bussola_log_pose', 1);
    inventorySystem.adicionarItem(jogador, 'carne_assada', 2);

    const regiaoCaverna = { id: 'reg_foosha_caverna', tipo: 'caverna', nome: 'Caverna Costeira' };
    const regiaoVila = { id: 'reg_foosha_vila', tipo: 'vila', nome: 'Vila Central' };

    // 1. Nunca dispara dentro de interiores ou na vila segura
    expect(
      eventMgr.avaliarPassoExploracao(
        { ilhaId: 'foosha_village', ehInterior: true, regiaoDef: regiaoCaverna },
        () => 0.001,
        10000
      )
    ).toBeNull();

    expect(
      eventMgr.avaliarPassoExploracao(
        { ilhaId: 'foosha_village', ehInterior: false, regiaoDef: regiaoVila },
        () => 0.001,
        20000
      )
    ).toBeNull();

    // 2. Dispara tentativa de roubo na região perigosa e verifica limites e proteção de itens essenciais
    eventMgr.cooldown.passosDesdeUltimo = 45;
    eventMgr.cooldown.distanciaPercorrida = 40;
    const resRoubo = eventMgr.avaliarPassoExploracao(
      { ilhaId: 'foosha_village', ehInterior: false, regiaoDef: regiaoCaverna },
      () => 0.001,
      50000
    );
    expect(resRoubo).not.toBeNull();
    expect(resRoubo.encontro.tipo).toBe('roubo');

    // Jogador escolhe ceder valores para evitar combate
    const opcaoCeder = resRoubo.dialogo.opcoes.find((o) => o.rotulo.includes('Ceder valores'));
    opcaoCeder.executar();

    // Perda máxima de 15% de 2000 = 300 Berries (sobrando 1700), espada e Log Pose intactos!
    expect(jogador.berries).toBe(1700);
    expect(jogador.equipamentos.arma.id).toBe('espada_cutelo');
    expect(jogador.inventario.some((i) => i.id === 'bussola_log_pose')).toBe(true);

    // 3. Cooldown impede novo evento imediato no passo seguinte
    expect(
      eventMgr.avaliarPassoExploracao(
        { ilhaId: 'foosha_village', ehInterior: false, regiaoDef: regiaoCaverna },
        () => 0.001,
        30500
      )
    ).toBeNull();

    // 4. Integração territorial: após conquista da ilha, a chance de encontro cai drasticamente
    const chanceAntes = eventMgr.chanceResolver.calcularChance({
      ilhaId: 'foosha_village',
      regiaoDef: regiaoCaverna,
      ilhaEstado: { conquistada: false }
    });
    const chanceDepois = eventMgr.chanceResolver.calcularChance({
      ilhaId: 'foosha_village',
      regiaoDef: regiaoCaverna,
      ilhaEstado: { conquistada: true }
    });
    expect(chanceDepois).toBeLessThan(chanceAntes);
  });

  it('deve persistir estados dos NPCs do mundo, missões e objetos coletados no StorageService', () => {
    const mapaStorage = new Map();
    const storageMock = {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    };
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, storageMock);

    const defLina = worldNpcManager.registry.obter('npc_foosha_exploradora_lina');
    worldNpcManager.stateManager.registrarInteracao(defLina, 5);
    mapManager.worldState.marcarObjetoColetado('foosha_village', 'poi_foosha_bau_costa');

    storage.salvar({
      cenaAtual: 'ExplorationScene',
      jogador: playerService.obterEstado(),
      estadoMundo: mapManager.worldState.serializar(),
      npcsMundo: worldNpcManager.serializar()
    });

    const carregado = storage.carregar();
    const novoNpc = new WorldNPCManager();
    novoNpc.restaurar(carregado.npcsMundo);

    expect(novoNpc.stateManager.estados.get('npc_foosha_exploradora_lina').relacaoJogador).toBe(20);
    expect(carregado.estadoMundo.mapas.foosha_village.objetosColetados).toContain('poi_foosha_bau_costa');
  });
});
