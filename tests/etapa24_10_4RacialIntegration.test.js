import { describe, it, expect, vi, beforeEach } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';

import sideManifest from '../src/data/character/humanoid_side_v1_manifest.json';
import racialManifest from '../src/data/character/racial_library_v1_manifest.json';
import partsManifest from '../src/data/character/character_parts_manifest.json';
import racesAppearance from '../src/data/character/races/races_appearance.json';
import {
  RACAS_BIBLIOTECA_RACIAL,
  RIG_BIBLIOTECA_RACIAL,
  DIMENSAO_QUADRO_RACIAL,
  FRAMES_POR_DIRECAO_RACIAL,
  TOTAL_FRAMES_SHEET_RACIAL,
  resolverCorpoBaseCompartilhado,
  listarCaracteristicasPorRaca,
  validarCaracteristicasRaciais,
  avaliarElegibilidadeAsset,
  validarManifestoRacialControlado,
  gerarDefinicaoAnimacoesRaciaisCustom
} from '../src/entities/character/appearance/RacialLibraryCatalog.js';
import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import { CharacterDirectionalAnimator } from '../src/entities/character/CharacterDirectionalAnimator.js';
import { CharacterPhysicalAnchorService } from '../src/entities/character/CharacterPhysicalAnchorService.js';
import { RacialLibraryAssetLoader } from '../src/rendering/animation/RacialLibraryAssetLoader.js';
import { RacialCharacterSpritesheetComposer } from '../src/rendering/animation/RacialCharacterSpritesheetComposer.js';
import { CharacterEquipmentVisualSync } from '../src/rendering/animation/CharacterEquipmentVisualSync.js';
import { CharacterCreationScreenController } from '../src/ui/screens/CharacterCreationScreenController.js';
import { AppearanceEditorModalController } from '../src/ui/screens/AppearanceEditorModalController.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { migrarDadosDoSave, prepararJogadorParaSalvar } from '../src/services/persistence/SaveMigrations.js';
import { RouteManager } from '../src/systems/progression/RouteManager.js';
import { AbilityManager } from '../src/systems/abilities/AbilityManager.js';
import { EventBus } from '../src/core/EventBus.js';

function criarMockCanvas2D(w = 128, h = 128) {
  const operacoes = [];
  const ctx = {
    imageSmoothingEnabled: true,
    fillStyle: '',
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    clearRect: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    fillRect: vi.fn((x, y, rw, rh) => operacoes.push({ tipo: 'fillRect', x, y, w: rw, h: rh, cor: ctx.fillStyle })),
    drawImage: vi.fn((img, ...args) => operacoes.push({ tipo: 'drawImage', img, args }))
  };
  return {
    width: w,
    height: h,
    operacoes,
    getContext: () => ctx
  };
}

function carregarPngRealDoDisco(asset) {
  const fp = resolve(process.cwd(), asset.caminhoFisico);
  if (!existsSync(fp)) return null;
  const bytes = readFileSync(fp);
  const w = bytes.readUInt32BE(16);
  const h = bytes.readUInt32BE(20);
  let off = 8;
  const idats = [];
  while (off + 12 <= bytes.length) {
    const len = bytes.readUInt32BE(off);
    const tipo = bytes.subarray(off + 4, off + 8).toString('ascii');
    if (tipo === 'IDAT') idats.push(bytes.subarray(off + 8, off + 8 + len));
    if (tipo === 'IEND') break;
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idats));
  return {
    width: w,
    height: h,
    src: asset.caminho,
    assetId: asset.id,
    rawBytes: raw.length
  };
}

describe('Etapa 24.10.5.1 — Substituição dos Corpos-Base Humanos (humanoid_side_v1, Lateral 3/4, 128x128)', () => {
  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Seleção do corpo masculino/feminino lateral 3/4 (128x128, Y=116) compartilhado pelas 5 raças sem duplicação e sem fallback para corpos antigos', () => {
    expect(RACAS_BIBLIOTECA_RACIAL).toEqual([
      'humano',
      'homem_peixe',
      'habitante_do_ceu',
      'mink',
      'ciborgue'
    ]);

    const caminhosMasculinos = new Set();
    const caminhosFemininos = new Set();

    for (const racaId of RACAS_BIBLIOTECA_RACIAL) {
      const m = resolverCorpoBaseCompartilhado(racaId, 'masculino');
      const f = resolverCorpoBaseCompartilhado(racaId, 'feminino');

      expect(m).not.toBeNull();
      expect(f).not.toBeNull();
      expect(m.caminhoBase).toBe('humanoid_side_v1/male');
      expect(f.caminhoBase).toBe('humanoid_side_v1/female');
      expect(m.modeloBase).toBe('humanoid_side_male');
      expect(f.modeloBase).toBe('humanoid_side_female');
      expect(m.perspectiva).toBe('lateral_3_4');
      expect(m.orientacaoNativa).toBe('esquerda');
      expect(m.espelhamentoDireita).toBe('flipX');
      expect(m.rigId).toBe(RIG_BIBLIOTECA_RACIAL);
      expect(m.quadro).toEqual({ largura: DIMENSAO_QUADRO_RACIAL, altura: DIMENSAO_QUADRO_RACIAL });
      expect(f.quadro).toEqual({ largura: DIMENSAO_QUADRO_RACIAL, altura: DIMENSAO_QUADRO_RACIAL });

      caminhosMasculinos.add(m.caminhoBase);
      caminhosFemininos.add(f.caminhoBase);
    }

    expect(caminhosMasculinos.size).toBe(1);
    expect(caminhosFemininos.size).toBe(1);

    // Sereiano e Tribo Yokai ficam fora do escopo e suas definições permanecem intactas
    expect(resolverCorpoBaseCompartilhado('sereiano', 'masculino')).toBeNull();
    expect(resolverCorpoBaseCompartilhado('tribo_yokai', 'feminino')).toBeNull();
    expect(racesAppearance.racas.sereiano).toBeDefined();
    expect(racesAppearance.racas.tribo_yokai).toBeDefined();

    // Preservação integral dos assets históricos antigos
    expect(racialManifest.totalAssets).toBe(213);
    expect(partsManifest.pecas.every((p) => p.statusDisponibilidade === 'planejado' && p.caminho === null)).toBe(true);
  });

  it('2. Validação individual dos 8 novos PNGs (128x128 RGBA) e rejeição de sprites antigos', () => {
    const validacao = validarManifestoRacialControlado(sideManifest, {
      verificarExistenciaFn: (caminhoFisico) => existsSync(resolve(process.cwd(), caminhoFisico))
    });

    expect(validacao.valido).toBe(true);
    expect(validacao.totalInspecionados).toBe(8);
    expect(validacao.totalAprovados).toBe(8);
    expect(validacao.totalRejeitados).toBe(0);

    // Tentar injetar um asset antigo da racial_library_v1 é rejeitado (sem fallback silencioso)
    const antigo = racialManifest.assets[0];
    expect(avaliarElegibilidadeAsset(antigo).elegivel).toBe(false);
  });

  it('3. Bloqueio de características incompatíveis e validação de contrato', () => {
    const am = new AppearanceManager();
    expect(validarCaracteristicasRaciais('humano', { wings: true }).valido).toBe(false);
    expect(validarCaracteristicasRaciais('mink', { dorsal_fin: true }).valido).toBe(false);
    expect(() =>
      am.construirAparencia('mink', { caracteristicasRaciaisAtivas: { wings: true } }, true)
    ).toThrow(/não é compatível com a raça/i);
  });

  it('4. Carregamento sob demanda exclusivo de humanoid_side_v1, cache e isolamento de assets ausentes', async () => {
    const dl = new DataLoaderService(new EventBus());
    const catalogosBoot = await dl.carregarTodos();
    expect(catalogosBoot.humanoidSideV1Manifest).toBeUndefined();

    const loaderSpy = vi.fn((asset) => carregarPngRealDoDisco(asset));
    const assetLoader = new RacialLibraryAssetLoader({ carregarImagemFn: loaderSpy });
    const composer = new RacialCharacterSpritesheetComposer({
      assetLoader,
      criarCanvasFn: criarMockCanvas2D
    });

    const am = new AppearanceManager();
    const apFem = am.construirAparencia('habitante_do_ceu', { genero: 'feminino' }, true);

    const sheet1 = await composer.comporSpritesheetCompleta(apFem, {
      racaId: 'habitante_do_ceu',
      registrarNoPhaser: false
    });
    expect(sheet1.ok).toBe(true);
    expect(sheet1.doCache).toBe(false);
    expect(sheet1.fonteBiblioteca).toBe('humanoid_side_v1');
    expect(sheet1.quadrosCompostos).toBe(TOTAL_FRAMES_SHEET_RACIAL);

    const metricas = assetLoader.obterMetricas();
    expect(metricas.generosCarregados).toEqual(['female']);
    expect(metricas.caminhosCarregados.every((c) => c.startsWith('assets/sprites/characters/humanoid_side_v1/female/'))).toBe(true);
    expect(metricas.caminhosCarregados.some((c) => c.includes('racial_library_v1'))).toBe(false);

    // Segunda chamada idêntica usa cache LRU (0 novas leituras)
    const antes = loaderSpy.mock.calls.length;
    const sheet2 = await composer.comporSpritesheetCompleta(apFem, {
      racaId: 'habitante_do_ceu',
      registrarNoPhaser: false
    });
    expect(sheet2.ok).toBe(true);
    expect(sheet2.doCache).toBe(true);
    expect(loaderSpy.mock.calls.length).toBe(antes);
  });

  it('5. Comportamento das animações: Idle (1q), Walk (2q), Fallen (1q), espelhamento flipX na direita e manutenção da orientação horizontal no movimento vertical', async () => {
    const animCustom = gerarDefinicaoAnimacoesRaciaisCustom();
    const animsCriadas = new Map();
    const mockScene = {
      anims: {
        exists: (k) => animsCriadas.has(k),
        create: (cfg) => animsCriadas.set(cfg.key, cfg)
      }
    };
    const animator = new CharacterDirectionalAnimator(mockScene, 'side_sheet_test', {
      modoVisual: 'modular',
      direcaoInicial: 'esquerda',
      direcoesDisponiveis: ['esquerda'],
      framesPorDirecao: FRAMES_POR_DIRECAO_RACIAL,
      totalFrames: TOTAL_FRAMES_SHEET_RACIAL,
      animacoesCustom: animCustom
    });

    const spriteMock = {
      flipX: false,
      setFlipX(v) { this.flipX = Boolean(v); },
      setFrame: vi.fn()
    };

    // 1. Idle (esquerda nativa -> flipX false)
    const rIdle = animator.reproduzirRepouso(spriteMock, 'esquerda');
    expect(rIdle.frames).toEqual([0]);
    expect(rIdle.espelharX).toBe(false);
    expect(spriteMock.flipX).toBe(false);

    // 2. Walk direita -> espelhamento horizontal flipX = true
    const rWalkDir = animator.reproduzirCaminhada(spriteMock, 'direita');
    expect(rWalkDir.frames).toEqual([1, 2]);
    expect(rWalkDir.espelharX).toBe(true);
    expect(spriteMock.flipX).toBe(true);

    // 3. Movimento vertical (cima / baixo) MANTÉM a última orientação horizontal (direita -> flipX true)!
    const rWalkCima = animator.reproduzirCaminhada(spriteMock, 'cima');
    expect(rWalkCima.frames).toEqual([1, 2]);
    expect(rWalkCima.espelharX).toBe(true);
    expect(spriteMock.flipX).toBe(true);

    // Muda para esquerda e depois anda para baixo -> mantém esquerda (flipX false)!
    animator.reproduzirCaminhada(spriteMock, 'esquerda');
    expect(spriteMock.flipX).toBe(false);
    animator.reproduzirCaminhada(spriteMock, 'baixo');
    expect(spriteMock.flipX).toBe(false);

    // 4. Fallen (morte/dormindo/inconsciente) -> frame [3]
    const rFallen = animator.reproduzirMorte(spriteMock, null, 'direita');
    expect(rFallen.frames).toEqual([3]);
    expect(rFallen.espelharX).toBe(true);
    expect(spriteMock.flipX).toBe(true);

    // 5. Ancoragem física e hitbox 1x1 imutáveis across all 5 races
    const anchorService = new CharacterPhysicalAnchorService({ tamanhoTile: 32 });
    const posRef = anchorService.calcularPosicaoFisica(6, 9);
    for (const racaId of RACAS_BIBLIOTECA_RACIAL) {
      const perfil = anchorService.resolverPerfilPersonagem({
        racaId,
        rigId: RIG_BIBLIOTECA_RACIAL,
        modoVisual: 'modular'
      });
      const transf = anchorService.calcularTransformacaoSprite(6, 9, perfil);
      expect(transf.worldX).toBe(posRef.peMundoX);
      expect(transf.worldY).toBe(posRef.peMundoY);
      expect(transf.fisica.areaFisica).toEqual({ x: 192, y: 288, largura: 32, altura: 32 });
    }
  });

  it('6. Fluxo ativo completo: Criação -> Sync in-game (128x128) -> Editor -> Save -> Restauração', async () => {
    const bus = new EventBus();
    const dataLoader = new DataLoaderService(bus);
    await dataLoader.carregarTodos();

    const playerService = new PlayerStateService(bus);
    const routeManager = new RouteManager(bus);
    const abilityManager = new AbilityManager(dataLoader.cache.habilidades, bus);
    const mapaStorage = new Map();
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    });

    const assetLoader = new RacialLibraryAssetLoader({ carregarImagemFn: carregarPngRealDoDisco });
    const racialComposer = new RacialCharacterSpritesheetComposer({
      assetLoader,
      criarCanvasFn: criarMockCanvas2D
    });

    const app = {
      bus,
      dataLoader,
      playerService,
      routeManager,
      abilityManager,
      storage,
      appearanceManager: playerService.appearanceManager,
      iniciarNovoJogoComFicha: vi.fn((ficha) => playerService.definirEstado(ficha))
    };

    const criacao = new CharacterCreationScreenController(app, bus, { racialComposer });
    criacao.registrarEventos();
    criacao.abrir();

    document.getElementById('criacao-raca').value = 'mink';
    document.getElementById('criacao-raca').dispatchEvent(new Event('change'));
    document.getElementById('criacao-genero').value = 'feminino';
    document.getElementById('criacao-genero').dispatchEvent(new Event('change'));

    const ficha = criacao.confirmarCriacao();
    expect(ficha.raca.id).toBe('mink');
    expect(ficha.aparencia.genero).toBe('feminino');

    const trocarMock = vi.fn();
    const sync = new CharacterEquipmentVisualSync({
      bus,
      playerService,
      playerController: { direcao: 'esquerda', trocarSpritesheet: trocarMock },
      racialComposer,
      appearanceManager: playerService.appearanceManager
    });
    const resSync = await sync.sincronizarAgora('jogador', { forcar: true });
    expect(resSync.ok).toBe(true);
    expect(resSync.usouFallbackProcedural).toBe(false);
    expect(trocarMock).toHaveBeenCalledTimes(1);

    const [, metaTroca] = trocarMock.mock.calls[0];
    expect(metaTroca.rigId).toBe('humanoide_side_hd_128');
    expect(metaTroca.frameWidth).toBe(128);
    expect(metaTroca.frameHeight).toBe(128);
    expect(metaTroca.totalFrames).toBe(4);
    expect(metaTroca.direcoesDisponiveis).toEqual(['esquerda']);
    expect(metaTroca.permiteEspelhamento).toBe(true);

    const editor = new AppearanceEditorModalController(app, bus, { racialComposer });
    editor.iniciar();
    expect(editor.abrir()).toBe(true);
    expect(editor.selecionarOpcao('genero', 'masculino').ok).toBe(true);
    const resConf = await editor.confirmar();
    expect(resConf.ok).toBe(true);
    expect(resConf.salvo).toBe(true);

    const salvo = storage.carregar();
    const migrado = migrarDadosDoSave({ jogador: prepararJogadorParaSalvar(salvo.jogador) }, 5);
    expect(migrado.jogador.aparencia.genero).toBe('masculino');
  });
});
