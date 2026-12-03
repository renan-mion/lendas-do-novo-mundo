import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus } from '../src/core/EventBus.js';
import { CHAVES_CENAS } from '../src/core/SceneManager.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { OceanWorldGenerator } from '../src/systems/navigation/OceanWorldGenerator.js';
import { RouteAndPoseSystem } from '../src/systems/navigation/RouteAndPoseSystem.js';
import { ShipStateService, CONDICOES_CLIMA } from '../src/systems/navigation/ShipStateService.js';
import { IslandDiscoveryManager, ESTADOS_DESCOBERTA_ILHA } from '../src/systems/navigation/IslandDiscoveryManager.js';
import { NavigationInstrumentSystem, TIPOS_INSTRUMENTO } from '../src/systems/navigation/NavigationInstrumentSystem.js';
import { UniqueEventTracker } from '../src/systems/events/UniqueEventTracker.js';
import { MaritimeEventManager } from '../src/systems/navigation/MaritimeEventManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { DevModeManager } from '../src/systems/dev/DevModeManager.js';
import { SaveManager } from '../src/persistence/SaveManager.js';
import { GameHudController } from '../src/ui/panels/GameHudController.js';
import { TILES_OCEANO } from '../src/world/tiles/OceanTileCatalog.js';
import mundoDados from '../src/data/world/mundo_one_piece.json';

describe('Etapa 20.5 — Grande Oceano, Descoberta Gradual, Bússola, Log Pose, Eternal Pose e Eventos Únicos', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Mundo marítimo drasticamente ampliado (210x130) com ilhas distantes e descoberta gradual persistente', () => {
    const bus = new EventBus();
    const gen = new OceanWorldGenerator();
    const mapa = gen.gerar(mundoDados, () => 0.5);

    // Mundo 25x maior que a grade antiga 42x26
    expect(mapa.largura).toBe(210);
    expect(mapa.altura).toBe(130);
    expect(mapa.largura * mapa.altura).toBe(27300);

    // Verifica que ilhas vizinhas estão distantes entre si (fora do viewport simultâneo)
    const foosha = mapa.ilhasPorId.foosha_village;
    const shells = mapa.ilhasPorId.shells_town;
    const distFooshaShells = Math.hypot(foosha.x - shells.x, foosha.y - shells.y);
    expect(distFooshaShells).toBeGreaterThanOrEqual(15);

    // Nova campanha: apenas Vila Foosha inicia visitada; demais ilhas permanecem desconhecidas
    const discovery = new IslandDiscoveryManager(bus);
    discovery.inicializarNovaCampanha(foosha);
    expect(discovery.obterEstado('foosha_village')).toBe(ESTADOS_DESCOBERTA_ILHA.VISITADA);
    expect(discovery.obterEstado('shells_town')).toBe(ESTADOS_DESCOBERTA_ILHA.DESCONHECIDA);
    expect(discovery.obterEstado('alabasta')).toBe(ESTADOS_DESCOBERTA_ILHA.DESCONHECIDA);
    expect(discovery.listarDescobertas()).toHaveLength(1);

    // Ao navegar perto de Shells Town (distância 5 <= raioDeteccao 6), ela muda para DETECTADA (sem revelar nome completo)
    discovery.atualizarPercepcao(mapa, shells.x + 5, shells.y);
    expect(discovery.obterEstado('shells_town')).toBe(ESTADOS_DESCOBERTA_ILHA.DETECTADA);
    expect(discovery.foiDescoberta('shells_town')).toBe(false);
    expect(discovery.listarDescobertas().some((i) => i.id === 'shells_town')).toBe(false);

    // Ao se aproximar (distância 2 <= raioDescoberta 2), torna-se DESCOBERTA e entra no Diário
    discovery.atualizarPercepcao(mapa, shells.x + 2, shells.y);
    expect(discovery.obterEstado('shells_town')).toBe(ESTADOS_DESCOBERTA_ILHA.DESCOBERTA);
    expect(discovery.listarDescobertas().some((i) => i.id === 'shells_town')).toBe(true);

    // Persistência: serializar e restaurar mantém exatamente os estados descobertos e oculta desconhecidas
    const snap = discovery.serializar();
    const discovery2 = new IslandDiscoveryManager();
    discovery2.restaurar(snap);
    expect(discovery2.obterEstado('foosha_village')).toBe(ESTADOS_DESCOBERTA_ILHA.VISITADA);
    expect(discovery2.obterEstado('shells_town')).toBe(ESTADOS_DESCOBERTA_ILHA.DESCOBERTA);
    expect(discovery2.obterEstado('alabasta')).toBe(ESTADOS_DESCOBERTA_ILHA.DESCONHECIDA);
  });

  it('2. Instrumentos: Bússola fora da Grand Line (sem GPS), Log Pose na Grand Line e múltiplos Eternal Poses individuais', () => {
    const bus = new EventBus();
    const discovery = new IslandDiscoveryManager(bus);
    const foosha = mundoDados.ilhas.find((i) => i.id === 'foosha_village');
    discovery.inicializarNovaCampanha(foosha);

    const inst = new NavigationInstrumentSystem(mundoDados, bus);

    // 2a. Fora da Grand Line: Bússola mostra orientação cardeal e NÃO revela destinos desconhecidos
    const leituraBlue = inst.consultarOrientacao({
      x: 185,
      y: 22,
      direcaoNavio: 'esquerda',
      regiao: 'East Blue',
      discoveryManager: discovery
    });
    expect(leituraBlue.instrumento).toBe(TIPOS_INSTRUMENTO.BUSSOLA);
    expect(leituraBlue.operacional).toBe(true);
    expect(leituraBlue.direcaoApontada).toContain('Oeste');
    expect(leituraBlue.revelaDestino).toBe(false);
    expect(leituraBlue.ilhaDestinoId).toBeUndefined();

    // 2b. Dentro da Grand Line: Bússola convencional sofre interferência magnética e não substitui Log Pose
    const bussolaGrandLine = inst.consultarOrientacao({
      x: 120,
      y: 64,
      direcaoNavio: 'direita',
      regiao: 'Grand Line (Paraíso)',
      discoveryManager: discovery
    });
    expect(bussolaGrandLine.operacional).toBe(false);
    expect(bussolaGrandLine.magnetismoInstavel).toBe(true);

    // 2c. Log Pose na Grand Line: calibra nos Cabos Gêmeos, aponta direção magnética sem revelar nome de ilha desconhecida
    inst.concederLogPose('Cabos Gêmeos');
    inst.registrarChegadaIlhaGrandLine('twin_cape', 0); // aponta para little_garden (ainda desconhecida)
    inst.selecionarInstrumento(TIPOS_INSTRUMENTO.LOG_POSE, 'Grand Line (Paraíso)');
    const leituraLog = inst.consultarOrientacao({
      x: 115,
      y: 64,
      direcaoNavio: 'direita',
      regiao: 'Grand Line (Paraíso)',
      discoveryManager: discovery
    });
    expect(leituraLog.operacional).toBe(true);
    expect(leituraLog.estabilizado).toBe(true);
    expect(leituraLog.nomeDestino).toBe('Ilha Magnética Desconhecida');
    expect(leituraLog.revelaDestino).toBe(false);

    // Ao descobrir Little Garden, o Log Pose exibe seu nome e suporta alternar rota ramificada
    discovery.marcarEstado(mundoDados.ilhas.find((i) => i.id === 'little_garden'), ESTADOS_DESCOBERTA_ILHA.DESCOBERTA);
    const leituraLogConhecida = inst.consultarOrientacao({
      x: 115,
      y: 64,
      direcaoNavio: 'direita',
      regiao: 'Grand Line (Paraíso)',
      discoveryManager: discovery
    });
    expect(leituraLogConhecida.nomeDestino).toBe('Little Garden');
    expect(inst.alternarRotaLogPose()).toBe('drum_island');

    // Em ilha que exige estabilização (Little Garden = 3 turnos), aguarda estabilização
    inst.registrarChegadaIlhaGrandLine('little_garden');
    expect(inst.logPose.estabilizado).toBe(false);
    inst.avancarEstabilizacaoLogPose(3);
    expect(inst.logPose.estabilizado).toBe(true);

    // 2d. Eternal Pose: múltiplos destinos independentes sem mudar ao visitar outras ilhas
    expect(inst.adquirirEternalPose('alabasta', 'Mercador').ok).toBe(true);
    expect(inst.adquirirEternalPose('water_seven', 'Recompensa').ok).toBe(true);
    expect(inst.listarEternalPoses()).toHaveLength(2);

    inst.selecionarEternalPose('alabasta');
    const leituraEp1 = inst.consultarOrientacao({ x: 115, y: 64, regiao: 'Grand Line (Paraíso)' });
    expect(leituraEp1.ilhaDestinoId).toBe('alabasta');

    inst.selecionarEternalPose('water_seven');
    const leituraEp2 = inst.consultarOrientacao({ x: 115, y: 64, regiao: 'Grand Line (Paraíso)' });
    expect(leituraEp2.ilhaDestinoId).toBe('water_seven');
    // Visitar outra ilha da Grand Line NÃO altera os destinos dos Eternal Poses
    inst.registrarChegadaIlhaGrandLine('drum_island');
    expect(inst.listarEternalPoses().map((e) => e.ilhaId)).toEqual(['alabasta', 'water_seven']);
  });

  it('3. Velocidade real das embarcações, clima e aceleração de cruzeiro afetam o tempo de viagem', () => {
    const shipService = new ShipStateService();
    const est = shipService.obterEstado();

    est.velocidadeBase = 135; // Bote
    est.climaAtual = CONDICOES_CLIMA.CEU_LIMPO;
    const msBote = shipService.calcularDuracaoPassoMs();

    est.velocidadeBase = 165; // Bergantim mais rápido
    const msBergantim = shipService.calcularDuracaoPassoMs();
    expect(msBergantim).toBeLessThan(msBote);

    shipService.definirVelocidadeCruzeiro(2);
    const msCruzeiro = shipService.calcularDuracaoPassoMs();
    expect(msCruzeiro).toBeLessThan(msBergantim);

    const reg = shipService.registrarMilhaNavegada(5);
    expect(reg.milhasNavegadas).toBe(5);
    expect(reg.horasViagem).toBeGreaterThan(0);
  });

  it('4. Eventos únicos por local: não repetem recompensas, permitem eventos distintos no mesmo local e persistem no save', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const shipService = new ShipStateService(bus);
    const route = new RouteAndPoseSystem(mundoDados);
    const tracker = new UniqueEventTracker(bus);
    const eventMgr = new MaritimeEventManager(playerService, shipService, route, bus, {
      uniqueEventTracker: tracker
    });
    const mapa = new OceanWorldGenerator().gerar(mundoDados, () => 0.5);

    const jogador = playerService.obterEstado();
    const berriesAntes = jogador.berries;
    shipService.obterEstado().suprimentos = 50;

    // 1) Primeiro evento no local (180, 22): recuperar_suprimentos
    const evt1 = eventMgr.avaliarTile(TILES_OCEANO.NAUFRAGIO, 180, 22, mapa, vi.fn());
    expect(evt1).not.toBeNull();
    expect(evt1.obrigatorio).toBe(true);
    expect(evt1.permiteFechar).toBe(false);

    const opRecuperar = evt1.opcoes.find((o) => o.rotulo.includes('Recuperar suprimentos'));
    expect(opRecuperar).toBeDefined();
    opRecuperar.executar();
    expect(jogador.berries).toBe(berriesAntes + 900);
    expect(shipService.obterEstado().suprimentos).toBe(70);

    // 2) Ao retornar ao MESMO local (180, 22), "Recuperar suprimentos" NÃO aparece mais,
    //    mas o evento distinto "Investigar cabine submersa" continua disponível!
    const evt2 = eventMgr.avaliarTile(TILES_OCEANO.NAUFRAGIO, 180, 22, mapa, vi.fn());
    expect(evt2).not.toBeNull();
    expect(evt2.opcoes.some((o) => o.rotulo.includes('Recuperar suprimentos'))).toBe(false);
    const opInvestigar = evt2.opcoes.find((o) => o.rotulo.includes('Investigar cabine'));
    expect(opInvestigar).toBeDefined();
    opInvestigar.executar();
    expect(jogador.xp).toBeGreaterThan(0);

    // 3) Com ambos os eventos concluídos no local, retornar ao local não oferece nada novamente
    const evt3 = eventMgr.avaliarTile(TILES_OCEANO.NAUFRAGIO, 180, 22, mapa, vi.fn());
    expect(evt3).toBeNull();

    // 4) Salvar e carregar preserva exatamente a conclusão dos eventos únicos
    const mem = new Map();
    const saveMgr = new SaveManager({
      storageBackend: {
        gravar: async (k, v) => { mem.set(k, v); return true; },
        ler: async (k) => mem.get(k) ?? null,
        remover: async (k) => mem.delete(k),
        listarChaves: async () => [...mem.keys()]
      }
    });
    await saveMgr.salvarSlot('slot_1', {
      jogador: playerService.obterEstado(),
      navio: shipService.obterEstado(),
      navegacaoMundo: {
        eventosUnicos: tracker.serializar()
      }
    });
    const carregado = await saveMgr.carregarSlot('slot_1');
    const trackerRestaurado = new UniqueEventTracker();
    trackerRestaurado.restaurar(carregado.dados.navegacaoMundo.eventosUnicos);
    expect(trackerRestaurado.estaConcluido('oceano_180_22', 'recuperar_suprimentos')).toBe(true);
    expect(trackerRestaurado.estaConcluido('oceano_180_22', 'investigar_destrocos')).toBe(true);
    expect(trackerRestaurado.podeExecutar('oceano_180_22', 'recuperar_suprimentos').permitido).toBe(false);
  });

  it('5. Decisões obrigatórias nos eventos marítimos: sem botão Fechar/ESC no modo normal; cancelamento disponível apenas no Modo Dev', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const shipService = new ShipStateService(bus);
    const devMgr = new DevModeManager({ playerService }, bus);
    const route = new RouteAndPoseSystem(mundoDados);
    const eventMgr = new MaritimeEventManager(playerService, shipService, route, bus);
    const mapa = new OceanWorldGenerator().gerar(mundoDados, () => 0.5);

    const appMock = {
      playerService,
      shipService,
      devModeManager: devMgr,
      crewSystem: new CrewManagementSystem(bus),
      questManager: new QuestManager(bus),
      reputationSystem: new ReputationAndWorldSystem(bus),
      islandDiscoveryManager: new IslandDiscoveryManager(bus),
      navigationInstrumentSystem: new NavigationInstrumentSystem(mundoDados, bus),
      uniqueEventTracker: new UniqueEventTracker(bus),
      sceneManager: { cenaAtual: CHAVES_CENAS.NAVIGATION, irPara: vi.fn() },
      obterCenaAtiva: () => null,
      dataLoader: { cache: catalogos }
    };
    const hud = new GameHudController(appMock, bus);
    hud.iniciar();

    const evtNaufragio = eventMgr.avaliarTile(TILES_OCEANO.NAUFRAGIO, 175, 25, mapa, vi.fn());
    hud.exibirDialogo(evtNaufragio);

    // Modo normal: botão Fechar oculto, Escape bloqueado, sem botão Dev Cancel
    expect(document.getElementById('btn-fechar-dialogo').classList.contains('oculto')).toBe(true);
    expect(document.getElementById('btn-dev-cancelar-evento')).toBeNull();
    expect(hud.fecharDialogo()).toBe(false);
    expect(hud.menuNavigator.tentarCancelar()).toBe(false);

    // Ativar Modo Desenvolvedor exibe o botão de cancelamento de teste
    devMgr.alternarModo(true);
    const btnDev = document.getElementById('btn-dev-cancelar-evento');
    expect(btnDev).not.toBeNull();
    btnDev.click();
    expect(hud.dialogoAtual).toBeNull();

    hud.menuNavigator.destruir();
  });
});
