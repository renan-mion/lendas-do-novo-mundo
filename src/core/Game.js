import Phaser from 'phaser';
import { criarConfigPhaser } from './GameConfig.js';
import { eventBus, EVENTOS_JOGO } from './EventBus.js';
import { SceneManager, CHAVES_CENAS } from './SceneManager.js';
import { PlatformManager } from './PlatformManager.js';
import { StateManager } from './StateManager.js';
import { SaveManager } from '../persistence/SaveManager.js';
import { InputManager, COMANDOS_ENTRADA } from '../input/InputManager.js';

import { BootScene } from '../scenes/boot/BootScene.js';
import { MenuScene } from '../scenes/menu/MenuScene.js';
import { ExplorationScene } from '../scenes/exploration/ExplorationScene.js';
import { NavigationScene } from '../scenes/navigation/NavigationScene.js';
import { CombatScene } from '../scenes/combat/CombatScene.js';
import { VisualShowcaseScene } from '../scenes/showcase/VisualShowcaseScene.js';
import { DataLoaderService } from '../services/configuration/DataLoaderService.js';
import { StorageService } from '../services/persistence/StorageService.js';
import { PlayerStateService } from '../systems/character/PlayerStateService.js';
import { ShipStateService } from '../systems/navigation/ShipStateService.js';
import { ShipManager } from '../world/ships/ShipManager.js';
import { ShipShopService } from '../world/ships/ShipShopService.js';
import { EnemyFinisherManager } from '../systems/combat/EnemyFinisherManager.js';
import { EnemyLootManager } from '../systems/loot/EnemyLootManager.js';
import { NavalPatrolManager } from '../systems/naval/patrols/NavalPatrolManager.js';
import { ShipDetectionManager } from '../systems/naval/detection/ShipDetectionManager.js';
import { NavalEncounterManager } from '../systems/naval/encounters/NavalEncounterManager.js';
import { NavalCombatManager } from '../systems/naval/combat/NavalCombatManager.js';
import { EVENTOS_NAVIOS } from '../world/ships/ShipEvents.js';

import { OceanWorldGenerator } from '../systems/navigation/OceanWorldGenerator.js';
import { IslandDiscoveryManager } from '../systems/navigation/IslandDiscoveryManager.js';
import { NavigationInstrumentSystem } from '../systems/navigation/NavigationInstrumentSystem.js';
import { UniqueEventTracker } from '../systems/events/UniqueEventTracker.js';
import { AkumaNoMiSystem } from '../systems/fruits/AkumaNoMiSystem.js';
import { DevilFruitManager } from '../systems/devil-fruits/DevilFruitManager.js';
import { HakiSystem } from '../systems/haki/HakiSystem.js';
import { HakiManager } from '../systems/haki/HakiManager.js';
import { RouteManager } from '../systems/progression/RouteManager.js';
import { AbilityManager } from '../systems/abilities/AbilityManager.js';
import { InventorySystem } from '../systems/inventory/InventorySystem.js';
import { EquipmentSystem } from '../systems/equipment/EquipmentSystem.js';
import { SeastoneSystem } from '../systems/equipment/SeastoneSystem.js';
import { DialSystem } from '../systems/equipment/DialSystem.js';
import { WeaponForgingSystem } from '../systems/equipment/WeaponForgingSystem.js';
import { MedicalLogSystem } from '../systems/medical/MedicalLogSystem.js';
import { GrandLineDisasterSystem } from '../systems/navigation/GrandLineDisasterSystem.js';
import { UnderworldMarketSystem } from '../systems/economy/UnderworldMarketSystem.js';
import { CrewManagementSystem } from '../systems/crew/CrewManagementSystem.js';
import { KlabautermannSystem } from '../systems/ships/KlabautermannSystem.js';
import { FleetCommandSystem } from '../systems/crew/FleetCommandSystem.js';
import { QuestManager } from '../systems/quests/QuestManager.js';
import { FishingManager } from '../systems/gathering/fishing/FishingManager.js';
import { HuntingManager } from '../systems/gathering/hunting/HuntingManager.js';
import { SupplyManager } from '../systems/supplies/SupplyManager.js';

import { ReputationAndWorldSystem } from '../systems/reputation/ReputationAndWorldSystem.js';
import { SettingsService } from '../systems/settings/SettingsService.js';
import { MapManager } from '../world/maps/MapManager.js';
import { IslandSizeResolver } from '../world/islands/IslandSizeResolver.js';
import { IslandRegistry } from '../world/islands/IslandRegistry.js';
import { IslandLoader } from '../world/islands/IslandLoader.js';
import { IslandStateManager } from '../world/islands/IslandStateManager.js';
import { TerritoryManager } from '../world/territories/TerritoryManager.js';
import { BossManager } from '../systems/bosses/BossManager.js';
import { BountyManager } from '../systems/bounty/BountyManager.js';
import { CrewBountyManager } from '../systems/crew/bounty/CrewBountyManager.js';
import { WorldNPCManager } from '../world/npcs/NPCManager.js';
import { WorldEventManager } from '../systems/world-events/WorldEventManager.js';
import { POIRegistry } from '../world/poi/POIRegistry.js';
import { AppearanceManager } from '../entities/character/appearance/AppearanceManager.js';
import { CharacterPresetService } from '../entities/character/presets/CharacterPresetService.js';
import { CharacterRegistryService } from '../entities/character/CharacterRegistryService.js';
import { BackgroundAndDreamService } from '../systems/character/BackgroundAndDreamService.js';
import { DevModeManager } from '../systems/dev/DevModeManager.js';

/**
 * Orquestrador principal da aplicação.
 * Inicializa os sistemas em ordem topológica estrita para evitar referências indefinidas.
 */
export class LendasGameApp {
  constructor(opcoes = {}) {
    this.parentId = opcoes.parentId || 'phaser-container';

    // Fase 1: Infraestrutura base, plataforma, persistência e entradas
    this.bus = opcoes.eventBus || eventBus;
    this.platformManager = opcoes.platformManager || new PlatformManager();
    this.stateManager = opcoes.stateManager || new StateManager(this.bus);
    this.saveManager =
      opcoes.saveManager || new SaveManager({ bus: this.bus, platformManager: this.platformManager });
    this.inputManager =
      opcoes.inputManager || new InputManager({ bus: this.bus, platformManager: this.platformManager });
    this.dataLoader = opcoes.dataLoader || new DataLoaderService(this.bus);
    this.storage =
      opcoes.storage || new StorageService(this.bus, undefined, undefined, undefined, this.saveManager);
    this.settingsService = new SettingsService(this.bus, null, null, this.platformManager);

    // Fase 2: Estado de jogador, tripulação, economia, notoriedade e reputação
    this.playerService = opcoes.playerService || new PlayerStateService(this.bus);
    this.shipService = opcoes.shipService || new ShipStateService(this.bus);
    this.crewSystem = new CrewManagementSystem(this.bus);
    this.klabautermannSystem = new KlabautermannSystem(this.bus);
    this.fleetCommandSystem = new FleetCommandSystem(this.bus);
    this.bountyManager = new BountyManager(this.bus);
    this.crewBountyManager = new CrewBountyManager(this.bountyManager, this.bus);
    this.reputationSystem = new ReputationAndWorldSystem(this.bus, this.bountyManager);
    this.routeManager = new RouteManager(this.bus);
    this.appearanceManager = new AppearanceManager();
    this.characterPresetService = new CharacterPresetService({
      appearanceManager: this.appearanceManager
    });
    this.characterRegistryService = new CharacterRegistryService({
      presetService: this.characterPresetService
    });
    this.identityService = new BackgroundAndDreamService();
    this.featManager = this.playerService.featManager;
    this.subclassManager = this.playerService.subclassManager;

    // Fase 3: Poderes (Akuma no Mi e Haki)
    this.akumaSystem = new AkumaNoMiSystem();
    this.devilFruitManager = new DevilFruitManager({ bus: this.bus });
    this.hakiManager = new HakiManager({ bus: this.bus });
    this.hakiSystem = null;
    this.abilityManager = null;
    this.inventorySystem = null;
    this.equipmentSystem = null;
    this.seastoneSystem = new SeastoneSystem();
    this.dialSystem = new DialSystem();
    this.forgingSystem = null;
    this.medicalLogSystem = this.playerService.medicalLogSystem || new MedicalLogSystem(this.bus);
    this.disasterSystem = new GrandLineDisasterSystem(this.bus);
    this.underworldMarketSystem = new UnderworldMarketSystem({
      devilFruitManager: this.devilFruitManager,
      bus: this.bus
    });

    // Fase 4: Mundo, mapas, ilhas, territórios, chefes e NPCs
    this.mapManager = opcoes.mapManager || new MapManager({ bus: this.bus, playerService: this.playerService });
    this.poiRegistry = new POIRegistry(this.mapManager.worldState);
    this.questManager = new QuestManager(this.bus);
    this.worldNpcManager = new WorldNPCManager({
      questManager: this.questManager,
      playerService: this.playerService
    });
    this.worldEventManager = new WorldEventManager({ bus: this.bus, playerService: this.playerService, bountyManager: this.bountyManager });
    this.islandSizeResolver = new IslandSizeResolver();
    this.islandRegistry = new IslandRegistry(this.bus);
    this.islandLoader = new IslandLoader(this.islandRegistry, this.islandSizeResolver, this.bus);
    this.islandStateManager = new IslandStateManager(this.bus);
    this.territoryManager = new TerritoryManager(this.bus);
    this.bossManager = new BossManager({
      islandRegistry: this.islandRegistry,
      islandStateManager: this.islandStateManager,
      territoryManager: this.territoryManager,
      sizeResolver: this.islandSizeResolver,
      bus: this.bus
    });
    this.islandLoader.carregarCatalogoPadrao();
    this.bossManager.sincronizarCatalogoIlhas();

    // Fase 5: Embarcações, patrulhas e combate naval (após bounty, crew, reputation e questManager estarem prontos)
    this.shipManager = new ShipManager({ bus: this.bus });
    this.shipShopService = new ShipShopService({
      shipManager: this.shipManager,
      shipService: this.shipService,
      playerService: this.playerService,
      questManager: this.questManager,
      bus: this.bus
    });
    this.enemyFinisherManager = new EnemyFinisherManager({
      bus: this.bus,
      reputationSystem: this.reputationSystem,
      bountyManager: this.bountyManager
    });
    this.enemyLootManager = new EnemyLootManager({
      bus: this.bus,
      playerService: this.playerService
    });
    this.navalPatrolManager = new NavalPatrolManager({ bus: this.bus, shipManager: this.shipManager });
    this.shipDetectionManager = new ShipDetectionManager({
      bus: this.bus,
      patrolManager: this.navalPatrolManager
    });
    this.navalEncounterManager = new NavalEncounterManager({
      bus: this.bus,
      patrolManager: this.navalPatrolManager,
      detectionManager: this.shipDetectionManager
    });
    this.navalCombatManager = new NavalCombatManager({
      bus: this.bus,
      shipManager: this.shipManager,
      encounterManager: this.navalEncounterManager,
      playerService: this.playerService,
      bountyManager: this.bountyManager,
      crewBountyManager: this.crewBountyManager,
      crewSystem: this.crewSystem,
      klabautermannSystem: this.klabautermannSystem,
      fleetCommandSystem: this.fleetCommandSystem,
      reputationSystem: this.reputationSystem,
      questManager: this.questManager
    });

    // Fase 6: Coleta (pesca/caça) e suprimentos alimentares
    this.fishingManager = new FishingManager({
      bus: this.bus,
      questManager: this.questManager,
      playerService: this.playerService
    });
    this.huntingManager = new HuntingManager({
      bus: this.bus,
      questManager: this.questManager,
      playerService: this.playerService
    });
    this.supplyManager = new SupplyManager({
      bus: this.bus,
      questManager: this.questManager,
      playerService: this.playerService,
      crewSystem: this.crewSystem,
      shipService: this.shipService
    });

    this.devModeManager = new DevModeManager(this, this.bus);
    this.oceanGenerator = new OceanWorldGenerator();
    this.islandDiscoveryManager = new IslandDiscoveryManager(this.bus);
    this.navigationInstrumentSystem = new NavigationInstrumentSystem({ ilhas: [] }, this.bus);
    this.uniqueEventTracker = new UniqueEventTracker(this.bus);
    this.mapaOceano = null;
    this.phaserGame = null;
    this.sceneManager = null;
  }

  iniciar() {
    if (this.phaserGame) return this.phaserGame;

    const cenas = [
      BootScene,
      MenuScene,
      ExplorationScene,
      NavigationScene,
      CombatScene,
      VisualShowcaseScene
    ];
    const telaCfg = this.platformManager.getScreenConfig();
    const config = criarConfigPhaser(this.parentId, cenas, { dprMax: telaCfg.escalaDprMax });

    this.phaserGame = new Phaser.Game(config);
    this.sceneManager = new SceneManager(this.phaserGame, this.bus);

    this.phaserGame.registry.set('eventBus', this.bus);
    this.phaserGame.registry.set('platformManager', this.platformManager);
    this.phaserGame.registry.set('stateManager', this.stateManager);
    this.phaserGame.registry.set('saveManager', this.saveManager);
    this.phaserGame.registry.set('inputManager', this.inputManager);
    this.phaserGame.registry.set('dataLoader', this.dataLoader);
    this.phaserGame.registry.set('storage', this.storage);
    this.phaserGame.registry.set('playerService', this.playerService);
    this.phaserGame.registry.set('shipService', this.shipService);
    this.phaserGame.registry.set('shipManager', this.shipManager);
    this.phaserGame.registry.set('shipShopService', this.shipShopService);
    this.phaserGame.registry.set('enemyFinisherManager', this.enemyFinisherManager);
    this.phaserGame.registry.set('enemyLootManager', this.enemyLootManager);
    this.phaserGame.registry.set('navalPatrolManager', this.navalPatrolManager);
    this.phaserGame.registry.set('shipDetectionManager', this.shipDetectionManager);
    this.phaserGame.registry.set('navalEncounterManager', this.navalEncounterManager);
    this.phaserGame.registry.set('navalCombatManager', this.navalCombatManager);
    this.phaserGame.registry.set('mapManager', this.mapManager);
    this.phaserGame.registry.set('akumaSystem', this.akumaSystem);
    this.phaserGame.registry.set('devilFruitManager', this.devilFruitManager);
    this.phaserGame.registry.set('routeManager', this.routeManager);
    this.phaserGame.registry.set('appearanceManager', this.appearanceManager);
    this.phaserGame.registry.set('characterPresetService', this.characterPresetService);
    this.phaserGame.registry.set('characterRegistryService', this.characterRegistryService);
    this.phaserGame.registry.set('crewSystem', this.crewSystem);
    this.phaserGame.registry.set('klabautermannSystem', this.klabautermannSystem);
    this.phaserGame.registry.set('fleetCommandSystem', this.fleetCommandSystem);
    this.phaserGame.registry.set('questManager', this.questManager);
    this.phaserGame.registry.set('fishingManager', this.fishingManager);
    this.phaserGame.registry.set('huntingManager', this.huntingManager);
    this.phaserGame.registry.set('supplyManager', this.supplyManager);
    this.phaserGame.registry.set('reputationSystem', this.reputationSystem);
    this.phaserGame.registry.set('settingsService', this.settingsService);
    this.phaserGame.registry.set('sceneManager', this.sceneManager);
    this.phaserGame.registry.set('islandSizeResolver', this.islandSizeResolver);
    this.phaserGame.registry.set('islandRegistry', this.islandRegistry);
    this.phaserGame.registry.set('islandStateManager', this.islandStateManager);
    this.phaserGame.registry.set('territoryManager', this.territoryManager);
    this.phaserGame.registry.set('bossManager', this.bossManager);
    this.phaserGame.registry.set('bountyManager', this.bountyManager);
    this.phaserGame.registry.set('crewBountyManager', this.crewBountyManager);
    this.phaserGame.registry.set('worldNpcManager', this.worldNpcManager);
    this.phaserGame.registry.set('worldEventManager', this.worldEventManager);
    this.phaserGame.registry.set('poiRegistry', this.poiRegistry);
    this.phaserGame.registry.set('islandDiscoveryManager', this.islandDiscoveryManager);
    this.phaserGame.registry.set('navigationInstrumentSystem', this.navigationInstrumentSystem);
    this.phaserGame.registry.set('uniqueEventTracker', this.uniqueEventTracker);
    this.phaserGame.registry.set('devModeManager', this.devModeManager);
    if (this.menuNavigator) this.phaserGame.registry.set('menuNavigator', this.menuNavigator);
    if (this.responsiveLayout) this.phaserGame.registry.set('responsiveLayout', this.responsiveLayout);

    this.inputManager.iniciar();
    this.vincularComandosEntrada();
    this.removerCicloVida = this.platformManager.bindLifecycle({
      onPausar: (motivo) => {
        this.stateManager.pausar(motivo);
        this.executarAutosaveSeguranca();
        if (!this.platformManager.isWeb()) {
          this.phaserGame?.loop?.sleep?.();
        }
      },
      onRetomar: () => {
        this.stateManager.retomar();
        if (!this.platformManager.isWeb()) {
          this.phaserGame?.loop?.wake?.();
        }
      }
    });

    if (this.platformManager.isMobile()) {
      this.platformManager.setFullscreen?.(true).catch?.(() => {});
      this.platformManager.adapter?.ocultarSplashInicial?.().catch?.(() => {});
    }
    if (this.platformManager.isMobile() && this.platformManager.adapter?.registrarBotaoVoltar) {
      this.platformManager.adapter.registrarBotaoVoltar(() => {
        this.bus.emit('ui:voltar_solicitado', {});
        return true;
      });
    }

    this.stateManager.atualizar({ inicializado: true });
    this.registrarTransicoesGlobais();
    return this.phaserGame;
  }

  registrarTransicoesGlobais() {
    this.bus.on(EVENTOS_JOGO.BOOT_CONCLUIDO, async () => {
      await this.storage.sincronizarArquivoDesktop?.();
      const cache = this.dataLoader.cache;
      if (cache) {
        this.hakiSystem = new HakiSystem(cache.poderes?.haki || []);
        this.abilityManager = new AbilityManager(cache, this.bus);
        this.playerService.definirAbilityManager(this.abilityManager);
        this.playerService.definirHakiManager(this.hakiManager);
        this.hakiManager.vincularAbilityManager(this.abilityManager);
        this.phaserGame.registry.set('abilityManager', this.abilityManager);
        this.inventorySystem = new InventorySystem(cache.itens || [], this.bus);
        this.equipmentSystem = new EquipmentSystem(this.inventorySystem, this.bus);
        this.forgingSystem = new WeaponForgingSystem(this.inventorySystem, this.equipmentSystem, this.bus);
        this.underworldMarketSystem.vincularServicos({
          devilFruitManager: this.devilFruitManager,
          inventorySystem: this.inventorySystem
        });
        this.phaserGame.registry.set('hakiSystem', this.hakiSystem);
        this.phaserGame.registry.set('hakiManager', this.hakiManager);
        this.phaserGame.registry.set('inventorySystem', this.inventorySystem);
        this.phaserGame.registry.set('equipmentSystem', this.equipmentSystem);
        this.phaserGame.registry.set('forgingSystem', this.forgingSystem);
        this.phaserGame.registry.set('dialSystem', this.dialSystem);
        this.phaserGame.registry.set('seastoneSystem', this.seastoneSystem);
        this.phaserGame.registry.set('medicalLogSystem', this.medicalLogSystem);
        this.phaserGame.registry.set('disasterSystem', this.disasterSystem);
        this.phaserGame.registry.set('underworldMarketSystem', this.underworldMarketSystem);
        this.devilFruitManager.vincularServicos({ abilityManager: this.abilityManager, inventorySystem: this.inventorySystem });
        this.worldEventManager.vincularServicos({ playerService: this.playerService, inventorySystem: this.inventorySystem, bountyManager: this.bountyManager });
        this.enemyLootManager.vincularServicos({ playerService: this.playerService, inventorySystem: this.inventorySystem });
        this.navalCombatManager.inventorySystem = this.inventorySystem;
        this.fishingManager.inventorySystem = this.inventorySystem;
        this.huntingManager.inventorySystem = this.inventorySystem;
        this.supplyManager.vincularServicos({
          inventorySystem: this.inventorySystem,
          questManager: this.questManager,
          playerService: this.playerService,
          crewSystem: this.crewSystem,
          shipService: this.shipService
        });

        if (!this.mapaOceano && cache.mundo) {
          this.mapaOceano = this.oceanGenerator.gerar(cache.mundo);
          this.navigationInstrumentSystem.atualizarDadosMundo(cache.mundo);
          const ilhaIni = (cache.mundo.ilhas || []).find(
            (i) => i.id === (this.playerService.obterEstado().ilhaAtualId || 'foosha_village')
          );
          if (ilhaIni && this.islandDiscoveryManager.listarDescobertas().length === 0) {
            this.islandDiscoveryManager.inicializarNovaCampanha(ilhaIni);
          }
          this.phaserGame.registry.set('mapaOceano', this.mapaOceano);
        }
      }
      if (this.questManager.ativas.length === 0 && this.questManager.concluidas.length === 0) {
        const jogadorInicial = this.playerService.obterEstado();
        this.bountyManager.inicializarParaJogador(jogadorInicial);
        this.questManager.inicializarCampanha();
        this.reputationSystem.inicializarParaFaccao(jogadorInicial.faccao);
      }
    });

    this.bus.on(EVENTOS_JOGO.PERSONAGEM_CRIADO, ({ jogador }) => {
      this.bountyManager.inicializarParaJogador(jogador);
      this.crewBountyManager.sincronizarTripulacao(this.crewSystem.obterEstado().membros, 'Bando formado');
      this.reputationSystem.inicializarParaFaccao(jogador.faccao);
    });

    this.bus.on(EVENTOS_JOGO.TRIPULACAO_ATUALIZADA, ({ membros }) => {
      this.crewBountyManager.sincronizarTripulacao(membros || [], 'Atualização de tripulação');
      this.questManager.avaliarProgresso(
        {
          membrosTripulacao: membros || [],
          nivelJogador: this.playerService.obterEstado().nivel
        },
        this.playerService,
        this.inventorySystem,
        this.reputationSystem
      );
    });

    this.bus.on(EVENTOS_JOGO.CENA_ALTERADA, ({ atual }) => {
      this.questManager.avaliarProgresso(
        { cenaAtual: atual, nivelJogador: this.playerService.obterEstado().nivel },
        this.playerService,
        this.inventorySystem,
        this.reputationSystem
      );
    });

    this.bus.on(EVENTOS_JOGO.INTERACAO_EXECUTADA, ({ atividade, poiColetadoId }) => {
      if (atividade || poiColetadoId) {
        this.questManager.avaliarProgresso(
          {
            atividadeConcluida: atividade,
            poiColetadoId,
            nivelJogador: this.playerService.obterEstado().nivel
          },
          this.playerService,
          this.inventorySystem,
          this.reputationSystem
        );
      }
    });

    this.bus.on(EVENTOS_NAVIOS.ABORDAGEM_SOLICITADA, ({ unidadesInimigas, patrulha, alvoNavio }) => {
      this.sceneManager.irPara(CHAVES_CENAS.COMBAT, {
        tipoEncontro: 'abordagem_naval',
        encontroDados: {
          origemNaval: true,
          patrulha,
          alvoNavio,
          unidadesInimigas
        },
        cenaRetorno: CHAVES_CENAS.NAVIGATION,
        dadosRetorno: {}
      });
    });

    this.bus.on(EVENTOS_JOGO.COMBATE_ENCERRADO, ({ vitoria, tipoEncontro, encontroDados }) => {
      if (tipoEncontro === 'cacada_selvagem' && encontroDados?.origemCaca && vitoria) {
        this.huntingManager?.concluirAbateAnimal(this.playerService.obterEstado(), encontroDados.animalId);
        this.playerService.notificarAtualizacao();
        return;
      }
      if (tipoEncontro === 'abordagem_naval' && encontroDados?.origemNaval && this.navalCombatManager?.obterBatalhaAtiva()) {
        this.navalCombatManager.finalizarAbordagem(Boolean(vitoria));
        this.shipManager.stateManager.aplicarNoShipService(this.shipService);
        return;
      }
      if (vitoria) {
        const jogador = this.playerService.obterEstado();
        this.reputationSystem.registrarFeito(jogador.faccao, 10, 'Vitória em combate tático');
        if (jogador.akumaNoMi) {
          this.akumaSystem.treinarDominio(jogador, 35);
        }
        if (Array.isArray(jogador.haki) && jogador.haki.length > 0) {
          jogador.haki.forEach((h) => this.hakiManager.evoluirHaki(jogador, h.id, 25));
        }

        if (tipoEncontro === 'mini_chefe' && encontroDados?.miniChefeId) {
          const resMc = this.bossManager.registrarDerrotaMiniChefe(
            encontroDados.ilhaId,
            encontroDados.miniChefeId,
            jogador.faccao
          );
          if (resMc?.recompensas) {
            jogador.berries += resMc.recompensas.berries || 0;
            if (resMc.recompensas.xp) this.playerService.concederXp(resMc.recompensas.xp);
            if (resMc.recompensas.fama) {
              this.reputationSystem.registrarFeito(jogador.faccao, resMc.recompensas.fama, `Líder regional derrotado: ${resMc.miniChefe.nome}`);
            }
            if (resMc.recompensas.itemId && this.inventorySystem) {
              this.inventorySystem.adicionarItem(jogador, resMc.recompensas.itemId, 1);
            }
            this.playerService.notificarAtualizacao();
          }
        } else if (tipoEncontro === 'chefe_principal' && encontroDados?.ilhaId) {
          const resChefe = this.bossManager.registrarDerrotaChefePrincipal(
            encontroDados.ilhaId,
            jogador.faccao
          );
          if (resChefe?.recompensas) {
            jogador.berries += resChefe.recompensas.berries || 0;
            if (resChefe.recompensas.xp) this.playerService.concederXp(resChefe.recompensas.xp);

            if (jogador.faccao === 'pirata') {
              const catInfo = this.islandSizeResolver.obterCategoria(resChefe.ilha.categoriaTamanho);
              this.bountyManager.registrarConquistaIlha(jogador, {
                ilha: { ...resChefe.ilha, dificuldadeGeral: catInfo.dificuldadeGeral },
                chefesDerrotadosCount: resChefe.estadoIlha?.miniChefesDerrotados?.length || 0
              });
              this.crewBountyManager.registrarParticipacaoConquista(
                this.crewSystem.obterEstado().membros,
                resChefe.ilha.nome
              );
            }

            if (resChefe.recompensas.fama) {
              this.reputationSystem.registrarFeito(jogador.faccao, resChefe.recompensas.fama, `Ilha conquistada: ${resChefe.ilha.nome}`);
            }
            (resChefe.recompensas.desbloqueiaMissoes || []).forEach((mId) => this.questManager.aceitarMissao(mId));
            this.playerService.notificarAtualizacao();
          }
        } else if (jogador.faccao === 'pirata' && (tipoEncontro === 'abordagem_naval' || tipoEncontro === 'patrulha_marinha')) {
          const tipoEvento = tipoEncontro === 'abordagem_naval' ? 'ataque_navio_marinha' : 'ataque_base_marinha';
          const motivo = tipoEncontro === 'abordagem_naval'
            ? 'Venceu abordagem naval contra forças hostis'
            : 'Atacou guarnição da Marinha';
          this.bountyManager.registrarEventoNotorio(jogador, { tipoEvento, motivo });
          this.crewBountyManager.sincronizarTripulacao(this.crewSystem.obterEstado().membros, motivo);
          this.reputationSystem.registrarFeito(jogador.faccao, 5, motivo);
        }

        this.questManager.avaliarProgresso(
          { vitoriaCombate: true, nivelJogador: jogador.nivel },
          this.playerService,
          this.inventorySystem,
          this.reputationSystem
        );
      }
    });

    this.bus.on(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, (payload) => {
      this.bus.emit(EVENTOS_JOGO.DIALOGO_FECHADO, {});
      if (payload.destinoTipo === 'oceano') {
        const jogador = this.playerService.obterEstado();
        const coordOceano = this.resolverCoordenadaPortoOceano(
          payload.destinoCoord,
          payload.origemIlhaId || jogador.ilhaAtualId,
          jogador.marOrigem
        );
        if (coordOceano) {
          this.shipService?.atualizarPosicao?.(coordOceano.x, coordOceano.y);
          if (this.shipManager?.stateManager?.navioJogador) {
            this.shipManager.stateManager.navioJogador.posicao = { ...coordOceano };
          }
        }
        this.sceneManager.irPara(CHAVES_CENAS.NAVIGATION, {
          posicaoNavio: coordOceano || null
        });
      } else if (payload.destinoTipo === 'interior') {
        this.sceneManager.irPara(CHAVES_CENAS.EXPLORATION, {
          ilhaConfig: { id: payload.mapaDestinoId },
          tipoInterior: payload.tipoInterior,
          nomeDestino: payload.nomeDestino,
          pontoEntrada: payload.destinoCoord || null,
          efeitoTransicao: payload.efeitoTransicao || 'fade'
        });
      } else if (payload.destinoTipo === 'ilha') {
        const cfg = payload.ilhaConfig || { id: payload.mapaDestinoId || 'foosha_village' };
        this.sceneManager.irPara(CHAVES_CENAS.EXPLORATION, {
          ilhaConfig: cfg,
          pontoEntrada: payload.destinoCoord || null,
          efeitoTransicao: payload.efeitoTransicao || null
        });
      }
    });

    this.bus.on(EVENTOS_JOGO.COMBATE_SOLICITADO, (payload) => {
      const cenaOrigem = this.sceneManager.cenaAtual || CHAVES_CENAS.EXPLORATION;

      // Etapa 20.3: Combate terrestre integrado diretamente sobre o mapa de exploração atual
      if (cenaOrigem === CHAVES_CENAS.EXPLORATION && payload.tipoEncontro !== 'abordagem_naval') {
        const expCena = this.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
        if (expCena?.worldCombat) {
          expCena.worldCombat.iniciarCombateNoMundo({
            tipoEncontro: payload.tipoEncontro || 'patrulha_marinha',
            encontroDados: payload.encontroDados || null
          });
          return;
        }
      }

      this.bus.emit(EVENTOS_JOGO.DIALOGO_FECHADO, {});

      const jogador = this.playerService.obterEstado();
      const dadosRetorno =
        cenaOrigem === CHAVES_CENAS.EXPLORATION
          ? { ilhaConfig: { id: jogador.ilhaAtualId } }
          : {};

      this.sceneManager.irPara(CHAVES_CENAS.COMBAT, {
        tipoEncontro: payload.tipoEncontro || 'patrulha_marinha',
        encontroDados: payload.encontroDados || null,
        cenaRetorno: cenaOrigem,
        dadosRetorno
      });
    });
  }


  executarAutosaveSeguranca() {
    try {
      if (!this.saveManager || !this.playerService) return;
      const snapshot = {
        cenaAtual: this.sceneManager?.cenaAtual || 'ExplorationScene',
        jogador: this.playerService.obterEstado(),
        navio: this.shipService?.obterEstado() || null,
        tripulacao: this.crewSystem?.obterEstado() || null,
        klabautermann: this.klabautermannSystem?.serializar() || null,
        frota: this.fleetCommandSystem?.serializar() || null,
        desastresGrandLine: this.disasterSystem?.serializar() || null,
        missoes: this.questManager?.obterEstado() || null,
        reputacao: this.reputationSystem?.obterEstado() || null,
        estadoMundo: this.mapManager?.worldState?.serializar(),
        ilhas: this.islandStateManager?.serializar(),
        territorios: this.territoryManager?.serializar(),
        chefes: this.bossManager?.serializar(),
        bounty: this.bountyManager?.serializar(),
        crewBounty: this.crewBountyManager?.serializar(),
        npcsMundo: this.worldNpcManager?.serializar(),
        devilFruits: this.devilFruitManager?.serializar(),
        haki: this.hakiManager?.serializar(),
        finalizacoesInimigos: this.enemyFinisherManager?.serializar(),
        navegacaoMundo: {
          descobertaIlhas: this.islandDiscoveryManager?.serializar(),
          instrumentosNavegacao: this.navigationInstrumentSystem?.serializar(),
          eventosUnicos: this.uniqueEventTracker?.serializar()
        },
        corposSaqueaveis: this.enemyLootManager?.serializar(),
        naval: {
          ...(this.shipManager?.serializar() || {}),
          ...(this.navalPatrolManager?.serializar() || {}),
          ...(this.navalEncounterManager?.serializar() || {}),
          ...(this.navalCombatManager?.serializar() || {})
        },
        gatheringAndSupplies: {
          fishing: this.fishingManager?.serializar() || {},
          hunting: this.huntingManager?.serializar() || {},
          supplies: this.supplyManager?.serializar() || {}
        }
      };
      this.saveManager.salvarAutomatico(snapshot).catch(() => {});
    } catch {
      // Evita falha durante suspensão do app
    }
  }

  vincularComandosEntrada() {
    this.inputManager.onComando(COMANDOS_ENTRADA.INTERAGIR, () => {
      const exp = this.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
      exp?.playerController?.tentarInteragir();
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ATACAR, () => {
      const exp = this.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
      if (exp?.worldCombat?.estaAtivo?.()) {
        exp.worldCombat.selecionarAcao('atacar');
        return;
      }
      exp?.playerController?.executarAtaqueBasicoVisual();
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.DEFENDER, () => {
      const exp = this.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
      if (exp?.worldCombat?.estaAtivo?.()) {
        exp.worldCombat.encerrarTurnoJogador();
        return;
      }
      this.bus.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
        mensagem: '🛡️ Postura defensiva assumida.'
      });
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ABRIR_INVENTARIO, () => {
      this.bus.emit('ui:abrir_inventario', {});
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ABRIR_FICHA, () => {
      this.bus.emit('ui:abrir_aba_campanha', { aba: 'ficha', alternarSeAtiva: true });
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ABRIR_MOCHILA, () => {
      this.bus.emit('ui:abrir_aba_campanha', { aba: 'mochila', alternarSeAtiva: true });
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ABRIR_TRIPULACAO, () => {
      this.bus.emit('ui:abrir_aba_campanha', { aba: 'tripulacao', alternarSeAtiva: true });
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ABRIR_MISSOES, () => {
      this.bus.emit('ui:abrir_aba_campanha', { aba: 'missoes', alternarSeAtiva: true });
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ABRIR_PROVISOES, () => {
      this.bus.emit('ui:abrir_aba_campanha', { aba: 'provisoes', alternarSeAtiva: true });
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ABRIR_MAPA, () => {
      this.bus.emit('ui:abrir_aba_campanha', { aba: 'navegacao', alternarSeAtiva: true });
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ABRIR_REPUTACAO, () => {
      this.bus.emit('ui:abrir_aba_campanha', { aba: 'reputacao', alternarSeAtiva: true });
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ALTERNAR_CAMPANHA, () => {
      this.bus.emit('ui:alternar_campanha', {});
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.ABRIR_OPCOES, () => {
      this.bus.emit('ui:abrir_opcoes', {});
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.SALVAR_RAPIDO, () => {
      this.bus.emit('ui:salvar_rapido', {});
    });

    this.inputManager.onComando(COMANDOS_ENTRADA.CARREGAR_RAPIDO, () => {
      this.bus.emit('ui:carregar_rapido', {});
    });
  }

  resolverCoordenadaPortoOceano(coordExplicita = null, ilhaId = null, marOrigem = 'east_blue') {
    if (
      coordExplicita &&
      typeof coordExplicita.x === 'number' &&
      typeof coordExplicita.y === 'number' &&
      !(coordExplicita.x === 37 && coordExplicita.y === 4)
    ) {
      return { x: coordExplicita.x, y: coordExplicita.y };
    }
    const mundo = this.dataLoader?.cache?.mundo;
    const ilha = (mundo?.ilhas || []).find((i) => i.id === ilhaId);
    if (ilha && typeof ilha.x === 'number' && typeof ilha.y === 'number') {
      return { x: ilha.x, y: ilha.y };
    }
    const mar = mundo?.mares?.[marOrigem || 'east_blue'];
    if (mar?.porto_saida) {
      return { x: mar.porto_saida.x, y: mar.porto_saida.y };
    }
    return { x: 185, y: 22 };
  }


  /**
   * Reinicializa integralmente o estado da sessão para iniciar um Novo Jogo
   * sem exigir recarregamento da página e sem vazar dados, listeners ou entidades
   * de partidas anteriores.
   */
  reiniciarNovaCampanha(ficha) {
    if (!ficha) return false;

    const expAtiva = this.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
    expAtiva?.worldCombat?.destruir?.();

    // 1. Limpa instâncias de mapas, interiores, estado do mundo e corpos/eventos anteriores
    this.mapManager?.worldState?.restaurar?.({});
    this.mapManager?.interiorManager?.limpar?.();
    this.mapManager?.registry?.instanciasAtivas?.clear?.();
    if (this.mapManager) this.mapManager.mapaAtivo = null;
    this.poiRegistry?.poisPorMapa?.clear?.();

    this.islandStateManager?.restaurar?.({});
    this.territoryManager?.restaurar?.({});
    this.bossManager?.restaurar?.({});
    this.worldNpcManager?.restaurar?.({});
    this.worldEventManager?.cooldown?.resetar?.();
    if (this.worldEventManager) {
      this.worldEventManager.historicoEventos = [];
      this.worldEventManager.passosDesdeVerificacao = 0;
    }

    this.enemyFinisherManager?.restaurar?.({});
    this.enemyLootManager?.restaurar?.({});
    const ilhaIniNova = (this.dataLoader?.cache?.mundo?.ilhas || []).find(
      (i) => i.id === (ficha.ilhaAtualId || 'foosha_village')
    ) || { id: ficha.ilhaAtualId || 'foosha_village', nome: 'Vila Foosha (Ilha Dawn)', x: 185, y: 22 };
    this.islandDiscoveryManager?.inicializarNovaCampanha?.(ilhaIniNova);
    this.navigationInstrumentSystem?.resetarParaNovaCampanha?.();
    this.uniqueEventTracker?.limpar?.();
    this.devilFruitManager?.restaurar?.({}, ficha);
    this.hakiManager?.restaurar?.({}, ficha);

    this.navalPatrolManager?.restaurar?.({});
    this.navalEncounterManager?.restaurar?.({});
    this.navalCombatManager?.restaurar?.({});
    this.fishingManager?.restaurar?.({});
    this.huntingManager?.restaurar?.({});
    this.supplyManager?.restaurar?.({});

    if (this.devModeManager) {
      this.devModeManager.snapshotOriginalJogador = null;
      this.devModeManager.posicaoAnterior = null;
    }

    // 2. Aplica ficha nova do personagem e reinicia progressão naval/campanha/tripulação
    ficha.possuiNavio = false;
    this.playerService.definirEstado(ficha);
    this.shipManager?.stateManager?.resetarParaNovaCampanha?.();
    const portoInicial = this.resolverCoordenadaPortoOceano(null, ficha.ilhaAtualId, ficha.marOrigem);
    this.shipService.atualizarPosicao(portoInicial.x, portoInicial.y, 'esquerda');
    this.shipService.sincronizarComJogador(ficha);
    if (this.shipManager?.stateManager?.navioJogador) {
      this.shipManager.stateManager.navioJogador.posicao = { ...portoInicial };
    }
    this.bountyManager?.inicializarParaJogador(ficha);
    this.reputationSystem.inicializarParaFaccao(ficha.faccao);
    this.crewSystem.definirEstado({ membros: [], moralGeral: 85 });
    this.klabautermannSystem?.resetar();
    this.fleetCommandSystem?.resetar();
    this.disasterSystem?.restaurar({});
    this.crewBountyManager?.sincronizarTripulacao?.([], 'Nova campanha iniciada');
    this.questManager.inicializarCampanha();

    // 3. Limpa UI transitória da sessão anterior (logs, modais, rótulos DOM)
    if (typeof document !== 'undefined') {
      const listaLog = document.getElementById('lista-log');
      if (listaLog) listaLog.innerHTML = '';
      const camadaRotulos = document.getElementById('camada-rotulos-mundo');
      if (camadaRotulos) camadaRotulos.innerHTML = '';
    }
    this.hudController?.inventoryModal?.fechar?.();
    this.hudController?.shipShopModal?.fechar?.();
    this.hudController?.enemyLootModal?.fechar?.();
    this.hudController?.enemyFinisherModal?.fechar?.();
    this.hudController?.playerDefeatModal?.fechar?.();
    this.hudController?.fecharDialogo?.({ forcar: true });
    this.hudController?.mainMenu?.fechar?.();

    this.bus.emit(EVENTOS_JOGO.PERSONAGEM_CRIADO, { jogador: ficha });
    this.sceneManager.irPara(CHAVES_CENAS.EXPLORATION, {
      ilhaConfig: { id: ficha.ilhaAtualId || 'foosha_village' },
      pontoEntrada: null
    });
    return true;
  }

  obterCenaAtiva(chaveCena) {
    return this.phaserGame?.scene?.getScene(chaveCena) || null;
  }

  destruir() {
    this.removerCicloVida?.();
    this.inputManager?.destruir();
    if (this.phaserGame) {
      this.phaserGame.destroy(true);
      this.phaserGame = null;
      this.sceneManager = null;
    }
  }
}
