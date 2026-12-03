import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CharacterPhysicalAnchorService } from '../src/entities/character/CharacterPhysicalAnchorService.js';
import {
  CharacterDirectionalAnimator,
  ESTADOS_ANIMACAO_CONTROLE
} from '../src/entities/character/CharacterDirectionalAnimator.js';
import { PlayerAnimations } from '../src/entities/player/PlayerAnimations.js';
import { PlayerController } from '../src/entities/player/PlayerController.js';
import { NPCManager } from '../src/entities/npc/NPCManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { InteractionManager } from '../src/world/interactions/InteractionManager.js';
import { DepthSortResolver } from '../src/world/maps/DepthSortResolver.js';
import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import { ORDEM_CAMADAS_POR_DIRECAO } from '../src/entities/character/appearance/CharacterLayerComposer.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { EventBus } from '../src/core/EventBus.js';

function criarMapaSimples(largura = 12, altura = 12) {
  const terreno = Array.from({ length: altura }, () => Array(largura).fill(2));
  const colisao = Array.from({ length: altura }, () => Array(largura).fill(0));
  // Obstáculo sólido em (6, 4) para testar bloqueio de movimento sem deslocamento físico
  colisao[4][6] = 1;
  return {
    id: 'mapa_teste_24_3',
    nome: 'Mapa Teste 24.3',
    largura,
    altura,
    tamanhoTile: 32,
    ehInterior: false,
    pontosEntrada: { padrao: { x: 6, y: 5 } },
    camadas: { terreno, colisao, decoracao: [] },
    entradas: [],
    npcs: [],
    pontosInteresse: [],
    decoracoes: []
  };
}

function criarSpriteMock(x, y, textureKey, frame = 0) {
  const data = new Map();
  const onceListeners = new Map();
  return {
    x,
    y,
    textureKey,
    frame,
    originX: 0.5,
    originY: 0.5,
    scaleX: 1,
    scaleY: 1,
    depth: 0,
    angle: 0,
    alpha: 1,
    tint: null,
    flipX: false,
    anims: { currentAnim: null },
    playCalls: [],
    setOrigin(ox, oy = ox) {
      this.originX = ox;
      this.originY = oy;
      return this;
    },
    setScale(sx, sy = sx) {
      this.scaleX = sx;
      this.scaleY = sy;
      return this;
    },
    setPosition(nx, ny) {
      this.x = nx;
      this.y = ny;
      return this;
    },
    setDepth(d) {
      this.depth = d;
      return this;
    },
    setFrame(f) {
      this.frame = f;
      return this;
    },
    setTexture(k, f = 0) {
      this.textureKey = k;
      this.frame = f;
      return this;
    },
    setFlipX(v) {
      this.flipX = Boolean(v);
      return this;
    },
    setAngle(a) {
      this.angle = a;
      return this;
    },
    setAlpha(a) {
      this.alpha = a;
      return this;
    },
    setTint(t) {
      this.tint = t;
      return this;
    },
    clearTint() {
      this.tint = null;
      return this;
    },
    setData(k, v) {
      data.set(k, v);
      return this;
    },
    getData(k) {
      return data.get(k);
    },
    play(key) {
      this.anims.currentAnim = { key };
      this.playCalls.push(key);
      return this;
    },
    once(ev, cb) {
      onceListeners.set(ev, cb);
      return this;
    },
    dispararAnimationComplete() {
      const cb = onceListeners.get('animationcomplete');
      onceListeners.delete('animationcomplete');
      cb?.();
    },
    destroy: vi.fn()
  };
}

function criarScenePhaserCompletaMock() {
  const animsMap = new Map();
  const spritesCriados = [];
  const textosCriados = [];

  return {
    animsMap,
    spritesCriados,
    textosCriados,
    registry: { get: vi.fn() },
    textures: {
      exists: () => true,
      get: () => null
    },
    anims: {
      exists: (k) => animsMap.has(k),
      create: (cfg) => {
        animsMap.set(cfg.key, cfg);
        return cfg;
      }
    },
    add: {
      sprite: (x, y, key, frame) => {
        const s = criarSpriteMock(x, y, key, frame);
        spritesCriados.push(s);
        return s;
      },
      text: (x, y, txt) => {
        const t = {
          x,
          y,
          txt,
          originX: 0.5,
          originY: 0.5,
          depth: 0,
          setOrigin(ox, oy = ox) { this.originX = ox; this.originY = oy; return this; },
          setDepth(d) { this.depth = d; return this; },
          setPosition(nx, ny) { this.x = nx; this.y = ny; return this; },
          destroy: vi.fn()
        };
        textosCriados.push(t);
        return t;
      }
    },
    tweens: {
      add: vi.fn((cfg) => {
        if (cfg.targets && typeof cfg.x === 'number' && typeof cfg.y === 'number') {
          cfg.targets.x = cfg.x;
          cfg.targets.y = cfg.y;
        }
        cfg.onComplete?.();
      })
    }
  };
}

describe('Etapa 24.3 — Migração das Âncoras Físicas e Animações Direcionais', () => {
  let anchorService;
  let appearanceManager;

  beforeEach(() => {
    anchorService = new CharacterPhysicalAnchorService({ tamanhoTile: 32 });
    appearanceManager = new AppearanceManager();
  });

  // ==========================================================================
  // BLOCO 1: ÂNCORAS E FÍSICA
  // ==========================================================================
  it('1. Âncoras e física: resolve âncora dos pés, aplica offsets por formato corporal e separa posição física da visual', () => {
    const fisica = anchorService.calcularPosicaoFisica(6, 5, 32);
    expect(fisica.peMundoX).toBe(6 * 32 + 16);
    expect(fisica.peMundoY).toBe(6 * 32); // (tileY + 1) * 32
    expect(fisica.centroColisao).toEqual({ x: 6 * 32 + 16, y: 5 * 32 + 16 });
    expect(fisica.areaFisica).toEqual({ x: 6 * 32, y: 5 * 32, largura: 32, altura: 32 });

    // Rigs de tamanhos diferentes (32x32 procedural, 64x64 padrão, 64x72 alongado, 96x96 gigante)
    // mantêm a MESMA posição física e a MESMA hitbox 1x1!
    const pProc = anchorService.resolverPerfilPersonagem({ racaId: 'humano', modoVisual: 'procedural' });
    const pMod64 = anchorService.resolverPerfilPersonagem({ racaId: 'humano', modoVisual: 'modular' });
    const pYokai72 = anchorService.resolverPerfilPersonagem({ racaId: 'tribo_yokai', modoVisual: 'modular' });
    const pGigante96 = anchorService.resolverPerfilPersonagem({
      racaId: 'humano',
      rigId: 'chefe_gigante',
      modoVisual: 'modular'
    });

    for (const perfil of [pProc, pMod64, pYokai72, pGigante96]) {
      const transf = anchorService.calcularTransformacaoSprite(6, 5, perfil);
      expect(transf.worldX).toBe(fisica.peMundoX);
      expect(transf.worldY).toBe(fisica.peMundoY);
      expect(transf.fisica.areaFisica).toEqual({ x: 192, y: 160, largura: 32, altura: 32 });
    }

    // Offsets por formato corporal ajustam âncoras visuais (arma / cabeça) SEM deslocar os pés
    const pPadrao = anchorService.resolverPerfilPersonagem({ racaId: 'humano', formatoCorpo: 'padrao', modoVisual: 'modular' });
    const pRobusto = anchorService.resolverPerfilPersonagem({ racaId: 'homem_peixe', formatoCorpo: 'robusto', modoVisual: 'modular' });
    const pAlongado = anchorService.resolverPerfilPersonagem({ racaId: 'tribo_yokai', formatoCorpo: 'alongado', modoVisual: 'modular' });

    const pesPadrao = anchorService.resolverAncoraNoMundo({ tileX: 6, tileY: 5, perfil: pPadrao, ponto: 'pes', direcao: 'baixo' });
    const pesRobusto = anchorService.resolverAncoraNoMundo({ tileX: 6, tileY: 5, perfil: pRobusto, ponto: 'pes', direcao: 'baixo' });
    expect(pesPadrao.worldX).toBe(fisica.peMundoX);
    expect(pesPadrao.worldY).toBe(fisica.peMundoY);
    expect(pesRobusto.worldX).toBe(fisica.peMundoX);
    expect(pesRobusto.worldY).toBe(fisica.peMundoY);

    const armaPadrao = anchorService.resolverAncoraNoMundo({ tileX: 6, tileY: 5, perfil: pPadrao, ponto: 'arma', direcao: 'baixo' });
    const armaRobusto = anchorService.resolverAncoraNoMundo({ tileX: 6, tileY: 5, perfil: pRobusto, ponto: 'arma', direcao: 'baixo' });
    expect(armaRobusto.worldX).toBeGreaterThan(armaPadrao.worldX); // ombros/braços mais largos

    const cabPadrao = anchorService.resolverAncoraNoMundo({ tileX: 6, tileY: 5, perfil: pPadrao, ponto: 'cabeca', direcao: 'baixo' });
    const cabAlongado = anchorService.resolverAncoraNoMundo({ tileX: 6, tileY: 5, perfil: pAlongado, ponto: 'cabeca', direcao: 'baixo' });
    expect(cabAlongado.worldY).toBeLessThan(cabPadrao.worldY); // cabeça mais alta no formato alongado

    // Rig inexistente usa fallback seguro para humanoide_padrao sem quebrar
    const pFallback = anchorService.resolverPerfilPersonagem({ rigId: 'rig_inexistente_xyz', modoVisual: 'modular' });
    expect(pFallback.rigId).toBe('humanoide_padrao');
    expect(pFallback.usouFallbackRig).toBe(true);
  });

  // ==========================================================================
  // BLOCO 2: PLAYERCONTROLLER E NPCMANAGER
  // ==========================================================================
  it('2. PlayerController: posicionamento pela âncora dos pés, estabilidade na troca de direção/spritesheet e preservação de colisões/interações', () => {
    const mapa = criarMapaSimples();
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const colisao = new CollisionManager(mapa);
    const scene = criarScenePhaserCompletaMock();
    const textureFactory = { gerarSpritesheetPersonagem: vi.fn() };
    const npcMgr = new NPCManager(scene, textureFactory, colisao, { anchorService });
    const interactionMgr = new InteractionManager(mapa, npcMgr, playerService, bus);

    const player = new PlayerController(scene, {
      mapa,
      posicaoInicial: { x: 6, y: 5 },
      textureFactory,
      collisionManager: colisao,
      interactionManager: interactionMgr,
      anchorService,
      playerService,
      bus
    });

    // Posicionado pelos pés (tileX=6, tileY=5 -> peMundoX=208, peMundoY=192) e originY nos pés
    expect(player.sprite.x).toBe(6 * 32 + 16);
    expect(player.sprite.y).toBe(6 * 32);
    expect(player.sprite.originX).toBe(0.5);
    expect(player.sprite.originY).toBe(0.9375);

    // Profundidade alinhada ao DepthSortResolver pela base física (mesma escala das árvores!)
    const depthEsperado = new DepthSortResolver(32).calcularPorTileBase(5, 0.004);
    expect(player.sprite.depth).toBe(depthEsperado);

    // Tentar mover contra obstáculo sólido em (6, 4) muda direção para 'cima' SEM deslocar posição física
    const posAntes = { x: player.sprite.x, y: player.sprite.y, tx: player.tileX, ty: player.tileY };
    player.tentarMover('cima');
    expect(player.direcao).toBe('cima');
    expect(player.tileX).toBe(posAntes.tx);
    expect(player.tileY).toBe(posAntes.ty);
    expect(player.sprite.x).toBe(posAntes.x);
    expect(player.sprite.y).toBe(posAntes.y);

    // Troca de spritesheet procedural (32x32) -> modular (64x64) -> modular alongado (64x72):
    // posição física dos pés e hitbox permanecem 100% idênticas!
    const fisicaAntes = player.obterPosicaoFisica();
    player.trocarSpritesheet('mod_char_teste_64', {
      modoVisual: 'modular',
      rigId: 'humanoide_padrao',
      framesPorDirecao: 4
    });
    expect(player.sprite.originY).toBe(0.875);
    expect(player.sprite.scaleX).toBe(0.75);
    expect(player.sprite.x).toBe(fisicaAntes.peMundoX);
    expect(player.sprite.y).toBe(fisicaAntes.peMundoY);
    expect(player.obterPosicaoFisica()).toEqual(fisicaAntes);

    player.trocarSpritesheet('mod_char_yokai_72', {
      modoVisual: 'modular',
      racaId: 'tribo_yokai',
      rigId: 'humanoide_alongado',
      framesPorDirecao: 4
    });
    expect(player.sprite.x).toBe(fisicaAntes.peMundoX);
    expect(player.sprite.y).toBe(fisicaAntes.peMundoY);

    // Movimento livre para a direita atualiza tileX=7 e move os pés para (7.5*32, 6*32)
    player.tentarMover('direita');
    expect(player.tileX).toBe(7);
    expect(player.tileY).toBe(5);
    expect(player.sprite.x).toBe(7 * 32 + 16);
    expect(player.sprite.y).toBe(6 * 32);
  });

  it('3. NPCManager: integra âncoras físicas, preserva posição ao girar/trocar spritesheet e respeita rigs diferentes e patrulha', () => {
    const mapa = criarMapaSimples();
    const colisao = new CollisionManager(mapa);
    const scene = criarScenePhaserCompletaMock();
    const textureFactory = { gerarSpritesheetPersonagem: vi.fn() };
    const npcMgr = new NPCManager(scene, textureFactory, colisao, { anchorService });

    const listaNpcs = [
      {
        id: 'npc_makino_teste',
        nome: 'Makino',
        x: 4,
        y: 5,
        direcao: 'baixo',
        comportamento: 'circular_area',
        raioPatrulha: 2,
        aparencia: { corPele: '#f1c27d', corRoupa: '#f59e0b' }
      },
      {
        id: 'npc_peixe_teste',
        nome: 'Arlong Guard',
        racaId: 'homem_peixe',
        x: 9,
        y: 5,
        direcao: 'esquerda',
        comportamento: 'trabalho_posto',
        aparencia: { racaId: 'homem_peixe', corPeleId: 'pele_azul_marinho' }
      }
    ];

    npcMgr.criarNpcsDoMapa(listaNpcs, 32);
    expect(npcMgr.npcs).toHaveLength(2);

    const makino = npcMgr.obterNpcEm(4, 5);
    const guardaPeixe = npcMgr.obterNpcEm(9, 5);
    expect(makino.sprite.x).toBe(4 * 32 + 16);
    expect(makino.sprite.y).toBe(6 * 32);
    expect(guardaPeixe.perfilFisico.rigId).toBe('humanoide_robusto');

    // Aproximação do jogador faz o NPC virar sem deslocar sua posição física
    const posMakinoAntes = { x: makino.sprite.x, y: makino.sprite.y };
    npcMgr.atualizarComportamentos(16, { x: 5, y: 5 });
    expect(makino.direcao).toBe('direita');
    expect(makino.sprite.x).toBe(posMakinoAntes.x);
    expect(makino.sprite.y).toBe(posMakinoAntes.y);

    // Troca de spritesheet do NPC para modular 64x64 preserva exatamente (x, y) dos pés
    npcMgr.trocarSpritesheetNpc('npc_peixe_teste', 'mod_npc_peixe_64', {
      modoVisual: 'modular',
      racaId: 'homem_peixe',
      framesPorDirecao: 4
    });
    expect(guardaPeixe.sprite.x).toBe(9 * 32 + 16);
    expect(guardaPeixe.sprite.y).toBe(6 * 32);
    expect(guardaPeixe.sprite.originY).toBe(0.875);

    // Patrulha autônoma move o NPC para o tile vizinho mantendo a base física e colisão sincronizadas
    npcMgr.atualizarComportamentos(1500, { x: 1, y: 1 });
    expect(makino.x).toBe(5);
    expect(makino.sprite.x).toBe(5 * 32 + 16);
    expect(makino.sprite.y).toBe(6 * 32);
    expect(colisao.podeMoverPara(5, 5, 'jogador')).toBe(false);
  });

  // ==========================================================================
  // BLOCO 3: ANIMAÇÕES DIRECIONAIS, FALLBACKS E ESPELHAMENTO
  // ==========================================================================
  it('4. Animações direcionais: 4 direções, parado, caminhada, corrida, ataque direcional, dano, morte, prioridades e fallback seguro', () => {
    const scene = criarScenePhaserCompletaMock();
    const sprite = criarSpriteMock(100, 100, 'heroi_proc_3x4', 0);
    const anim = new PlayerAnimations(scene, 'heroi_proc_3x4', {
      modoVisual: 'procedural',
      framesPorDirecao: 3,
      totalFrames: 12
    });

    // Verifica que todas as 4 direções produzem frames reais dentro de [0..11] para todos os estados
    for (const dir of ['baixo', 'cima', 'esquerda', 'direita']) {
      const rParado = anim.reproduzirRepouso(sprite, dir);
      expect(rParado.executada).toBe(true);
      expect(rParado.ordemCamadas).toEqual(ORDEM_CAMADAS_POR_DIRECAO[dir]);

      const rWalk = anim.reproduzirCaminhada(sprite, dir);
      expect(rWalk.executada).toBe(true);
      expect(rWalk.frames.every((f) => f >= 0 && f < 12)).toBe(true);

      const rRun = anim.reproduzirCorrida(sprite, dir);
      expect(rRun.executada).toBe(true);
      expect(rRun.usouFallback).toBe(true); // procedural 3x4 usa fallback acelerado
    }

    // Ataque respeita a direção do personagem (cima usa frames de cima 3..5; esquerda usa 6..8!)
    let ataqueConcluido = false;
    const rAtkCima = anim.reproduzirAtaque(sprite, () => { ataqueConcluido = true; }, 'cima');
    expect(rAtkCima.executada).toBe(true);
    expect(rAtkCima.direcao).toBe('cima');
    expect(rAtkCima.frames.every((f) => f >= 3 && f <= 5)).toBe(true);

    // Dano NÃO pode interromper ataque em andamento!
    const rDanoDuranteAtk = anim.reproduzirDano(sprite, null, 'cima');
    expect(rDanoDuranteAtk.executada).toBe(false);

    // Após concluir o ataque, dano executa normalmente
    sprite.dispararAnimationComplete();
    expect(ataqueConcluido).toBe(true);

    let danoConcluido = false;
    const rDano = anim.reproduzirDano(sprite, () => { danoConcluido = true; }, 'esquerda');
    expect(rDano.executada).toBe(true);
    expect(rDano.direcao).toBe('esquerda');
    sprite.dispararAnimationComplete();
    expect(danoConcluido).toBe(true);

    // Morte bloqueia estados inferiores (parado, caminhada, dano) até reviver()
    const rMorte = anim.reproduzirMorte(sprite, null, 'baixo');
    expect(rMorte.executada).toBe(true);
    expect(anim.morto).toBe(true);
    expect(anim.reproduzirCaminhada(sprite, 'baixo').executada).toBe(false);
    expect(anim.reproduzirDano(sprite, null, 'baixo').executada).toBe(false);

    // Reviver restaura o fluxo normal
    const rRev = anim.reviver(sprite, 'baixo');
    expect(rRev.executada).toBe(true);
    expect(anim.morto).toBe(false);
  });

  it('5. Política estrita de espelhamento (permiteEspelhamento): espelha somente quando válido e bloqueia camadas/armas assimétricas', () => {
    const scene = criarScenePhaserCompletaMock();

    // 5a. Peça simétrica com apenas ['baixo', 'cima', 'esquerda'] PODE espelhar para 'direita'
    const animSimetrico = new CharacterDirectionalAnimator(scene, 'sheet_simetrico', {
      direcoesDisponiveis: ['baixo', 'cima', 'esquerda'],
      permiteEspelhamento: true,
      possuiCamadaAssimetrica: false
    });
    const spr1 = criarSpriteMock(0, 0, 'sheet_simetrico', 0);
    const resDir = animSimetrico.reproduzirRepouso(spr1, 'direita');
    expect(resDir.espelharX).toBe(true);
    expect(resDir.direcaoEfetiva).toBe('esquerda');
    expect(spr1.flipX).toBe(true);

    // 5b. Personagem com marca facial/arma assimétrica NÃO espelha automaticamente!
    const animAssimetrico = new CharacterDirectionalAnimator(scene, 'sheet_assimetrico', {
      direcoesDisponiveis: ['baixo', 'cima', 'esquerda'],
      permiteEspelhamento: true,
      possuiCamadaAssimetrica: true
    });
    const spr2 = criarSpriteMock(0, 0, 'sheet_assimetrico', 0);
    const resDirAss = animAssimetrico.reproduzirRepouso(spr2, 'direita');
    expect(resDirAss.espelharX).toBe(false);
    expect(spr2.flipX).toBe(false);
    expect(resDirAss.direcaoEfetiva).toBe('baixo'); // fallback seguro sem espelhamento inválido

    // 5c. Spritesheet com todas as 4 direções nativas NUNCA aplica flipX desnecessário
    const anim4Dir = new CharacterDirectionalAnimator(scene, 'sheet_4dir', {
      direcoesDisponiveis: ['baixo', 'cima', 'esquerda', 'direita'],
      permiteEspelhamento: true
    });
    const spr3 = criarSpriteMock(0, 0, 'sheet_4dir', 0);
    expect(anim4Dir.reproduzirRepouso(spr3, 'direita').espelharX).toBe(false);
    expect(spr3.flipX).toBe(false);
  });

  // ==========================================================================
  // BLOCO 4: REGRESSÃO (APARÊNCIA LEGADA, Y-SORT, MORTE/REVIVE E INTERAÇÃO)
  // ==========================================================================
  it('6. Regressão: aparência legada, estabilidade de âncoras entre frames, Y-Sort com árvores e fluxo de morte/ressurreição', () => {
    const mapa = criarMapaSimples();
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    // Simula jogador com aparência estritamente legada
    playerService.definirEstado({
      ...playerService.obterEstado(),
      aparencia: {
        corPele: '#e0ac69',
        corCabelo: '#0f172a',
        corRoupa: '#2563eb',
        corCalca: '#78350f',
        acessorio: 'bandana'
      }
    });

    const colisao = new CollisionManager(mapa);
    const scene = criarScenePhaserCompletaMock();
    const textureFactory = { gerarSpritesheetPersonagem: vi.fn() };
    const npcMgr = new NPCManager(scene, textureFactory, colisao, { anchorService });
    npcMgr.criarNpcsDoMapa(
      [{ id: 'npc_frente', nome: 'Mercador', x: 6, y: 6, direcao: 'cima', aparencia: {} }],
      32
    );
    const interactionMgr = new InteractionManager(mapa, npcMgr, playerService, bus);

    const player = new PlayerController(scene, {
      mapa,
      posicaoInicial: { x: 6, y: 5 },
      textureFactory,
      collisionManager: colisao,
      interactionManager: interactionMgr,
      anchorService,
      playerService,
      bus
    });

    // Interação à frente com NPC em (6, 6) preservada intacta
    expect(interactionMgr.alvoAtual?.tipo).toBe('npc');
    expect(interactionMgr.alvoAtual?.entidade?.id).toBe('npc_frente');

    // Y-Sort: jogador em y=5 fica ATRÁS do NPC em y=6
    const npcFrente = npcMgr.obterNpcEm(6, 6);
    expect(player.sprite.depth).toBeLessThan(npcFrente.sprite.depth);

    // Morte em procedural ativa fallback visual (ângulo 90 / tint) sem deslocar tileX/tileY
    player.reproduzirMorteVisual('baixo');
    expect(player.morto).toBe(true);
    expect(player.sprite.angle).toBe(90);
    expect(player.tileX).toBe(6);
    expect(player.tileY).toBe(5);

    // Revive restaura ângulo 0, alpha 1 e mantém a posição dos pés exata
    player.reviverVisual('baixo');
    expect(player.morto).toBe(false);
    expect(player.sprite.angle).toBe(0);
    expect(player.sprite.alpha).toBe(1);
    expect(player.sprite.x).toBe(6 * 32 + 16);
    expect(player.sprite.y).toBe(6 * 32);

    // Âncora de arma acompanha o frame de ataque sem deslocar o ponto físico dos pés
    const ancPesAntes = player.obterAncoraMundo('pes');
    const ancArmaIdle = player.obterAncoraMundo('arma');
    expect(ancPesAntes.worldX).toBe(6 * 32 + 16);
    expect(ancPesAntes.worldY).toBe(6 * 32);
    expect(ancArmaIdle.worldY).toBeLessThan(ancPesAntes.worldY);
  });
});
