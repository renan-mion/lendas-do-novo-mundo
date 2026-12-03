import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { PathfinderAStar } from '../src/systems/combat/PathfinderAStar.js';
import { AmbushFormationResolver } from '../src/systems/combat/AmbushFormationResolver.js';
import { WorldCombatBoardAdapter } from '../src/systems/combat/WorldCombatBoardAdapter.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { EnemyFinisherManager, DECISOES_FINALIZACAO } from '../src/systems/combat/EnemyFinisherManager.js';
import { WorldCombatController } from '../src/scenes/exploration/WorldCombatController.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { BountyManager } from '../src/systems/bounty/BountyManager.js';
import { ShipManager } from '../src/world/ships/ShipManager.js';
import { ShipShopService } from '../src/world/ships/ShipShopService.js';
import { LocationLabelRenderer } from '../src/rendering/ui/LocationLabelRenderer.js';
import { GameHudController } from '../src/ui/panels/GameHudController.js';
import { TIPOS_TILE } from '../src/world/tiles/TileCatalog.js';

function criarSceneExploracaoMock(mapaDados, colisao) {
  const spritesCriados = [];
  const textosCriados = [];
  const retangulosCriados = [];

  const scene = {
    mapaAtual: mapaDados,
    collisionManager: colisao,
    textureFactory: { gerarSpritesheetPersonagem: vi.fn() },
    cameraController: {
      definirZoom: vi.fn(),
      centralizarImediatamente: vi.fn()
    },
    playerController: {
      tileX: 60,
      tileY: 60,
      direcao: 'baixo',
      sprite: {
        x: 60 * 32 + 16,
        y: 60 * 32 + 16,
        setDepth() { return this; }
      },
      animations: {
        reproduzirCaminhada: vi.fn(),
        reproduzirRepouso: vi.fn(),
        reproduzirAtaque: (_spr, cb) => cb?.()
      },
      definirBloqueioDialogo: vi.fn(),
      atualizarProfundidade: vi.fn()
    },
    input: {
      on: vi.fn(),
      off: vi.fn()
    },
    add: {
      sprite: (x, y) => {
        const s = {
          x,
          y,
          angle: 0,
          alpha: 1,
          setDepth() { return this; },
          setAlpha(a) { this.alpha = a; return this; },
          setAngle(a) { this.angle = a; return this; },
          destroy: vi.fn()
        };
        spritesCriados.push(s);
        return s;
      },
      rectangle: (x, y, w, h, cor, alpha) => {
        const r = {
          x,
          y,
          w,
          h,
          cor,
          alpha,
          setDepth() { return this; },
          setStrokeStyle() { return this; },
          setVisible() { return this; },
          setPosition() { return this; },
          setDisplaySize() { return this; },
          destroy: vi.fn()
        };
        retangulosCriados.push(r);
        return r;
      },
      text: (x, y, txt) => {
        const t = {
          x,
          y,
          txt,
          setOrigin() { return this; },
          setDepth() { return this; },
          destroy: vi.fn()
        };
        textosCriados.push(t);
        return t;
      }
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
    _spritesCriados: spritesCriados,
    _textosCriados: textosCriados,
    _retangulosCriados: retangulosCriados
  };
  return scene;
}

describe('Etapa 20.3 — Combate Integrado no Mapa, Animações A*, Finalização, Rótulos HD, Missões Iniciais e Estaleiro', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Emboscada posiciona inimigos ao redor do jogador no mesmo mapa real, sem sobreposição nem obstáculos', () => {
    const mapManager = new MapManager();
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(foosha);
    const formation = new AmbushFormationResolver();

    const inimigos = [
      { id: 'ini_1', nome: 'Bandido A', hpAtual: 20, hpMax: 20 },
      { id: 'ini_2', nome: 'Bandido B', hpAtual: 20, hpMax: 20 },
      { id: 'ini_3', nome: 'Bandido C', hpAtual: 20, hpMax: 20 }
    ];

    const posicionados = formation.posicionarInimigosAoRedor({
      mapaDados: foosha,
      collisionManager: colisao,
      jogadorX: 60,
      jogadorY: 60,
      inimigos
    });

    const coordsUsadas = new Set(['60,60']);
    for (const ini of posicionados) {
      const k = `${ini.x},${ini.y}`;
      expect(coordsUsadas.has(k)).toBe(false);
      coordsUsadas.add(k);
      expect(colisao.podeMoverPara(ini.x, ini.y)).toBe(true);
      expect(foosha.camadas.terreno[ini.y][ini.x]).not.toBe(TIPOS_TILE.AGUA_PROFUNDA);
      const dist = Math.hypot(ini.x - 60, ini.y - 60);
      expect(dist).toBeGreaterThanOrEqual(1.5);
      expect(dist).toBeLessThanOrEqual(6);
    }
  });

  it('2. Combate tático integrado no mapa real usa A* para contornar obstáculos sólidos e anima movimentação contínua', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(foosha);

    // Coloca uma pedra sólida em (61, 60) para testar contorno A* até (62, 60)
    foosha.camadas.objetos[60][61] = TIPOS_TILE.PEDRA;
    foosha.camadas.colisao[60][61] = 1;

    const sceneMock = criarSceneExploracaoMock(foosha, colisao);
    const finisherMgr = new EnemyFinisherManager({ bus });
    const worldCombat = new WorldCombatController(sceneMock, {
      bus,
      playerService,
      enemyFinisherManager: finisherMgr
    });

    await worldCombat.iniciarCombateNoMundo({ tipoEncontro: 'bando_pirata' });
    expect(worldCombat.estaAtivo()).toBe(true);
    expect(worldCombat.engine.obterJogador().x).toBe(60);
    expect(worldCombat.engine.obterJogador().y).toBe(60);

    // Célula bloqueada (61, 60) NÃO pode ser alcançável; (62, 60) É alcançável contornando via A*
    const validas = worldCombat.engine.calcularCelulasValidas();
    expect(validas.some((c) => c.x === 61 && c.y === 60)).toBe(false);
    expect(validas.some((c) => c.x === 62 && c.y === 60)).toBe(true);

    const caminho = worldCombat.boardAdapter.encontrarCaminhoMovimento(
      worldCombat.engine.obterJogador(),
      62,
      60,
      (x, y) => worldCombat.engine.obterUnidadeEm(x, y)
    );
    expect(caminho.length).toBe(4); // Contorna a pedra em (61, 60)
    expect(caminho.some((p) => p.x === 61 && p.y === 60)).toBe(false);

    // Executa clique de movimentação animada e valida animação direcional de caminhada + posição final
    await worldCombat.executarCliqueCelula(62, 60);
    expect(sceneMock.playerController.animations.reproduzirCaminhada).toHaveBeenCalled();
    expect(sceneMock.playerController.animations.reproduzirRepouso).toHaveBeenCalled();
    expect(sceneMock.playerController.tileX).toBe(62);
    expect(sceneMock.playerController.tileY).toBe(60);
  });

  it('3. Decisão pós-vitória (Matar, Deixar Fugir, Deixar Inconsciente) com visuais distintos e sem duplicação', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const repSystem = new ReputationAndWorldSystem(bus);
    const bountyMgr = new BountyManager(bus);
    const finisherMgr = new EnemyFinisherManager({
      bus,
      reputationSystem: repSystem,
      bountyManager: bountyMgr
    });

    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(foosha);
    const sceneMock = criarSceneExploracaoMock(foosha, colisao);

    const worldCombat = new WorldCombatController(sceneMock, {
      bus,
      playerService,
      enemyFinisherManager: finisherMgr
    });

    let payloadFinalizacao = null;
    bus.on('combate:finalizacao_solicitada', (p) => {
      payloadFinalizacao = p;
    });

    await worldCombat.iniciarCombateNoMundo({
      tipoEncontro: 'bando_pirata',
      encontroDados: {
        unidadesInimigas: [
          { id: 'ini_m', nome: 'Pirata A', lado: 'inimigo', hpAtual: 1, hpMax: 20, defesa: 8, movimentoMax: 4, danoBase: 4 },
          { id: 'ini_f', nome: 'Pirata B', lado: 'inimigo', hpAtual: 1, hpMax: 20, defesa: 8, movimentoMax: 4, danoBase: 4 },
          { id: 'ini_i', nome: 'Pirata C', lado: 'inimigo', hpAtual: 1, hpMax: 20, defesa: 8, movimentoMax: 4, danoBase: 4 }
        ]
      }
    });

    // Derrota todos os inimigos e dispara o fluxo de finalização
    for (const u of worldCombat.engine.unidades) {
      if (u.lado === 'inimigo') u.hpAtual = 0;
    }
    worldCombat.verificarEncerramento();
    expect(payloadFinalizacao).not.toBeNull();
    expect(worldCombat.aguardandoFinalizacao).toBe(true);

    // Aplica uma decisão diferente para cada inimigo
    await payloadFinalizacao.confirmarDecisoes({
      ini_m: DECISOES_FINALIZACAO.MATAR,
      ini_f: DECISOES_FINALIZACAO.DEIXAR_FUGIR,
      ini_i: DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE
    });

    // Verifica que Zzz... foi renderizado para o inconsciente e consequências foram registradas
    expect(sceneMock._textosCriados.some((t) => t.txt === 'Zzz...')).toBe(true);
    expect(finisherMgr.registroDecisoes).toHaveLength(3);
    expect(finisherMgr.sobreviventesFugitivos).toHaveLength(1);
    expect(finisherMgr.sobreviventesFugitivos[0].inimigoId).toBe('ini_f');
    expect(worldCombat.estaAtivo()).toBe(false);

    // Não permite finalizar o mesmo inimigo uma segunda vez
    const dup = finisherMgr.aplicarDecisao(
      { id: 'ini_m', nome: 'Pirata A' },
      DECISOES_FINALIZACAO.MATAR,
      { combateId: worldCombat.combateId }
    );
    expect(dup.ok).toBe(false);
  });

  it('4. Rótulos dos locais renderizados em camada DOM HD nativa sincronizada à câmera', () => {
    const renderer = new LocationLabelRenderer({ game: { canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }) } } });
    const criado = renderer.criarRotulo(
      { id: 'poi_taverna_partys', tipo: 'taverna', nome: 'Partys Bar (Taverna)', x: 56, y: 58 },
      32
    );

    expect(criado.modoRender).toBe('dom_hd');
    expect(document.querySelectorAll('#camada-rotulos-mundo .rotulo-local-hd')).toHaveLength(1);

    const visiveis = renderer.atualizarPosicoesTela({
      worldView: { x: 1600, y: 1600, width: 640, height: 360, right: 2240, bottom: 1960 }
    });
    expect(visiveis).toBe(1);
    expect(criado.elementoDom.style.display).toBe('block');
    renderer.limpar();
    expect(document.querySelectorAll('#camada-rotulos-mundo .rotulo-local-hd')).toHaveLength(0);
  });

  it('5. Duas missões principais iniciais, Diário automático e subobjetivos únicos de recrutamento (6 funções)', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const crewSystem = new CrewManagementSystem(bus);
    const questManager = new QuestManager(bus);

    playerService.obterEstado().berries = 20000;
    playerService.obterEstado().nivel = 5;
    questManager.inicializarCampanha();

    const diario = questManager.obterDiarioEstruturado();
    expect(diario.principais.some((m) => m.id === 'mq_consiga_um_barco')).toBe(true);
    expect(diario.principais.some((m) => m.id === 'mq_recrute_companheiros')).toBe(true);

    // Recruta 1 Navegador (Koby) -> 1/6
    const r1 = crewSystem.recrutar(playerService.obterEstado(), 'crew_koby_cadete');
    expect(r1.ok).toBe(true);
    questManager.avaliarProgresso({ membrosTripulacao: crewSystem.obterEstado().membros }, playerService, null, null);
    let mRec = questManager.obterDiarioEstruturado().principais.find((m) => m.id === 'mq_recrute_companheiros');
    expect(mRec.progressoFeito).toBe(1);
    expect(mRec.progressoTotal).toBe(6);

    // Recruta um SEGUNDO Navegador (Bruno) -> NÃO deve contar como 2/6!
    const rDup = crewSystem.recrutar(playerService.obterEstado(), 'crew_tomas_navegador_extra');
    expect(rDup.ok).toBe(true);
    questManager.avaliarProgresso({ membrosTripulacao: crewSystem.obterEstado().membros }, playerService, null, null);
    mRec = questManager.obterDiarioEstruturado().principais.find((m) => m.id === 'mq_recrute_companheiros');
    expect(mRec.progressoFeito).toBe(1);

    // Recruta as demais 5 funções (cozinheiro, médico, combatente, atirador, carpinteiro) -> conclui missão!
    for (const id of [
      'crew_sano_cozinheiro',
      'crew_hanna_medica',
      'crew_kenzo_combatente',
      'crew_yassop_atirador',
      'crew_mira_carpinteira'
    ]) {
      expect(crewSystem.recrutar(playerService.obterEstado(), id).ok).toBe(true);
    }

    const concluidas = questManager.avaliarProgresso(
      { membrosTripulacao: crewSystem.obterEstado().membros },
      playerService,
      null,
      null
    );
    expect(concluidas.some((m) => m.id === 'mq_recrute_companheiros')).toBe(true);
    expect(questManager.concluidas).toContain('mq_recrute_companheiros');

    // Garantir missões iniciais em save existente NÃO duplica missão concluída
    expect(questManager.garantirMissoesPrincipaisIniciais()).toBe(0);
    expect(questManager.ativas.some((m) => m.id === 'mq_recrute_companheiros')).toBe(false);
  });

  it('6. Estaleiro / Compra de Navios deduz Berries, atualiza ShipManager, conclui "Consiga um barco" e persiste no save', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const shipService = new ShipStateService(bus);
    const shipManager = new ShipManager({ bus });
    const questManager = new QuestManager(bus);
    questManager.inicializarCampanha();

    const shop = new ShipShopService({
      shipManager,
      shipService,
      playerService,
      questManager,
      bus
    });

    const jogador = playerService.obterEstado();
    jogador.berries = 5000;
    shipManager.stateManager.resetarParaNovaCampanha();

    const ofertas = shop.listarOfertas(jogador);
    const bote = ofertas.find((o) => o.id === 'barco_costeiro_vela');
    const bergantim = ofertas.find((o) => o.id === 'bergantim_corsario');

    // Bote inicial (฿ 2.500) é acessível no início da campanha; Bergantim (฿ 14.000) está bloqueado por Berries
    expect(bote).toBeDefined();
    expect(bote.podeComprar).toBe(true);
    expect(bergantim.podeComprar).toBe(false);

    // Tentativa de comprar sem dinheiro falha sem deduzir Berries
    expect(shop.comprarNavio('bergantim_corsario').ok).toBe(false);
    expect(jogador.berries).toBe(5000);

    // Compra o primeiro barco -> deduz ฿ 2.500, registra no ShipManager e conclui "Consiga um barco"!
    const resCompra = shop.comprarNavio('barco_costeiro_vela');
    expect(resCompra.ok).toBe(true);
    expect(shipManager.possuiNavioAdquirido()).toBe(true);
    expect(shipManager.obterNavioJogador().modeloId).toBe('barco_costeiro_vela');
    expect(questManager.concluidas).toContain('mq_consiga_um_barco');
    // 5000 - 2500 + 800 (recompensa da missão Consiga um barco) = 3300
    expect(jogador.berries).toBe(3300);

    // Não permite comprar o mesmo barco duas vezes
    expect(shop.comprarNavio('barco_costeiro_vela').ok).toBe(false);

    // Serialização e restauração preservam embarcação adquirida
    const snapNaval = shipManager.serializar();
    const shipMgr2 = new ShipManager();
    shipMgr2.restaurar(snapNaval);
    expect(shipMgr2.possuiNavioAdquirido()).toBe(true);
    expect(shipMgr2.possuiModelo('barco_costeiro_vela')).toBe(true);
    expect(shipMgr2.obterNavioJogador().modeloId).toBe('barco_costeiro_vela');
  });
});
