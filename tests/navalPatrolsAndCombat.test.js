import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventBus } from '../src/core/EventBus.js';
import { ShipManager } from '../src/world/ships/ShipManager.js';
import { NavalPatrolManager } from '../src/systems/naval/patrols/NavalPatrolManager.js';
import { ShipDetectionManager } from '../src/systems/naval/detection/ShipDetectionManager.js';
import { NavalEncounterManager } from '../src/systems/naval/encounters/NavalEncounterManager.js';
import { NavalEncounterState, ESTADOS_ENCONTRO_NAVAL } from '../src/systems/naval/encounters/NavalEncounterState.js';
import { NavalCombatManager } from '../src/systems/naval/combat/NavalCombatManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { BountyManager } from '../src/systems/bounty/BountyManager.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { StorageService } from '../src/services/persistence/StorageService.js';

describe('Etapa 16 — Navegação, Combate Naval e Patrulhas da Marinha', () => {
  let bus;
  let shipManager;
  let patrolManager;
  let detectionManager;
  let encounterManager;
  let playerService;
  let bountyManager;
  let combatManager;

  beforeEach(() => {
    bus = new EventBus();
    shipManager = new ShipManager({ bus });
    patrolManager = new NavalPatrolManager({ bus, shipManager });
    detectionManager = new ShipDetectionManager({ bus, patrolManager });
    encounterManager = new NavalEncounterManager({ bus, patrolManager, detectionManager });
    playerService = new PlayerStateService(bus);
    bountyManager = new BountyManager(bus);
    bountyManager.inicializarParaJogador(playerService.obterEstado(), 3000000);

    combatManager = new NavalCombatManager({
      bus,
      shipManager,
      encounterManager,
      playerService,
      bountyManager
    });
  });

  it('1. Criação de navios a partir de modelos, atributos efetivos, dano e reparo', () => {
    const caravela = shipManager.obterNavioJogador();
    expect(caravela.modeloId).toBe('caravela_alvorada');
    expect(caravela.cascoMax).toBe(100);
    expect(caravela.velocidadeEfetiva).toBe(150);

    // Melhoria de casco e velas atualiza atributos e integridade
    shipManager.stateManager.aplicarMelhoria('cascoReforcado');
    shipManager.stateManager.aplicarMelhoria('velasOceano');
    expect(caravela.cascoMax).toBe(140);
    expect(caravela.velocidadeEfetiva).toBe(180);

    // Dano naval considera armadura efetiva do casco
    const resDano = shipManager.aplicarDano(caravela, 30);
    expect(resDano.danoFinal).toBeLessThan(30);
    expect(caravela.cascoAtual).toBe(140 - resDano.danoFinal);

    const recuperado = shipManager.reparar(caravela, 20);
    expect(recuperado).toBeGreaterThan(0);
  });

  it('2. Geração de patrulhas da Marinha configuráveis por região marítima', () => {
    const patrulhaEast = patrolManager.garantirPatrulhaNaRegiao(
      'East Blue',
      { x: 35, y: 5 },
      { forcarSpawn: true, rng: () => 0.1 }
    );
    expect(patrulhaEast).not.toBeNull();
    expect(patrulhaEast.regiao).toBe('East Blue');
    expect(patrulhaEast.embarcacoes.length).toBeGreaterThanOrEqual(1);
    expect(patrulhaEast.comandante).toBeDefined();

    const patrulhaNovoMundo = patrolManager.garantirPatrulhaNaRegiao(
      'Grand Line (Novo Mundo)',
      { x: 10, y: 12 },
      { forcarSpawn: true, rng: () => 0.1 }
    );
    expect(patrulhaNovoMundo).not.toBeNull();
    expect(patrulhaNovoMundo.modeloNavioId).toBe('navio_guerra_vice_almirante');
    expect(patrulhaNovoMundo.nivelInimigos).toBeGreaterThan(patrulhaEast.nivelInimigos);
  });

  it('3. Detecção considera distância, região, clima, tipo de navio e recompensa pela cabeça', () => {
    const patrulha = patrolManager.spawner.gerarPatrulhaParaRegiao('East Blue', { x: 34, y: 5 });
    const cfgEast = patrolManager.registry.obterConfigRegiao('East Blue');
    const cfgParaiso = patrolManager.registry.obterConfigRegiao('Grand Line (Paraíso)');
    const caravela = shipManager.obterNavioJogador();

    // Chance maior quando mais perto e com recompensa alta
    const chancePertoBaixaBounty = detectionManager.chanceResolver.calcularChanceDeteccao({
      patrulha,
      distancia: 1,
      regiao: 'East Blue',
      configRegiao: cfgEast,
      clima: 'ceu_limpo',
      navioJogador: caravela,
      recompensaCapitao: 0
    });

    const chancePertoAltaBounty = detectionManager.chanceResolver.calcularChanceDeteccao({
      patrulha,
      distancia: 1,
      regiao: 'Grand Line (Paraíso)',
      configRegiao: cfgParaiso,
      clima: 'ceu_limpo',
      navioJogador: caravela,
      recompensaCapitao: 50000000
    });

    const chanceNevoeiro = detectionManager.chanceResolver.calcularChanceDeteccao({
      patrulha,
      distancia: 1,
      regiao: 'East Blue',
      configRegiao: cfgEast,
      clima: 'nevoeiro_denso',
      navioJogador: caravela,
      recompensaCapitao: 0
    });

    const chanceForaAlcance = detectionManager.chanceResolver.calcularChanceDeteccao({
      patrulha,
      distancia: 10,
      regiao: 'East Blue',
      configRegiao: cfgEast,
      clima: 'ceu_limpo',
      navioJogador: caravela,
      recompensaCapitao: 50000000
    });

    expect(chancePertoAltaBounty).toBeGreaterThan(chancePertoBaixaBounty);
    expect(chanceNevoeiro).toBeLessThan(chancePertoBaixaBounty);
    expect(chanceForaAlcance).toBe(0);
  });

  it('4. Máquina de estados do encontro naval impede transições inválidas e gerencia perseguição', () => {
    const patrulha = patrolManager.spawner.gerarPatrulhaParaRegiao('East Blue', { x: 35, y: 5 });
    const estadoCru = new NavalEncounterState(patrulha, 3);

    // Transição inválida direta de NAO_DETECTADO para PATRULHA_DERROTADA deve lançar erro
    expect(() => estadoCru.transicionarPara(ESTADOS_ENCONTRO_NAVAL.PATRULHA_DERROTADA)).toThrow();

    // Fluxo válido via NavalEncounterManager: detecção -> perseguição -> combate
    const encontro = encounterManager.iniciarEncontroComPatrulha(patrulha, 3, {
      faccaoJogador: 'pirata',
      recompensaCapitao: 10000000,
      nivelJogador: 3,
      rng: () => 0.1
    });

    expect(encontro.estadoAtual).toBe(ESTADOS_ENCONTRO_NAVAL.PERSEGUICAO_INICIADA);

    // Avança perseguição sem fugir até reduzir distância e iniciar combate
    const turno1 = encounterManager.processarTurnoPerseguicao(shipManager.obterNavioJogador(), {
      tentarFugir: false
    });
    expect(turno1.ok).toBe(true);
    if (turno1.estadoAtual === ESTADOS_ENCONTRO_NAVAL.PERSEGUICAO_INICIADA) {
      const turno2 = encounterManager.processarTurnoPerseguicao(shipManager.obterNavioJogador(), {
        tentarFugir: false
      });
      expect(turno2.estadoAtual).toBe(ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO);
    } else {
      expect(turno1.estadoAtual).toBe(ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO);
    }
  });

  it('5. Combate naval com canhões, manobras, aproximação, recuo e vitória com saques/Bounty', () => {
    const patrulha = patrolManager.spawner.gerarPatrulhaParaRegiao('East Blue', { x: 35, y: 5 });
    const berriesAntes = playerService.obterEstado().berries;
    const bountyAntes = bountyManager.obterRecompensaCapitao();

    const batalha = combatManager.iniciarCombate({
      navioJogador: shipManager.obterNavioJogador(),
      naviosInimigos: patrulha.embarcacoes,
      patrulha,
      distanciaInicial: 3,
      regiao: 'East Blue'
    });

    expect(batalha.distancia).toBe(3);

    // Aproximação reduz distância para 2
    const rAprox = combatManager.executarAcao('aproximar', { rng: () => 0.99 });
    expect(rAprox.ok).toBe(true);
    expect(batalha.distancia).toBe(2);

    // Recuo aumenta distância para 3
    const rRecuo = combatManager.executarAcao('recuar', { rng: () => 0.99 });
    expect(rRecuo.ok).toBe(true);
    expect(batalha.distancia).toBe(3);

    // Manobra evasiva e disparos de canhão até derrotar inimigo
    const inimigo = batalha.naviosInimigos[0];
    inimigo.cascoAtual = 10;
    const rTiro = combatManager.executarAcao('disparar_canhao', { rng: () => 0.1 });
    expect(rTiro.ok).toBe(true);
    expect(rTiro.encerrado).toBe(true);
    expect(rTiro.vitoria).toBe(true);
    expect(rTiro.recompensas.berries).toBeGreaterThan(0);
    expect(playerService.obterEstado().berries).toBeGreaterThan(berriesAntes);
    expect(bountyManager.obterRecompensaCapitao()).toBeGreaterThan(bountyAntes);

    // Impede duplicação de recompensas do mesmo combate
    const duplicado = combatManager.finalizarComVitoria();
    expect(duplicado.ok).toBe(false);
  });

  it('6. Abordagem de embarcações exige distância 1 e reutiliza TacticalCombatEngine', () => {
    const patrulha = patrolManager.spawner.gerarPatrulhaParaRegiao('East Blue', { x: 35, y: 5 });
    const batalha = combatManager.iniciarCombate({
      navioJogador: shipManager.obterNavioJogador(),
      naviosInimigos: patrulha.embarcacoes,
      patrulha,
      distanciaInicial: 2
    });

    // Longe demais (distância 2) bloqueia abordagem
    const falhaDist = combatManager.executarAcao('abordar');
    expect(falhaDist.ok).toBe(false);

    // Aproxima para distância 1 e inicia abordagem
    batalha.distancia = 1;
    const resAbordagem = combatManager.executarAcao('abordar');
    expect(resAbordagem.ok).toBe(true);
    expect(resAbordagem.abordagemIniciada).toBe(true);
    expect(resAbordagem.unidadesInimigas.length).toBeGreaterThanOrEqual(2);

    // Reutiliza TacticalCombatEngine para resolver o combate de tripulações
    const tactical = new TacticalCombatEngine(10, 10);
    tactical.iniciarBatalha(
      playerService.obterEstado(),
      'abordagem_naval',
      () => 0.5,
      resAbordagem.unidadesInimigas
    );
    tactical.unidades.filter((u) => u.lado === 'inimigo').forEach((u) => {
      u.hpAtual = 0;
    });
    const fimTatico = tactical.avaliarResultadoBatalha();
    expect(fimTatico.vitoria).toBe(true);

    const fimNaval = combatManager.finalizarAbordagem(true, { rng: () => 0.2 });
    expect(fimNaval.vitoria).toBe(true);
    expect(fimNaval.recompensas.berries).toBeGreaterThan(0);
  });

  it('7. Fuga naval considera velocidade, casco, distância e clima, sem garantia automática', () => {
    const patrulha = patrolManager.spawner.gerarPatrulhaParaRegiao('East Blue', { x: 35, y: 5 });
    const batalha = combatManager.iniciarCombate({
      navioJogador: shipManager.obterNavioJogador(),
      naviosInimigos: patrulha.embarcacoes,
      patrulha,
      distanciaInicial: 2,
      clima: 'tempestade'
    });

    // Com rolagem alta (0.95), fuga não é automática e falha
    const falhaFuga = combatManager.executarAcao('tentar_fuga', { rng: () => 0.95 });
    expect(falhaFuga.ok).toBe(true);
    expect(falhaFuga.encerrado).toBe(false);

    // Com rolagem baixa (0.05), jogador escapa e encontro encerra como JOGADOR_ESCAPOU
    const sucessoFuga = combatManager.executarAcao('tentar_fuga', { rng: () => 0.05 });
    expect(sucessoFuga.ok).toBe(true);
    expect(sucessoFuga.encerrado).toBe(true);
    expect(sucessoFuga.fugiu).toBe(true);
    expect(encounterManager.obterEncontroAtivo()).toBeNull();
  });

  it('8. Persistência salva estado do navio, integridade, melhorias e impede duplicar combates concluídos', () => {
    const mapStorage = new Map();
    const storageMock = {
      getItem: (k) => (mapStorage.has(k) ? mapStorage.get(k) : null),
      setItem: (k, v) => mapStorage.set(k, String(v)),
      removeItem: (k) => mapStorage.delete(k)
    };
    const storage = new StorageService(bus, 'save_naval_test', storageMock);

    const navio = shipManager.obterNavioJogador();
    shipManager.stateManager.aplicarMelhoria('cascoReforcado');
    shipManager.aplicarDano(navio, 25);

    const patrulha = patrolManager.spawner.gerarPatrulhaParaRegiao('East Blue', { x: 35, y: 5 });
    combatManager.iniciarCombate({
      navioJogador: navio,
      naviosInimigos: patrulha.embarcacoes,
      patrulha,
      distanciaInicial: 1
    });
    patrulha.embarcacoes[0].cascoAtual = 5;
    combatManager.executarAcao('disparar_canhao', { rng: () => 0.1 });

    storage.salvar({
      cenaAtual: 'NavigationScene',
      jogador: playerService.obterEstado(),
      naval: {
        ...shipManager.serializar(),
        ...patrolManager.serializar(),
        ...encounterManager.serializar(),
        ...combatManager.serializar()
      }
    });

    const salvo = storage.carregar();
    const shipManager2 = new ShipManager({ bus });
    const patrolManager2 = new NavalPatrolManager({ bus, shipManager: shipManager2 });
    const encounterManager2 = new NavalEncounterManager({
      bus,
      patrolManager: patrolManager2,
      detectionManager: new ShipDetectionManager({ bus, patrolManager: patrolManager2 })
    });
    const combatManager2 = new NavalCombatManager({
      bus,
      shipManager: shipManager2,
      encounterManager: encounterManager2,
      playerService
    });

    shipManager2.restaurar(salvo.naval);
    patrolManager2.restaurar(salvo.naval);
    encounterManager2.restaurar(salvo.naval);
    combatManager2.restaurar(salvo.naval);

    const navioRestaurado = shipManager2.obterNavioJogador();
    expect(navioRestaurado.melhorias.cascoReforcado).toBe(true);
    expect(navioRestaurado.cascoMax).toBe(140);
    expect(navioRestaurado.cascoAtual).toBe(navio.cascoAtual);
    expect(encounterManager2.obterEncontroAtivo()).toBeNull();
    expect(combatManager2.combatesConcluidosIds.has(patrulha.id)).toBe(true);
  });
});
