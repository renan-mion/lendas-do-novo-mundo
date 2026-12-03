import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { InteractionManager } from '../src/world/interactions/InteractionManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { BountyManager } from '../src/systems/bounty/BountyManager.js';
import { WorldEventManager } from '../src/systems/world-events/WorldEventManager.js';
import { PatrolEncounterResolver } from '../src/systems/naval/patrols/PatrolEncounterResolver.js';
import { ShipDetectionManager } from '../src/systems/naval/detection/ShipDetectionManager.js';
import { NavalPatrolManager } from '../src/systems/naval/patrols/NavalPatrolManager.js';
import { ShipManager } from '../src/world/ships/ShipManager.js';
import { DevModeManager } from '../src/systems/dev/DevModeManager.js';
import { GameHudController } from '../src/ui/panels/GameHudController.js';
import { KeyboardMenuNavigator } from '../src/ui/navigation/KeyboardMenuNavigator.js';
import { LocationLabelRenderer } from '../src/rendering/ui/LocationLabelRenderer.js';
import { TIPOS_TILE, INFO_TILES } from '../src/world/tiles/TileCatalog.js';

describe('Etapa 20.2 — Refinamento da Exploração, Interações, Navegação por Teclado e Geração do Mundo', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Interação simplificada com estabelecimentos: exibe apenas indicador de porta e entra direto com E', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });

    const transicaoSpy = vi.fn();
    const dialogoSpy = vi.fn();
    bus.on(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, transicaoSpy);
    bus.on(EVENTOS_JOGO.DIALOGO_ABERTO, dialogoSpy);

    const interaction = new InteractionManager(foosha, { obterNpcEm: () => null }, playerService, bus, {
      entranceManager: mapManager.entranceManager,
      transitionManager: mapManager.transitionManager,
      worldState: mapManager.worldState
    });

    // Aproxima-se da porta do Partys Bar (56, 58)
    const alvo = interaction.atualizarAlvoProximo(56, 58, 'cima');
    expect(alvo?.tipo).toBe('entrada');
    expect(alvo?.rotuloCurto).toBe('🚪 Entrar — [E]');

    // Pressionar E entra diretamente no interior SEM abrir diálogo gigante de opções
    const res = interaction.interagir();
    expect(res.transicaoDireta).toBe(true);
    expect(transicaoSpy).toHaveBeenCalledTimes(1);
    expect(transicaoSpy.mock.calls[0][0].tipoInterior).toBe('taverna');
    expect(dialogoSpy).not.toHaveBeenCalled();

    // Afastar-se da porta limpa o alvo de interação
    const semAlvo = interaction.atualizarAlvoProximo(60, 60, 'baixo');
    expect(semAlvo).toBeNull();

    // Dentro da Taverna, os serviços (balcão) continuam funcionando normalmente
    const interiorTaverna = mapManager.carregarMapa('foosha_int_taverna', { tipoInterior: 'taverna' });
    const balcao = interiorTaverna.pontosInteresse.find((p) => p.idOriginal === 'obj_balcao_taverna');
    const intInterior = new InteractionManager(interiorTaverna, { obterNpcEm: () => null }, playerService, bus, {
      entranceManager: mapManager.entranceManager,
      transitionManager: mapManager.transitionManager,
      worldState: mapManager.worldState
    });
    intInterior.atualizarAlvoProximo(balcao.x, balcao.y, 'cima');
    const dialogoBalcao = intInterior.interagir();
    expect(dialogoBalcao.opcoes.length).toBeGreaterThanOrEqual(2);
  });

  it('2. Navegação completa por teclado: WASD/Setas, pular desabilitadas/ocultas, confirmar com Enter/E e cancelar com Escape', () => {
    const bus = new EventBus();
    const nav = new KeyboardMenuNavigator(bus);
    nav.iniciar();

    const container = document.createElement('div');
    const clickA = vi.fn();
    const clickB = vi.fn();
    const clickC = vi.fn();
    const onCancel = vi.fn();

    container.innerHTML = `
      <button type="button" id="opt-a">Opção A</button>
      <button type="button" id="opt-disabled" disabled>Opção Desabilitada</button>
      <button type="button" id="opt-hidden" class="oculto">Opção Oculta</button>
      <button type="button" id="opt-b">Opção B</button>
      <button type="button" id="opt-c">Opção C</button>
    `;
    document.body.appendChild(container);
    container.querySelector('#opt-a').addEventListener('click', clickA);
    container.querySelector('#opt-b').addEventListener('click', clickB);
    container.querySelector('#opt-c').addEventListener('click', clickC);

    nav.ativarContexto({
      id: 'menu_teste',
      container,
      seletorItens: 'button:not([disabled])',
      permiteCancelar: true,
      onCancelar: onCancel
    });

    // Opção inicial (A) destacada
    expect(container.querySelector('#opt-a').classList.contains('opcao-teclado-selecionada')).toBe(true);

    // Seta para baixo pula desabilitada e oculta, selecionando B
    nav.handleKeyDown({ code: 'ArrowDown', preventDefault: vi.fn(), stopPropagation: vi.fn() });
    expect(container.querySelector('#opt-b').classList.contains('opcao-teclado-selecionada')).toBe(true);

    // Tecla S move para C
    nav.handleKeyDown({ code: 'KeyS', preventDefault: vi.fn(), stopPropagation: vi.fn() });
    expect(container.querySelector('#opt-c').classList.contains('opcao-teclado-selecionada')).toBe(true);

    // Tecla E confirma C
    nav.handleKeyDown({ code: 'KeyE', repeat: false, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    expect(clickC).toHaveBeenCalledTimes(1);

    // Tecla Escape aciona cancelamento quando permitido
    nav.handleKeyDown({ code: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() });
    expect(onCancel).toHaveBeenCalledTimes(1);

    nav.destruir();
  });

  it('3. Renderização em alta definição dos nomes dos locais (LocationLabelRenderer)', () => {
    const textProps = {};
    const sceneMock = {
      add: {
        text: (x, y, txt, style) => {
          textProps.txt = txt;
          textProps.style = style;
          return {
            displayWidth: 80,
            displayHeight: 16,
            setOrigin() { return this; },
            setScale(s) { textProps.scale = s; return this; },
            setResolution(r) { textProps.resolution = r; return this; },
            setDepth() { return this; },
            setAlpha() { return this; },
            destroy: vi.fn()
          };
        },
        rectangle: () => ({
          setStrokeStyle() { return this; },
          setDepth() { return this; },
          setAlpha() { return this; },
          destroy: vi.fn()
        })
      },
      tweens: { add: vi.fn() }
    };

    // Remove camada DOM temporariamente para validar também o fallback Phaser HD
    document.getElementById('camada-rotulos-mundo')?.remove();
    const renderer = new LocationLabelRenderer(sceneMock, 22);
    const res = renderer.criarRotulo({ id: 'poi_taverna_partys', tipo: 'taverna', nome: 'Partys Bar (Taverna)', x: 56, y: 58 }, 32);

    expect(res.nivel).toBe('principal');
    expect(res.nomeCurto).toBe('Partys Bar');
    expect(textProps.resolution).toBeGreaterThanOrEqual(3);
    expect(textProps.scale).toBeLessThanOrEqual(0.5);
    expect(textProps.style.strokeThickness).toBeGreaterThanOrEqual(3);
  });

  it('4. Emboscadas raras, contextualizadas e regra obrigatória da Marinha (somente se procurado/recompensa > 0)', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const bountyManager = new BountyManager(bus);
    bountyManager.inicializarParaJogador(playerService.obterEstado(), 0); // Início da campanha: recompensa 0
    expect(bountyManager.estaProcurado()).toBe(false);

    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });

    const eventMgr = new WorldEventManager({ bus, playerService, bountyManager });

    // 4a. Na praça central da vila (60, 60), chance de emboscada é 0
    const chanceVila = eventMgr.chanceResolver.calcularChance({
      ilhaId: 'foosha_village',
      mapaDados: foosha,
      jogadorX: 60,
      jogadorY: 60
    });
    expect(chanceVila).toBe(0);

    // 4b. Na porta de construção (56, 58), chance é 0
    const chancePorta = eventMgr.chanceResolver.calcularChance({
      ilhaId: 'foosha_village',
      mapaDados: foosha,
      jogadorX: 56,
      jogadorY: 58
    });
    expect(chancePorta).toBe(0);

    // 4c. Em região isolada da Marinha, jogador SEM recompensa (0) NÃO sofre emboscada da Marinha
    const grupoSemBounty = eventMgr.spawner.selecionarGrupoHostil(
      'foosha_village',
      'reg_foosha_guarnicao',
      { recompensaCapitao: 0, procurado: false },
      () => 0.1
    );
    expect(grupoSemBounty?.faccao).not.toBe('marinheiro');

    // 4d. Quando o jogador passa a ser PROCURADO (recompensa ativa > 0), a Marinha pode persegui-lo
    bountyManager.inicializarParaJogador(playerService.obterEstado(), 5000000);
    expect(bountyManager.estaProcurado()).toBe(true);
    const grupoComBounty = eventMgr.spawner.selecionarGrupoHostil(
      'foosha_village',
      'reg_foosha_guarnicao',
      { recompensaCapitao: 5000000, procurado: true },
      () => 0.1
    );
    expect(grupoComBounty?.faccao).toBe('marinheiro');

    // 4e. Patrulhas navais da Marinha também respeitam a regra: ignoram jogador com recompensa 0
    const patrolResolver = new PatrolEncounterResolver();
    const reacaoSemBounty = patrolResolver.decidirReacaoPatrulha(
      { nome: 'Patrulha East Blue', comportamento: 'agressivo', probabilidadePerseguicao: 0.9 },
      { faccaoJogador: 'pirata', recompensaCapitao: 0, distancia: 1 }
    );
    expect(reacaoSemBounty.acao).toBe('ignorar');

    const shipMgr = new ShipManager({ bus });
    const patrolMgr = new NavalPatrolManager({ bus, shipManager: shipMgr });
    patrolMgr.garantirPatrulhaNaRegiao('East Blue', { x: 35, y: 5 }, { forcarSpawn: true, rng: () => 0.1 });
    const detMgr = new ShipDetectionManager({ bus, patrolManager: patrolMgr });
    const detSemBounty = detMgr.avaliarDeteccaoNaPosicao({
      posicaoJogador: { x: 35, y: 5 },
      regiao: 'East Blue',
      navioJogador: shipMgr.obterNavioJogador(),
      recompensaCapitao: 0,
      rng: () => 0.01
    });
    expect(detSemBounty.detectado).toBe(false);
  });

  it('5. Decisões obrigatórias nos eventos: modo normal bloqueia Fechar/Escape; modo Dev permite cancelar sem consequências', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const devModeManager = new DevModeManager({ playerService }, bus);

    const appMock = {
      playerService,
      devModeManager,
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

    const eventMgr = new WorldEventManager({ bus, playerService });
    const encontro = {
      id: 'evt_teste_obrigatorio',
      tipo: 'emboscada',
      ilhaId: 'foosha_village',
      grupo: { id: 'grp_bandidos_colina', nome: 'Bandidos da Colina', faccao: 'pirata' }
    };
    const dialogo = eventMgr.outcomeResolver.construirDialogoEncontro(encontro, {});
    hud.exibirDialogo(dialogo);

    // Modo normal: botão Fechar oculto, sem botão dev cancel, fecharDialogo() e Escape bloqueados
    expect(document.getElementById('btn-fechar-dialogo').classList.contains('oculto')).toBe(true);
    expect(document.getElementById('btn-dev-cancelar-evento')).toBeNull();
    expect(hud.fecharDialogo()).toBe(false);
    expect(hud.menuNavigator.tentarCancelar()).toBe(false);

    // Ativa Modo Desenvolvedor: botão de cancelamento de teste aparece e encerra sem gastar energia/berries
    const energiaAntes = playerService.obterEstado().energiaAtual;
    const berriesAntes = playerService.obterEstado().berries;
    devModeManager.alternarModo(true);

    const btnDevCancel = document.getElementById('btn-dev-cancelar-evento');
    expect(btnDevCancel).not.toBeNull();
    btnDevCancel.click();

    expect(hud.dialogoAtual).toBeNull();
    expect(playerService.obterEstado().energiaAtual).toBe(energiaAntes);
    expect(playerService.obterEstado().berries).toBe(berriesAntes);

    hud.menuNavigator.destruir();
  });

  it('6. Reorganização dos terrenos e obstáculos: árvores/arbustos não bloqueiam, apenas pedras/construções/oceano bloqueiam', () => {
    // Regras de colisão no catálogo
    expect(INFO_TILES[TIPOS_TILE.ARVORE].solido).toBe(false);
    expect(INFO_TILES[TIPOS_TILE.ARBUSTO].solido).toBe(false);
    expect(INFO_TILES[TIPOS_TILE.PALMEIRA].solido).toBe(false);
    expect(INFO_TILES[TIPOS_TILE.PEDRA].solido).toBe(true);
    expect(INFO_TILES[TIPOS_TILE.AGUA_PROFUNDA].solido).toBe(true);

    const mapManager = new MapManager();
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(foosha);

    let totalArvores = 0;
    let arvoresComColisao = 0;
    let totalPedras = 0;
    let pedrasSemColisao = 0;

    for (let y = 0; y < foosha.altura; y++) {
      for (let x = 0; x < foosha.largura; x++) {
        const obj = foosha.camadas.objetos[y][x];
        const col = foosha.camadas.colisao[y][x];
        if (obj === TIPOS_TILE.ARVORE || obj === TIPOS_TILE.ARBUSTO) {
          totalArvores += 1;
          if (col === 1) arvoresComColisao += 1;
        }
        if (obj === TIPOS_TILE.PEDRA) {
          totalPedras += 1;
          if (col === 0) pedrasSemColisao += 1;
        }
      }
    }

    // Florestas presentes e caminháveis; pedras raras (<2% da terra) e sólidas
    expect(totalArvores).toBeGreaterThan(200);
    expect(arvoresComColisao).toBe(0);
    expect(totalPedras).toBeLessThan(200);
    expect(pedrasSemColisao).toBe(0);

    // Todas as entradas/portas de construções permanecem 100% livres
    for (const ent of foosha.entradas) {
      expect(colisao.podeMoverPara(ent.coordOrigem.x, ent.coordOrigem.y)).toBe(true);
    }
  });
});
