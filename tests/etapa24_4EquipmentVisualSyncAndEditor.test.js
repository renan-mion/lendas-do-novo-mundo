import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { EquipmentSystem } from '../src/systems/equipment/EquipmentSystem.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import { EquipmentVisualMapper } from '../src/entities/character/appearance/EquipmentVisualMapper.js';
import { CharacterPartsManifestValidator } from '../src/entities/character/appearance/CharacterPartsManifestValidator.js';
import { STATUS_DISPONIBILIDADE_ASSET } from '../src/entities/character/appearance/CharacterAppearanceContract.js';
import { CharacterEquipmentVisualSync } from '../src/rendering/animation/CharacterEquipmentVisualSync.js';
import { ModularCharacterSheetBaker } from '../src/rendering/animation/ModularCharacterSheetBaker.js';
import { CharacterPhysicalAnchorService } from '../src/entities/character/CharacterPhysicalAnchorService.js';
import { PlayerController } from '../src/entities/player/PlayerController.js';
import { NPCManager } from '../src/entities/npc/NPCManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { InteractionManager } from '../src/world/interactions/InteractionManager.js';
import { AppearanceEditorModalController } from '../src/ui/screens/AppearanceEditorModalController.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import itemsCatalog from '../src/data/items/items_catalog.json';
import realPartsManifest from '../src/data/character/character_parts_manifest.json';

function carregarDomIndex() {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
}

function criarSpriteMock(x = 208, y = 192, key = 'init') {
  const data = new Map();
  return {
    x,
    y,
    textureKey: key,
    frame: 0,
    originX: 0.5,
    originY: 0.9375,
    scaleX: 1,
    scaleY: 1,
    depth: 5.054,
    angle: 0,
    alpha: 1,
    flipX: false,
    anims: { currentAnim: null },
    setOrigin(ox, oy = ox) { this.originX = ox; this.originY = oy; return this; },
    setScale(sx, sy = sx) { this.scaleX = sx; this.scaleY = sy; return this; },
    setPosition(nx, ny) { this.x = nx; this.y = ny; return this; },
    setDepth(d) { this.depth = d; return this; },
    setFrame(f) { this.frame = f; return this; },
    setTexture(k, f = 0) { this.textureKey = k; this.frame = f; return this; },
    setFlipX(v) { this.flipX = Boolean(v); return this; },
    setAngle(a) { this.angle = a; return this; },
    setAlpha(a) { this.alpha = a; return this; },
    setTint() { return this; },
    clearTint() { return this; },
    setData(k, v) { data.set(k, v); return this; },
    getData(k) { return data.get(k); },
    play(k) { this.anims.currentAnim = { key: k }; return this; },
    once() { return this; },
    destroy: vi.fn()
  };
}

function criarSceneMock() {
  const animsMap = new Map();
  const texturas = new Map();
  return {
    registry: { get: vi.fn() },
    events: { once: vi.fn() },
    textures: {
      exists: (k) => texturas.has(k),
      get: (k) => texturas.get(k) || null,
      remove: vi.fn((k) => texturas.delete(k)),
      addCanvas: vi.fn((k, c) => {
        const t = { key: k, canvas: c, add: vi.fn(), getSourceImage: () => c };
        texturas.set(k, t);
        return t;
      })
    },
    anims: {
      exists: (k) => animsMap.has(k),
      create: (cfg) => { animsMap.set(cfg.key, cfg); return cfg; }
    },
    add: {
      sprite: (x, y, key) => criarSpriteMock(x, y, key),
      text: (x, y) => ({
        x, y, setOrigin() { return this; }, setDepth() { return this; }, setPosition() { return this; }, destroy: vi.fn()
      })
    },
    tweens: { add: vi.fn((cfg) => cfg.onComplete?.()) }
  };
}

function criarMapaBase() {
  return {
    id: 'mapa_24_4',
    nome: 'Mapa 24.4',
    largura: 12,
    altura: 12,
    tamanhoTile: 32,
    ehInterior: false,
    pontosEntrada: { padrao: { x: 6, y: 5 } },
    camadas: {
      terreno: Array.from({ length: 12 }, () => Array(12).fill(2)),
      colisao: Array.from({ length: 12 }, () => Array(12).fill(0)),
      decoracao: []
    },
    entradas: [],
    npcs: [],
    pontosInteresse: [],
    decoracoes: []
  };
}

describe('Etapa 24.4 — Integração Automática de Equipamentos e Editor Visual de Aparência', () => {
  beforeEach(() => {
    carregarDomIndex();
  });

  // ==========================================================================
  // BLOCO 1: EQUIPAMENTOS E SINCRONIZAÇÃO VISUAL AUTOMÁTICA
  // ==========================================================================
  it('1. Equipamentos: equipar, remover e substituir atualizam camadas corretas sem mutar atributos indevidamente nem gerar duplicações ou loops', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const inv = new InventorySystem(itemsCatalog.itens, bus);
    const eqSys = new EquipmentSystem(inv, bus);
    const jogador = playerService.obterEstado();

    inv.adicionarItem(jogador, itemsCatalog.itens.find((i) => i.id === 'espada_cutelo'), 1);
    inv.adicionarItem(jogador, itemsCatalog.itens.find((i) => i.id === 'meito_yoru'), 1);
    inv.adicionarItem(jogador, itemsCatalog.itens.find((i) => i.id === 'sobretudo_capitao'), 1);
    inv.adicionarItem(jogador, itemsCatalog.itens.find((i) => i.id === 'colete_marinha'), 1);
    inv.adicionarItem(jogador, itemsCatalog.itens.find((i) => i.id === 'escudo_kairoseki'), 1);

    const eventosRecebidos = [];
    bus.on(EVENTOS_JOGO.EQUIPAMENTO_ALTERADO, (ev) => eventosRecebidos.push(ev));

    const mapa = criarMapaBase();
    const scene = criarSceneMock();
    const colisao = new CollisionManager(mapa);
    const anchorService = new CharacterPhysicalAnchorService({ tamanhoTile: 32 });
    const textureFactory = { gerarSpritesheetPersonagem: vi.fn((k) => k) };
    const npcMgr = new NPCManager(scene, textureFactory, colisao, { anchorService });
    const interactionMgr = new InteractionManager(mapa, npcMgr, playerService, bus);
    const playerCtrl = new PlayerController(scene, {
      mapa,
      posicaoInicial: { x: 6, y: 5 },
      textureFactory,
      collisionManager: colisao,
      interactionManager: interactionMgr,
      anchorService,
      playerService,
      bus
    });
    const spriteOriginal = playerCtrl.sprite;
    const fisicaInicial = playerCtrl.obterPosicaoFisica();

    const sync = new CharacterEquipmentVisualSync({
      bus,
      playerService,
      playerController: playerCtrl,
      npcManager: npcMgr,
      textureFactory,
      itensCatalogo: itemsCatalog.itens
    });
    sync.iniciar();

    // 1a. Rejeita item sem slot compatível (consumível)
    inv.adicionarItem(jogador, { id: 'carne_teste', nome: 'Carne', categoria: 'consumivel' }, 1);
    expect(eqSys.equipar(jogador, 'carne_teste').ok).toBe(false);

    // 1b. Equipar espada + sobretudo + escudo simultaneamente no mesmo tick -> batching gera 1 única recomposição!
    const forcaAntes = jogador.atributos.forca;
    const defAntes = jogador.defesa;
    const hpAntes = jogador.hpMax;

    expect(eqSys.equipar(jogador, 'espada_cutelo').ok).toBe(true);
    expect(eqSys.equipar(jogador, 'sobretudo_capitao').ok).toBe(true);
    expect(eqSys.equipar(jogador, 'escudo_kairoseki').ok).toBe(true);

    await sync.promessasPendentes.get('jogador');
    expect(sync.estatisticas.recomposicoesExecutadas).toBe(1);
    // Não recriou o sprite e preservou posição física exata!
    expect(playerCtrl.sprite).toBe(spriteOriginal);
    expect(playerCtrl.obterPosicaoFisica()).toEqual(fisicaInicial);

    // Bônus de gameplay aplicados corretamente sem interferência da camada visual
    expect(jogador.atributos.forca).toBe(forcaAntes + 1);
    expect(jogador.defesa).toBe(defAntes + 2 + 3);
    expect(jogador.hpMax).toBe(hpAntes + 6 + 8);

    // 1c. Mapeamento das camadas: sobretudo -> outerwear, espada -> weaponFront, escudo -> weaponBack
    const mapRes = sync.mapper.aplicarEquipamentosNaAparencia(jogador.aparencia, jogador.equipamentos, {
      direcao: 'baixo',
      emCombate: true
    });
    expect(mapRes.mapaVisualPorCamada.outerwear.partId).toBe('outer_sobretudo_capitao');
    expect(mapRes.mapaVisualPorCamada.weaponFront.partId).toBe('wpn_espada_cutelo');
    expect(mapRes.mapaVisualPorCamada.weaponBack.partId).toBe('wpn_escudo_kairoseki');

    // Em repouso de costas (`cima`), a espada vai para `weaponBack`
    const mapCostas = sync.mapper.aplicarEquipamentosNaAparencia(
      jogador.aparencia,
      { arma: jogador.equipamentos.arma },
      { direcao: 'cima', emCombate: false }
    );
    expect(mapCostas.mapaVisualPorCamada.weaponBack.partId).toBe('wpn_espada_cutelo');

    // 1d. Substituir armadura (`sobretudo_capitao` -> `colete_marinha`): emite 1 evento atômico `substituir`
    const evAntesSubst = eventosRecebidos.length;
    expect(eqSys.equipar(jogador, 'colete_marinha').ok).toBe(true);
    expect(eventosRecebidos.length).toBe(evAntesSubst + 1);
    expect(eventosRecebidos[eventosRecebidos.length - 1].acao).toBe('substituir');
    await sync.promessasPendentes.get('jogador');

    const mapSubst = sync.mapper.aplicarEquipamentosNaAparencia(jogador.aparencia, jogador.equipamentos);
    expect(mapSubst.mapaVisualPorCamada.outerwear).toBeUndefined();
    expect(mapSubst.mapaVisualPorCamada.top.partId).toBe('top_colete_marujo');

    // 1e. Remover todos os equipamentos limpa as camadas visuais e restaura exatamente os atributos originais
    expect(eqSys.desequipar(jogador, 'arma')).toBe(true);
    expect(eqSys.desequipar(jogador, 'armadura')).toBe(true);
    expect(eqSys.desequipar(jogador, 'acessorio')).toBe(true);
    await sync.promessasPendentes.get('jogador');

    expect(jogador.atributos.forca).toBe(forcaAntes);
    expect(jogador.defesa).toBe(defAntes);
    expect(jogador.hpMax).toBe(hpAntes);
    const mapLimpo = sync.mapper.aplicarEquipamentosNaAparencia(jogador.aparencia, jogador.equipamentos);
    expect(mapLimpo.camadasAfetadas).toEqual([]);
    // Zero loops infinitos de eventos
    expect(eventosRecebidos.length).toBe(7); // 3 equips + 1 substituição + 3 unequips
  });

  it('2. Concorrência, isolamento de falhas e suporte a NPCs: resultado antigo descartado, falha visual não reverte equipamento', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const inv = new InventorySystem(itemsCatalog.itens, bus);
    const eqSys = new EquipmentSystem(inv, bus);
    const jogador = playerService.obterEstado();
    inv.adicionarItem(jogador, itemsCatalog.itens.find((i) => i.id === 'espada_cutelo'), 1);

    let resolverPrimeiro;
    let chamada = 0;
    const chavesAplicadas = [];
    const playerCtrlMock = {
      direcao: 'baixo',
      trocarSpritesheet: vi.fn((k) => chavesAplicadas.push(k))
    };

    const bakerConcorrente = {
      cache: { reter: vi.fn(), liberar: vi.fn(), aplicarLimites: vi.fn() },
      comporSpritesheet: vi.fn(async () => {
        chamada += 1;
        if (chamada === 1) {
          // Simula 1a composição lenta que resolve DEPOIS da 2a
          await new Promise((r) => { resolverPrimeiro = r; });
          return { ok: true, origem: 'modular', chaveTextura: 'tex_ANTIGA', chaveCache: 'c1' };
        }
        return { ok: true, origem: 'modular', chaveTextura: 'tex_RECENTE', chaveCache: 'c2' };
      })
    };

    const sync = new CharacterEquipmentVisualSync({
      bus,
      playerService,
      playerController: playerCtrlMock,
      baker: bakerConcorrente
    });

    const p1 = sync.sincronizarAgora('jogador', { equipamentos: { arma: { id: 'espada_cutelo' } } });
    const p2 = sync.sincronizarAgora('jogador', { equipamentos: { arma: { id: 'meito_yoru' } } });
    const r2 = await p2;
    resolverPrimeiro();
    const r1 = await p1;

    expect(r2.ok).toBe(true);
    expect(r1.descartadoPorConcorrencia).toBe(true);
    // Apenas a textura mais recente foi aplicada (nunca a antiga!)
    expect(chavesAplicadas).toEqual(['tex_RECENTE']);
    expect(sync.estatisticas.resultadosDescartadosPorOrdem).toBe(1);

    // Falha de renderização NÃO desfaz um equipamento já validado e equipado
    const bakerQuebrado = {
      comporSpritesheet: vi.fn(async () => { throw new Error('Falha simulada WebGL'); })
    };
    const syncErro = new CharacterEquipmentVisualSync({
      bus,
      playerService,
      playerController: playerCtrlMock,
      baker: bakerQuebrado
    });
    syncErro.iniciar();
    const resEq = eqSys.equipar(jogador, 'espada_cutelo');
    expect(resEq.ok).toBe(true);
    const resSyncErro = await syncErro.promessasPendentes.get('jogador');
    expect(resSyncErro.falhaIsolada).toBe(true);
    expect(jogador.equipamentos.arma.id).toBe('espada_cutelo'); // equipamento 100% preservado!
    syncErro.limpar();

    // Suporte a NPCs via mesmo sincronizador
    const npcMgrMock = {
      npcs: [{ id: 'npc_guarda', racaId: 'humano', direcao: 'baixo', aparencia: {}, equipamentos: {} }],
      trocarSpritesheetNpc: vi.fn()
    };
    const syncNpc = new CharacterEquipmentVisualSync({
      bus,
      npcManager: npcMgrMock,
      textureFactory: { gerarSpritesheetPersonagem: (k) => k }
    });
    const resNpc = await syncNpc.sincronizarAgora('npc_guarda', {
      tipoEntidade: 'npc',
      equipamentos: { arma: itemsCatalog.itens.find((i) => i.id === 'espada_cutelo') }
    });
    expect(resNpc.ok).toBe(true);
    expect(npcMgrMock.trocarSpritesheetNpc).toHaveBeenCalledTimes(1);
  });

  // ==========================================================================
  // BLOCO 2: EDITOR VISUAL DE APARÊNCIA E REGRAS DE VALIDAÇÃO
  // ==========================================================================
  it('3. Editor: abertura/fechamento, categorias, rejeição de peças planejadas, aceitação de disponíveis, prévia 4 direções, cancelar e restaurar', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const manifestComUmaDisp = structuredClone(realPartsManifest);
    const pCabeloEsp = manifestComUmaDisp.pecas.find((p) => p.id === 'cabelo_espetado');
    pCabeloEsp.statusDisponibilidade = STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL;
    pCabeloEsp.caminho = 'assets/sprites/characters/hair/cabelo_espetado_4dir.png';

    const manifestVal = new CharacterPartsManifestValidator(manifestComUmaDisp);
    const appearanceMgr = new AppearanceManager({ manifestValidator: manifestVal });
    const mapaStorage = new Map();
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    });

    const app = { bus, playerService, appearanceManager: appearanceMgr, storage };
    const editor = new AppearanceEditorModalController(app, bus, {
      appearanceManager: appearanceMgr,
      manifestValidator: manifestVal
    });
    editor.iniciar();

    // 3a. Abertura e fechamento
    expect(editor.estaAberto()).toBe(false);
    expect(editor.abrir()).toBe(true);
    expect(editor.estaAberto()).toBe(true);

    const corPeleOriginal = playerService.obterEstado().aparencia.corPeleId;

    // 3b. Seleção de categorias + direção de pré-visualização (4 direções)
    expect(editor.definirCategoria('cabelo')).toBe(true);
    expect(editor.definirDirecaoPreview('cima')).toBe(true);
    expect(editor.direcaoPreview).toBe('cima');

    // 3c. Rejeita peça PLANEJADA (cabelo_longo continua planejado -> bloqueado!)
    const resPlanejada = editor.selecionarOpcao('cabeloId', 'cabelo_longo');
    expect(resPlanejada.ok).toBe(false);
    expect(resPlanejada.status).toBe(STATUS_DISPONIBILIDADE_ASSET.PLANEJADO);

    // Botão da peça planejada aparece marcado como indisponível/disabled no DOM
    const btnPlanejado = document.querySelector('[data-editor-campo="cabeloId"][data-editor-valor="cabelo_longo"]');
    expect(btnPlanejado?.disabled).toBe(true);
    expect(btnPlanejado?.classList.contains('opcao-indisponivel')).toBe(true);

    // 3d. Aceita peça marcada DISPONÍVEL no manifesto de teste + cor + formato corporal
    const resDisponivel = editor.selecionarOpcao('cabeloId', 'cabelo_espetado');
    expect(resDisponivel.ok).toBe(true);
    expect(editor.selecionarOpcao('corCabelo', '#dc2626').ok).toBe(true);
    expect(editor.selecionarOpcao('corPeleId', 'pele_bronzeada').ok).toBe(true);

    // Pré-visualização é TEMPORÁRIA: não alterou o jogador real ainda!
    expect(playerService.obterEstado().aparencia.corPeleId).toBe(corPeleOriginal);

    // 3e. Rejeita troca de raça pós-criação e cor de pele incompatível com a raça
    expect(editor.selecionarOpcao('racaId', 'homem_peixe').ok).toBe(false);
    expect(editor.selecionarOpcao('corPeleId', 'pele_azul_marinho').ok).toBe(false);

    // 3f. Restaurar aparência anterior volta o rascunho ao snapshot inicial
    expect(editor.restaurarAnterior()).toBe(true);
    expect(editor.rascunho.corPeleId).toBe(corPeleOriginal);

    // 3g. Cancelar descarta alterações e fecha modal
    editor.selecionarOpcao('corPeleId', 'pele_oliva');
    editor.cancelar();
    expect(editor.estaAberto()).toBe(false);
    expect(playerService.obterEstado().aparencia.corPeleId).toBe(corPeleOriginal);
  });

  // ==========================================================================
  // BLOCO 3: PERSISTÊNCIA, FALHA DE SALVAMENTO, CACHE LRU E SAVES LEGADOS
  // ==========================================================================
  it('4. Persistência: confirmar salva no sistema oficial, restaura ao carregar, invalida cache e reverte em caso de falha de salvamento', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapaStorage = new Map();
    const storageMock = {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    };
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, storageMock);
    const bakerMock = {
      cache: { invalidarPorPredicado: vi.fn(() => 1) }
    };

    const app = { bus, playerService, storage };
    const editor = new AppearanceEditorModalController(app, bus, { baker: bakerMock });
    editor.abrir();
    editor.selecionarOpcao('corPeleId', 'pele_oliva');
    editor.selecionarOpcao('corCabelo', '#15803d');
    editor.selecionarOpcao('formatoCorpo', 'robusto');

    // 4a. Confirmação bem-sucedida persiste, atualiza jogador e invalida cache
    const resConf = await editor.confirmar();
    expect(resConf.ok).toBe(true);
    expect(resConf.salvo).toBe(true);
    expect(playerService.obterEstado().aparencia.corPeleId).toBe('pele_oliva');
    expect(playerService.obterEstado().aparencia.corCabelo).toBe('#15803d');
    expect(playerService.obterEstado().aparencia.anatomia.formatoCorpo).toBe('robusto');
    expect(bakerMock.cache.invalidarPorPredicado).toHaveBeenCalledTimes(1);

    // 4b. Carregar o save restaura exatamente a aparência confirmada
    const carregado = storage.carregar();
    expect(carregado.jogador.aparencia.corPeleId).toBe('pele_oliva');
    expect(carregado.jogador.aparencia.corCabelo).toBe('#15803d');
    expect(carregado.jogador.aparencia.anatomia.formatoCorpo).toBe('robusto');

    // 4c. Falha de salvamento NÃO apresenta alteração como salva e reverte estado em memória!
    const appFalha = {
      bus,
      playerService,
      saveManager: { salvarSlot: vi.fn(async () => ({ ok: false, motivo: 'Disco cheio simulado' })) }
    };
    const editorFalha = new AppearanceEditorModalController(appFalha, bus);
    editorFalha.abrir();
    editorFalha.selecionarOpcao('corPeleId', 'pele_retinta');
    const resFalha = await editorFalha.confirmar();
    expect(resFalha.ok).toBe(false);
    expect(resFalha.salvo).toBe(false);
    expect(resFalha.motivo).toContain('Disco cheio');
    // Estado do jogador foi revertido para 'pele_oliva'!
    expect(playerService.obterEstado().aparencia.corPeleId).toBe('pele_oliva');

    // 4d. Save legado v4 continua carregando normalmente sem perder campos
    storageMock.removeItem(CHAVE_SAVE_PADRAO);
    storageMock.setItem(
      'lendas_novo_mundo_save_v4',
      JSON.stringify({
        versao: 4,
        dados: {
          jogador: {
            nome: 'Legado 24.4',
            raca: { id: 'humano', nome: 'Humano' },
            aparencia: { corPele: '#e0ac69', corRoupa: '#2563eb', corCalca: '#1e293b', acessorio: 'bandana' }
          }
        }
      })
    );
    const leg = storage.carregar();
    expect(leg.jogador.aparencia.corPeleId).toBe('pele_bronzeada');
    expect(leg.jogador.aparencia.corRoupa).toBe('#2563eb');
    expect(leg.jogador.aparencia.acessorio).toBe('bandana');

    // 4e. Confirma que o manifesto real no disco permanece 100% com peças 'planejado' (zero falsificação)
    expect(realPartsManifest.pecas.every((p) => p.statusDisponibilidade === 'planejado' && p.caminho === null)).toBe(true);
  });
});
