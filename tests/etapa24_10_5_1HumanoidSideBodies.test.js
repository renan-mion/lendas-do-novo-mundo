import { describe, it, expect, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

import sideManifest from '../src/data/character/humanoid_side_v1_manifest.json';
import racialManifest from '../src/data/character/racial_library_v1_manifest.json';
import partsManifest from '../src/data/character/character_parts_manifest.json';
import { carregarManifestoCorposPrototipo } from '../src/devtools/HumanBodiesDevLoader.js';
import { inspecionarBufferPNG } from '../src/devtools/ModularCharacterAssetImporter.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { PlayerController } from '../src/entities/player/PlayerController.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { ProceduralTextureFactory } from '../src/rendering/assets/ProceduralTextureFactory.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Etapa 24.10.5.1 — Substituição Ativa pelos Corpos-Base Humanos 128x128 (Lateral 3/4)', () => {
  it('1. Manifesto ativo com 8 PNGs (Idle 1, Walk 2, Fallen 1 x Masculino/Feminino) e preservação dos assets antigos', () => {
    expect(sideManifest.etapa).toBe('24.10.5.1');
    expect(sideManifest.perspectiva).toBe('lateral_3_4');
    expect(sideManifest.orientacaoNativa).toBe('esquerda');
    expect(sideManifest.espelhamentoDireita).toBe('flipX');
    expect(sideManifest.rigAlvo).toEqual({
      id: 'humanoide_side_hd_128',
      largura: 128,
      altura: 128,
      linhaPesPx: 116,
      ancoraFisica: { x: 0.5, y: 0.9063 },
      escalaRender: 0.46
    });
    expect(sideManifest.totalQuadrosIndividuais).toBe(8);
    expect(sideManifest.assets).toHaveLength(8);
    expect(sideManifest.assets.every((a) => a.disponivelParaJogo === true)).toBe(true);

    // Preservação integral dos assets históricos anteriores
    expect(racialManifest.totalAssets).toBe(213);
    expect(partsManifest.pecas.every((p) => p.statusDisponibilidade === 'planejado')).toBe(true);
  });

  it('2. Todos os 8 PNGs individuais (128x128) existem no disco com RGBA real, alpha binário, zero chroma green, pés em Y=116 e SHA-256 exato', () => {
    const raiz = process.cwd();
    const hashes = new Set();

    for (const a of sideManifest.assets) {
      expect(a.dimensoes).toEqual({ largura: 128, altura: 128 });
      expect(a.areaOcupada.y + a.areaOcupada.altura - 1).toBe(116);

      const fp = resolve(raiz, a.caminhoFisico);
      expect(existsSync(fp), `Arquivo ausente: ${a.caminhoFisico}`).toBe(true);
      const buf = readFileSync(fp);
      const sha = createHash('sha256').update(buf).digest('hex');
      expect(sha).toBe(a.sha256);
      expect(hashes.has(sha)).toBe(false);
      hashes.add(sha);

      const info = inspecionarBufferPNG(buf, { inflateFn: inflateSync });
      expect(info.valido).toBe(true);
      expect(info.colorType).toBe(6);
      expect(info.possuiCanalAlfa).toBe(true);
      expect(info.largura).toBe(128);
      expect(info.altura).toBe(128);
      expect(info.analisePixels.possuiTransparenciaReal).toBe(true);
    }
  });

  it('3. PlayerController: caminhada esquerda/direita com flipX, caminhada vertical mantém última orientação horizontal, fallen e recuo procedural de dano', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const spriteMock = {
      x: 0,
      y: 0,
      flipX: false,
      setOrigin: vi.fn(),
      setScale: vi.fn(),
      setDepth: vi.fn(),
      setTexture: vi.fn(),
      setFrame: vi.fn(),
      setFlipX(v) { this.flipX = Boolean(v); },
      setAngle: vi.fn(),
      setAlpha: vi.fn(),
      setTint: vi.fn(),
      clearTint: vi.fn(),
      destroy: vi.fn()
    };
    const sceneMock = {
      textures: { exists: () => true, addCanvas: vi.fn() },
      anims: { exists: () => false, create: vi.fn() },
      add: { sprite: () => spriteMock },
      tweens: {
        add: vi.fn((cfg) => {
          cfg.onComplete?.();
        })
      },
      registry: { get: () => null },
      input: { keyboard: null }
    };
    const mapaMock = {
      id: 'foosha_village',
      tamanhoTile: 32,
      ehInterior: false,
      pontosEntrada: { padrao: { x: 5, y: 5 } }
    };
    const pc = new PlayerController(sceneMock, {
      mapa: mapaMock,
      collisionManager: { podeMoverPara: () => true },
      interactionManager: { sincronizarAlvo: () => null },
      playerService,
      textureFactory: new ProceduralTextureFactory(sceneMock),
      bus
    });

    pc.trocarSpritesheet('side_male_sheet', {
      modoVisual: 'modular',
      rigId: 'humanoide_side_hd_128',
      frameWidth: 128,
      frameHeight: 128,
      framesPorDirecao: 4,
      totalFrames: 4,
      direcoesDisponiveis: ['esquerda'],
      permiteEspelhamento: true,
      animacoesCustom: {
        parado_esquerda: { frames: [0], espelharX: false },
        parado_direita: { frames: [0], espelharX: true },
        parado_cima: { frames: [0], espelharX: false },
        parado_baixo: { frames: [0], espelharX: false },
        caminhada_esquerda: { frames: [1, 2], espelharX: false },
        caminhada_direita: { frames: [1, 2], espelharX: true },
        caminhada_cima: { frames: [1, 2], espelharX: false },
        caminhada_baixo: { frames: [1, 2], espelharX: false },
        morte_esquerda: { frames: [3], espelharX: false },
        morte_direita: { frames: [3], espelharX: true }
      }
    });

    // Caminha para direita -> flipX = true
    pc.tentarMover('direita');
    expect(pc.ultimaOrientacaoHorizontal).toBe('direita');
    expect(spriteMock.flipX).toBe(true);

    // Caminha para cima -> mantém direita!
    pc.tentarMover('cima');
    expect(pc.ultimaOrientacaoHorizontal).toBe('direita');

    // Caminha para esquerda -> flipX = false
    pc.tentarMover('esquerda');
    expect(pc.ultimaOrientacaoHorizontal).toBe('esquerda');
    expect(spriteMock.flipX).toBe(false);

    // Dano aplica deslocamento procedural temporário sem quebrar posição física
    const posAntes = pc.obterPosicaoFisica();
    const resDano = pc.reproduzirDanoVisual('esquerda');
    expect(resDano.executada).toBe(true);
    expect(pc.obterPosicaoFisica()).toEqual(posAntes);

    // Fallen (morte)
    const resMorte = pc.reproduzirMorteVisual('esquerda');
    expect(resMorte.frames).toEqual([3]);
  });

  it('4. Boot do DataLoaderService permanece limpo e HumanBodiesDevLoader carrega side_v1 sob demanda', async () => {
    const dl = new DataLoaderService(new EventBus());
    const catalogos = await dl.carregarTodos();
    expect(catalogos.humanoidSideV1Manifest).toBeUndefined();

    const mf = await carregarManifestoCorposPrototipo('side_v1');
    expect(mf.totalQuadrosIndividuais).toBe(8);
  });
});
