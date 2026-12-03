import { describe, it, expect, beforeEach } from 'vitest';
import { BountyManager } from '../src/systems/bounty/BountyManager.js';
import { CrewBountyManager } from '../src/systems/crew/bounty/CrewBountyManager.js';
import { BountyBoardView } from '../src/ui/bounty/BountyBoardView.js';
import { BountyPosterView } from '../src/ui/bounty/BountyPosterView.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { IslandSizeResolver } from '../src/world/islands/IslandSizeResolver.js';
import { IslandRegistry } from '../src/world/islands/IslandRegistry.js';
import { IslandLoader } from '../src/world/islands/IslandLoader.js';
import { IslandStateManager } from '../src/world/islands/IslandStateManager.js';
import { TerritoryManager } from '../src/world/territories/TerritoryManager.js';
import { BossManager } from '../src/systems/bosses/BossManager.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Etapa 11 — Sistema de Recompensas, Procurados e Reputação', () => {
  let bus;
  let playerService;
  let bountyManager;
  let crewBountyManager;
  let crewSystem;
  let bossManager;

  beforeEach(() => {
    bus = new EventBus();
    playerService = new PlayerStateService(bus);
    bountyManager = new BountyManager(bus);
    crewBountyManager = new CrewBountyManager(bountyManager, bus);
    crewSystem = new CrewManagementSystem(bus);

    const sizeResolver = new IslandSizeResolver();
    const islandRegistry = new IslandRegistry(bus);
    const islandStateManager = new IslandStateManager(bus);
    const territoryManager = new TerritoryManager(bus);
    bossManager = new BossManager({
      islandRegistry,
      islandStateManager,
      territoryManager,
      sizeResolver,
      bus
    });
    const loader = new IslandLoader(islandRegistry, sizeResolver, bus);
    loader.carregarCatalogoPadrao();
    bossManager.sincronizarCatalogoIlhas();

    bountyManager.inicializarParaJogador(playerService.obterEstado());
  });

  it('deve manter dinheiro (Berries) e recompensa pela cabeça (Bounty) completamente independentes', () => {
    const jogador = playerService.obterEstado();
    const dinheiroInicial = jogador.berries;
    expect(bountyManager.obterRecompensaCapitao()).toBe(0);

    // Conquistar Vila Foosha concede dinheiro separado da primeira recompensa oficial pela cabeça
    const conquista = bossManager.registrarDerrotaChefePrincipal('foosha_village', 'pirata');
    jogador.berries += conquista.recompensas.berries;

    const resBounty = bountyManager.registrarConquistaIlha(jogador, {
      ilha: conquista.ilha,
      chefesDerrotadosCount: 2
    });

    expect(jogador.berries).toBe(dinheiroInicial + conquista.recompensas.berries);
    expect(resBounty.valorNovo).toBeGreaterThanOrEqual(1500000);
    expect(resBounty.valorNovo).not.toBe(conquista.recompensas.berries);

    // Gastar dinheiro na loja não altera nem pode usar a recompensa pela cabeça
    const bountyAntesCompra = bountyManager.obterRecompensaCapitao();
    expect(playerService.gastarBerries(1000)).toBe(true);
    expect(bountyManager.obterRecompensaCapitao()).toBe(bountyAntesCompra);
  });

  it('deve escalar o aumento da recompensa conforme categoria da ilha, nível do chefe e mar', () => {
    const jogador = playerService.obterEstado();

    const r1 = bountyManager.registrarConquistaIlha(jogador, {
      ilha: {
        id: 'foosha_village',
        nome: 'Vila Foosha',
        categoriaTamanho: 'ilhota',
        nivelChefe: 6,
        dificuldadeGeral: 'iniciante',
        mar: 'east_blue',
        chefePrincipal: { nome: 'Capitão Garrick' }
      }
    });

    const r2 = bountyManager.registrarConquistaIlha(jogador, {
      ilha: {
        id: 'shells_town',
        nome: 'Shells Town',
        categoriaTamanho: 'ilha_pequena',
        nivelChefe: 15,
        dificuldadeGeral: 'moderada',
        mar: 'east_blue',
        chefePrincipal: { nome: 'Capitão Morgan' }
      }
    });

    const r3 = bountyManager.registrarConquistaIlha(jogador, {
      ilha: {
        id: 'alabasta',
        nome: 'Alabasta',
        categoriaTamanho: 'ilha_media',
        nivelChefe: 28,
        dificuldadeGeral: 'desafiadora',
        mar: 'paradise',
        chefePrincipal: { nome: 'Crocodile' }
      }
    });

    expect(r2.aumento).toBeGreaterThan(r1.aumento);
    expect(r3.aumento).toBeGreaterThan(r2.aumento);
  });

  it('deve calcular recompensas individuais proporcionais para integrantes da tripulação sem ultrapassar o capitão', () => {
    const jogador = playerService.obterEstado();
    jogador.berries = 50000;

    crewSystem.recrutar(jogador, 'crew_koby_cadete');
    crewSystem.recrutar(jogador, 'crew_yassop_atirador');
    const membros = crewSystem.obterEstado().membros;

    // Antes do capitão ter recompensa, tripulantes também possuem 0
    crewBountyManager.sincronizarTripulacao(membros);
    expect(crewBountyManager.obterRecompensaMembro('crew_koby_cadete')).toBe(0);

    // Após conquista do capitão, cada tripulante recebe recompensa individual proporcional à sua força/habilidades
    bountyManager.registrarConquistaIlha(jogador, {
      ilha: {
        id: 'foosha_village',
        nome: 'Vila Foosha',
        categoriaTamanho: 'ilhota',
        nivelChefe: 6,
        dificuldadeGeral: 'iniciante',
        mar: 'east_blue',
        chefePrincipal: { nome: 'Capitão Garrick' }
      }
    });

    crewBountyManager.registrarParticipacaoConquista(membros, 'Vila Foosha');
    const bountyCapitao = bountyManager.obterRecompensaCapitao();
    const bountyKoby = crewBountyManager.obterRecompensaMembro('crew_koby_cadete');
    const bountyRico = crewBountyManager.obterRecompensaMembro('crew_yassop_atirador');

    expect(bountyKoby).toBeGreaterThan(0);
    expect(bountyRico).toBeGreaterThan(bountyKoby); // Rico tem mais força/destreza que Koby
    expect(bountyRico).toBeLessThan(bountyCapitao);
    expect(bountyKoby).toBeLessThan(bountyCapitao);
  });

  it('deve registrar histórico completo, consultas de reação do mundo e renderizar cartazes de procurados', () => {
    const jogador = playerService.obterEstado();
    const reacaoInicial = bountyManager.consultarReacaoMundo(jogador);
    expect(reacaoInicial.reconhecidoPorCivis).toBe(false);

    bountyManager.registrarEventoNotorio(jogador, {
      tipoEvento: 'ataque_navio_marinha',
      motivo: 'Afundou fragata de patrulha no East Blue'
    });

    const historico = bountyManager.history.listar();
    expect(historico).toHaveLength(1);
    expect(historico[0].motivo).toContain('Afundou fragata');

    const reacaoAtualizada = bountyManager.consultarReacaoMundo(jogador);
    expect(reacaoAtualizada.hostilidadeMarinha).toBeGreaterThanOrEqual(2);

    const posterView = new BountyPosterView();
    const htmlCartaz = posterView.renderizarCartaz(bountyManager.cartazCapitao);
    expect(htmlCartaz).toContain('PROCURADO');
    expect(htmlCartaz).toContain(jogador.nome);
    expect(htmlCartaz).toContain('Afundou fragata');

    const boardView = new BountyBoardView();
    const htmlQuadro = boardView.renderizarQuadro({
      cartazCapitao: bountyManager.cartazCapitao,
      cartazesTripulacao: [],
      historico,
      reacaoMundo: reacaoAtualizada
    });
    expect(htmlQuadro).toContain('Histórico de Notoriedade');
  });

  it('deve persistir recompensa do capitão, tripulantes, histórico e dados dos cartazes no save', () => {
    const jogador = playerService.obterEstado();
    jogador.berries = 20000;
    crewSystem.recrutar(jogador, 'crew_koby_cadete');

    bountyManager.registrarConquistaIlha(jogador, {
      ilha: {
        id: 'foosha_village',
        nome: 'Vila Foosha',
        categoriaTamanho: 'ilhota',
        nivelChefe: 6,
        dificuldadeGeral: 'iniciante',
        mar: 'east_blue',
        chefePrincipal: { nome: 'Capitão Garrick' }
      }
    });
    crewBountyManager.registrarParticipacaoConquista(crewSystem.obterEstado().membros, 'Vila Foosha');

    const mapaStorage = new Map();
    const storageMock = {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    };
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, storageMock);

    storage.salvar({
      cenaAtual: 'ExplorationScene',
      jogador,
      tripulacao: crewSystem.obterEstado(),
      bounty: bountyManager.serializar(),
      crewBounty: crewBountyManager.serializar()
    });

    const carregado = storage.carregar();

    const novoBounty = new BountyManager();
    const novoCrewBounty = new CrewBountyManager(novoBounty);
    novoBounty.restaurar(carregado.bounty);
    novoCrewBounty.restaurar(carregado.crewBounty);

    expect(novoBounty.obterRecompensaCapitao()).toBe(bountyManager.obterRecompensaCapitao());
    expect(novoBounty.history.listar().length).toBeGreaterThanOrEqual(2);
    expect(novoCrewBounty.obterRecompensaMembro('crew_koby_cadete')).toBe(
      crewBountyManager.obterRecompensaMembro('crew_koby_cadete')
    );

    const htmlReconstruido = new BountyPosterView().renderizarCartaz(novoBounty.cartazCapitao);
    expect(htmlReconstruido).toContain(jogador.nome);
  });
});
