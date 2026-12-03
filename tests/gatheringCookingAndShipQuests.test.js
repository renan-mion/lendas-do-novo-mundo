import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { EventBus } from '../src/core/EventBus.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { FishingManager } from '../src/systems/gathering/fishing/FishingManager.js';
import { HuntingManager } from '../src/systems/gathering/hunting/HuntingManager.js';
import { SupplyManager } from '../src/systems/supplies/SupplyManager.js';
import { ShipManager } from '../src/world/ships/ShipManager.js';
import { NavalPatrolManager } from '../src/systems/naval/patrols/NavalPatrolManager.js';
import { ShipDetectionManager } from '../src/systems/naval/detection/ShipDetectionManager.js';
import { NavalEncounterManager } from '../src/systems/naval/encounters/NavalEncounterManager.js';
import { NavalCombatManager } from '../src/systems/naval/combat/NavalCombatManager.js';
import { StorageService } from '../src/services/persistence/StorageService.js';

describe('Etapa 17 — Missões Navais, Pesca, Caça, Culinária e Alimentação da Tripulação', () => {
  let catalogos;
  let bus;
  let playerService;
  let inventorySystem;
  let crewSystem;
  let shipService;
  let questManager;
  let fishingManager;
  let huntingManager;
  let supplyManager;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    bus = new EventBus();
    playerService = new PlayerStateService(bus);
    inventorySystem = new InventorySystem(catalogos.itens, bus);
    crewSystem = new CrewManagementSystem(bus);
    shipService = new ShipStateService(bus);
    questManager = new QuestManager(bus);

    fishingManager = new FishingManager({
      bus,
      inventorySystem,
      questManager,
      playerService
    });

    huntingManager = new HuntingManager({
      bus,
      inventorySystem,
      questManager,
      playerService
    });

    supplyManager = new SupplyManager({
      bus,
      inventorySystem,
      questManager,
      playerService,
      crewSystem,
      shipService
    });
  });

  it('1. Pesca em locais válidos respeita espécies permitidas, tamanho, nutrição e inventário', () => {
    const jogador = playerService.obterEstado();
    const pontosFoosha = fishingManager.listarPontosDisponiveis('foosha_village');
    expect(pontosFoosha.length).toBeGreaterThanOrEqual(2);

    // Pesca na Praia Sul de Vila Foosha (só contém Sardinha Azul e Robalo Costeiro, nunca Rei dos Mares)
    const res = fishingManager.pescar(jogador, 'spot_foosha_praia_sul', { rng: () => 0.1 });
    expect(res.ok).toBe(true);
    expect(res.capturou).toBe(true);
    expect(['especie_sardinha_azul', 'especie_robalo_prateado']).toContain(res.captura.especieId);
    expect(res.captura.tamanhoCm).toBeGreaterThan(0);
    expect(res.captura.valorNutricional).toBeGreaterThan(0);

    const peixeNoInv = jogador.inventario.find((i) => i.id === res.captura.itemId);
    expect(peixeNoInv).toBeDefined();
    expect(peixeNoInv.quantidade).toBe(1);

    // Ponto de pesca inexistente deve falhar
    const invalido = fishingManager.pescar(jogador, 'ponto_inexistente');
    expect(invalido.ok).toBe(false);
  });

  it('2. Caça de animais resolve fuga, combate e abate com espólios e progresso de missão', () => {
    const jogador = playerService.obterEstado();
    questManager.aceitarMissao('sq_coleta_caca_foosha');

    // Animal arisco pode fugir com rolagem baixa de fuga
    const fuga = huntingManager.cacarAnimal(jogador, 'animal_cervo_veloz', {
      rng: () => 0.2
    });
    expect(fuga.ok).toBe(true);
    expect(fuga.desfecho).toBe('fugiu');

    // Animal agressivo pode engajar combate tático existente
    const combate = huntingManager.cacarAnimal(jogador, 'animal_urso_colina', {
      iniciarCombateDireto: true
    });
    expect(combate.ok).toBe(true);
    expect(combate.desfecho).toBe('combate');
    expect(combate.unidadeInimiga.lado).toBe('inimigo');

    // Abate bem-sucedido concede carne, atualiza inventário e conclui missão de caça
    const abate = huntingManager.cacarAnimal(jogador, 'animal_javali_costeiro', {
      garantirAbate: true,
      rng: () => 0.9
    });
    expect(abate.ok).toBe(true);
    expect(abate.desfecho).toBe('abatido');
    expect(jogador.inventario.some((i) => i.id === 'carne_javali_costeiro')).toBe(true);
    expect(questManager.concluidas).toContain('sq_coleta_caca_foosha');
  });

  it('3. Receitas, preparo de alimentos, consumo individual e efeitos temporários não-cumulativos', () => {
    const jogador = playerService.obterEstado();
    jogador.hpAtual = 10;
    jogador.energiaAtual = 15;
    const forcaBase = jogador.atributos.forca;
    const destrezaBase = jogador.atributos.destreza;

    // Adiciona ingredientes para Espetinho de Sardinha Grelhada e Ensopado
    inventorySystem.adicionarItem(jogador, 'peixe_sardinha_azul', 1);
    inventorySystem.adicionarItem(jogador, 'carne_javali_costeiro', 1);
    inventorySystem.adicionarItem(jogador, 'ervas_aromaticas', 2);
    inventorySystem.adicionarItem(jogador, 'sal_marinho_puro', 1);

    const prep1 = supplyManager.prepararAlimento(jogador, 'receita_peixe_grelhado', {
      localPreparo: 'navio'
    });
    expect(prep1.ok).toBe(true);
    expect(jogador.inventario.some((i) => i.id === 'prato_peixe_grelhado')).toBe(true);

    const prep2 = supplyManager.prepararAlimento(jogador, 'receita_ensopado_pirata', {
      localPreparo: 'cozinha'
    });
    expect(prep2.ok).toBe(true);

    // Consome primeiro prato: aplica bônus de Destreza +1
    const cons1 = supplyManager.consumptionService.consumir(jogador, 'prato_peixe_grelhado');
    expect(cons1.ok).toBe(true);
    expect(jogador.atributos.destreza).toBe(destrezaBase + 1);

    // Consome segundo prato: substitui efeito anterior (sem empilhamento infinito) e aplica Força +2
    const cons2 = supplyManager.consumptionService.consumir(jogador, 'prato_ensopado_pirata');
    expect(cons2.ok).toBe(true);
    expect(jogador.atributos.destreza).toBe(destrezaBase);
    expect(jogador.atributos.forca).toBe(forcaBase + 2);
  });

  it('4. Alimentação do bando considera tamanho da tripulação, atualiza estoque e moral', () => {
    const jogador = playerService.obterEstado();
    jogador.berries = 5000;
    crewSystem.recrutar(jogador, 'crew_koby_cadete');
    const membroAntes = crewSystem.obterEstado().membros[0];
    membroAntes.moral = 70;
    crewSystem.membros[0].moral = 70;

    shipService.obterEstado().suprimentos = 50;
    jogador.suprimentos = 50;

    inventorySystem.adicionarItem(jogador, 'prato_ensopado_pirata', 1);
    const resBando = supplyManager.alimentarBando(jogador, 'prato_ensopado_pirata');

    expect(resBando.ok).toBe(true);
    expect(resBando.registro.tamanhoBando).toBe(2);
    expect(shipService.obterEstado().suprimentos).toBeGreaterThan(50);
    expect(crewSystem.obterEstado().membros[0].moral).toBeGreaterThan(70);
    expect(supplyManager.obterResumoEstoque(jogador).totalPorcoes).toBe(0);
  });

  it('5. Missões de ataque e abordagem a navios integram com NavalCombatManager sem contagem duplicada', () => {
    const shipManager = new ShipManager({ bus });
    const patrolManager = new NavalPatrolManager({ bus, shipManager });
    const detectionManager = new ShipDetectionManager({ bus, patrolManager });
    const encounterManager = new NavalEncounterManager({ bus, patrolManager, detectionManager });
    const navalCombat = new NavalCombatManager({
      bus,
      shipManager,
      encounterManager,
      playerService,
      inventorySystem,
      questManager
    });

    questManager.aceitarMissao('sq_naval_interceptacao_east');

    const patrulha = patrolManager.spawner.gerarPatrulhaParaRegiao(
      'East Blue',
      { x: 35, y: 5 },
      { patrulhaId: 'patrulha_east_blue_costeira' }
    );

    const batalha = navalCombat.iniciarCombate({
      navioJogador: shipManager.obterNavioJogador(),
      naviosInimigos: patrulha.embarcacoes,
      patrulha,
      distanciaInicial: 1,
      regiao: 'East Blue'
    });

    batalha.naviosInimigos[0].cascoAtual = 5;
    const res = navalCombat.executarAcao('disparar_canhao', { rng: () => 0.1 });
    expect(res.vitoria).toBe(true);

    // Missão de interceptação concluída e desbloqueou missão encadeada de abordagem
    expect(questManager.concluidas).toContain('sq_naval_interceptacao_east');
    expect(questManager.ativas.some((m) => m.id === 'sq_naval_abordagem_corveta')).toBe(true);

    // Abordagem em seguida conclui sq_naval_abordagem_corveta
    const patrulha2 = patrolManager.spawner.gerarPatrulhaParaRegiao(
      'East Blue',
      { x: 34, y: 6 },
      { patrulhaId: 'patrulha_east_blue_interceptora' }
    );
    navalCombat.iniciarCombate({
      navioJogador: shipManager.obterNavioJogador(),
      naviosInimigos: patrulha2.embarcacoes,
      patrulha: patrulha2,
      distanciaInicial: 1,
      regiao: 'East Blue'
    });
    const resAbordar = navalCombat.executarAcao('abordar');
    expect(resAbordar.abordagemIniciada).toBe(true);
    navalCombat.finalizarAbordagem(true, { rng: () => 0.2 });

    expect(questManager.concluidas).toContain('sq_naval_abordagem_corveta');
  });

  it('6. Missões de coleta, preparo e entrega de suprimentos + persistência completa', () => {
    const jogador = playerService.obterEstado();
    questManager.aceitarMissao('sq_coleta_pesca_praia');

    // Pesca 2 sardinhas para concluir sq_coleta_pesca_praia e desbloquear sq_coleta_banquete_conves
    fishingManager.pescar(jogador, 'spot_foosha_praia_sul', { rng: () => 0.05 });
    fishingManager.pescar(jogador, 'spot_foosha_praia_sul', { rng: () => 0.05 });
    expect(questManager.concluidas).toContain('sq_coleta_pesca_praia');
    expect(questManager.ativas.some((m) => m.id === 'sq_coleta_banquete_conves')).toBe(true);

    // Prepara espetinho e entrega no Porto de Vila Foosha
    inventorySystem.adicionarItem(jogador, 'ervas_aromaticas', 1);
    const cozinhar = supplyManager.prepararAlimento(jogador, 'receita_peixe_grelhado', {
      localPreparo: 'navio'
    });
    expect(cozinhar.ok).toBe(true);

    const entregar = supplyManager.entregarSuprimentos(
      jogador,
      'poi_porto_foosha',
      'prato_peixe_grelhado',
      1
    );
    expect(entregar.ok).toBe(true);
    expect(questManager.concluidas).toContain('sq_coleta_banquete_conves');

    // Persistência completa sem duplicar itens ou recompensas
    const mapStorage = new Map();
    const storageMock = {
      getItem: (k) => (mapStorage.has(k) ? mapStorage.get(k) : null),
      setItem: (k, v) => mapStorage.set(k, String(v)),
      removeItem: (k) => mapStorage.delete(k)
    };
    const storage = new StorageService(bus, 'save_etapa17_test', storageMock);
    supplyManager.desbloquearReceita('receita_sashimi_atum');

    storage.salvar({
      cenaAtual: 'ExplorationScene',
      jogador,
      missoes: questManager.obterEstado(),
      gatheringAndSupplies: {
        fishing: fishingManager.serializar(),
        hunting: huntingManager.serializar(),
        supplies: supplyManager.serializar()
      }
    });

    const salvo = storage.carregar();
    const supplyRestaurado = new SupplyManager({ bus });
    supplyRestaurado.restaurar(salvo.gatheringAndSupplies.supplies);

    expect(supplyRestaurado.receitasDesbloqueadas.has('receita_sashimi_atum')).toBe(true);
    expect(salvo.missoes.concluidas).toContain('sq_coleta_banquete_conves');
    expect(salvo.gatheringAndSupplies.fishing.historicoCapturas).toHaveLength(2);
  });
});
