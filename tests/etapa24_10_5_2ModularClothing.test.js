import { describe, it, expect, vi, beforeEach } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

import clothingManifest from '../src/data/character/clothing_side_v1_manifest.json';
import {
  RACAS_BIBLIOTECA_RACIAL,
  listarRoupasLateraisPorCategoria,
  validarManifestoRoupasLaterais
} from '../src/entities/character/appearance/RacialLibraryCatalog.js';
import { RacialLibraryAssetLoader } from '../src/rendering/animation/RacialLibraryAssetLoader.js';
import { RacialCharacterSpritesheetComposer } from '../src/rendering/animation/RacialCharacterSpritesheetComposer.js';
import { CharacterCreationScreenController } from '../src/ui/screens/CharacterCreationScreenController.js';
import { AppearanceEditorModalController, CATEGORIAS_EDITOR_ATIVAS } from '../src/ui/screens/AppearanceEditorModalController.js';
import { carregarManifestoCorposPrototipo } from '../src/devtools/HumanBodiesDevLoader.js';
import { inspecionarBufferPNG } from '../src/devtools/ModularCharacterAssetImporter.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { RouteManager } from '../src/systems/progression/RouteManager.js';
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
    drawImage: vi.fn((img, ...args) => operacoes.push({ tipo: 'drawImage', img, args }))
  };
  return { width: w, height: h, operacoes, getContext: () => ctx };
}

function carregarPngReal(asset) {
  const fp = resolve(process.cwd(), asset.caminhoFisico);
  if (!existsSync(fp)) return null;
  const buf = readFileSync(fp);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    src: asset.caminho,
    assetId: asset.id
  };
}

describe('Etapa 24.10.5.2 — Primeira Biblioteca de Roupas Modulares (clothing_side_v1) e Limpeza da UI', () => {
  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Todos os 64 PNGs modulares (3 camisas, 3 calças, 2 calçados x M/F x 4 estados) existem em 128x128 RGBA com SHA-256 exato', () => {
    expect(clothingManifest.etapa).toBe('24.10.5.2');
    expect(clothingManifest.totalSprites).toBe(64);
    expect(clothingManifest.assets).toHaveLength(64);

    const val = validarManifestoRoupasLaterais(clothingManifest, {
      verificarExistenciaFn: (caminhoFisico) => existsSync(resolve(process.cwd(), caminhoFisico))
    });
    expect(val.valido).toBe(true);
    expect(val.totalAprovados).toBe(64);
    expect(val.totalRejeitados).toBe(0);

    const raiz = process.cwd();
    const hashes = new Set();
    for (const a of clothingManifest.assets) {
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

  it('2. Composição modular combina livremente corpo + calça + calçado + camisa na ordem correta e espelha em flipX na direita', async () => {
    const loader = new RacialLibraryAssetLoader({ carregarImagemFn: carregarPngReal });
    const composer = new RacialCharacterSpritesheetComposer({
      assetLoader: loader,
      criarCanvasFn: criarMockCanvas2D
    });

    const aparencia = {
      racaId: 'humano',
      genero: 'feminino',
      vestuario: {
        top: { id: 'side_top_pirate', cor: '#b91c1c' },
        bottom: { id: 'side_bottom_sailor', cor: '#1e3a8a' },
        footwear: { id: 'side_boots_adventurer', cor: '#78350f' }
      }
    };

    const resEsq = await composer.comporQuadroPreview(criarMockCanvas2D(128, 128), aparencia, {
      animacao: 'walk',
      direcao: 'esquerda',
      frameIndex: 1
    });
    expect(resEsq.ok).toBe(true);
    expect(resEsq.espelharX).toBe(false);
    expect(resEsq.camadasDesenhadas.map((c) => c.camada)).toEqual(['body', 'bottom', 'footwear', 'top']);
    expect(resEsq.camadasDesenhadas[1].pecaId).toBe('side_bottom_sailor');
    expect(resEsq.camadasDesenhadas[2].pecaId).toBe('side_boots_adventurer');
    expect(resEsq.camadasDesenhadas[3].pecaId).toBe('side_top_pirate');

    const resDir = await composer.comporQuadroPreview(criarMockCanvas2D(128, 128), aparencia, {
      animacao: 'idle',
      direcao: 'direita',
      frameIndex: 0
    });
    expect(resDir.ok).toBe(true);
    expect(resDir.espelharX).toBe(true);
    expect(resDir.camadasDesenhadas.every((c) => c.espelharX === true)).toBe(true);
  });

  it('3. Gerador e Editor de Personagem exibem apenas opções com assets reais (removendo cabelo, rosto, variação racial, acessórios e roupas antigas)', async () => {
    const bus = new EventBus();
    const dataLoader = new DataLoaderService(bus);
    await dataLoader.carregarTodos();

    const playerService = new PlayerStateService(bus);
    const app = {
      bus,
      dataLoader,
      playerService,
      routeManager: new RouteManager(bus),
      abilityManager: null,
      appearanceManager: playerService.appearanceManager,
      shipService: { sincronizarComJogador: vi.fn() },
      bountyManager: { inicializarParaJogador: vi.fn() },
      reputationSystem: { inicializarParaFaccao: vi.fn() },
      questManager: { inicializarCampanha: vi.fn() },
      crewSystem: { definirEstado: vi.fn() },
      sceneManager: { irPara: vi.fn() }
    };

    const criacao = new CharacterCreationScreenController(app, bus);
    criacao.registrarEventos();
    criacao.abrir();

    // Opções antigas sem assets foram removidas do DOM de criação
    expect(document.getElementById('criacao-cabelo')).toBeNull();
    expect(document.getElementById('criacao-cor-cabelo')).toBeNull();
    expect(document.getElementById('criacao-rosto')).toBeNull();
    expect(document.getElementById('criacao-variacao-racial')).toBeNull();
    expect(document.getElementById('criacao-roupa-accessory')).toBeNull();
    expect(document.getElementById('criacao-caracteristicas-raciais-box')).toBeNull();

    // Apenas as 5 raças suportadas
    const racasUi = [...document.getElementById('criacao-raca').options].map((o) => o.value);
    expect(racasUi).toEqual([...RACAS_BIBLIOTECA_RACIAL]);

    // Apenas roupas modulares reais (`clothing_side_v1`) nos seletores de vestuário
    const topsUi = [...document.getElementById('criacao-roupa-top').options].map((o) => o.value);
    const botsUi = [...document.getElementById('criacao-roupa-bottom').options].map((o) => o.value);
    const footsUi = [...document.getElementById('criacao-roupa-footwear').options].map((o) => o.value);
    expect(topsUi).toEqual(listarRoupasLateraisPorCategoria('top').map((p) => p.id));
    expect(botsUi).toEqual(listarRoupasLateraisPorCategoria('bottom').map((p) => p.id));
    expect(footsUi).toEqual(listarRoupasLateraisPorCategoria('footwear').map((p) => p.id));

    // Combina roupas de estilos diferentes e cria personagem com sucesso
    document.getElementById('criacao-genero').value = 'feminino';
    document.getElementById('criacao-roupa-top').value = 'side_top_sailor';
    document.getElementById('criacao-roupa-bottom').value = 'side_bottom_pirate';
    document.getElementById('criacao-roupa-footwear').value = 'side_boots_adventurer';
    const ficha = criacao.confirmarCriacao();
    expect(ficha.aparencia.genero).toBe('feminino');
    expect(ficha.aparencia.vestuario.top.id).toBe('side_top_sailor');
    expect(ficha.aparencia.vestuario.bottom.id).toBe('side_bottom_pirate');
    expect(ficha.aparencia.vestuario.footwear.id).toBe('side_boots_adventurer');

    // Editor exibe apenas as abas ativas com assets (`corpo` e `roupas`)
    expect(CATEGORIAS_EDITOR_ATIVAS.map((c) => c.id)).toEqual(['corpo', 'roupas']);
    const editor = new AppearanceEditorModalController(app, bus);
    editor.abrir();
    const abasDom = [...document.querySelectorAll('#editor-aparencia-abas [data-editor-cat]')].map(
      (b) => b.dataset.editorCat
    );
    expect(abasDom).toEqual(['corpo', 'roupas']);
    expect(editor.selecionarOpcao('top', 'side_top_pirate').ok).toBe(true);
    expect(editor.selecionarOpcao('bottom', 'side_bottom_adventurer').ok).toBe(true);
    expect(editor.selecionarOpcao('footwear', 'side_boots_sailor').ok).toBe(true);

    // Manifesto carregado sob demanda via HumanBodiesDevLoader
    const mf = await carregarManifestoCorposPrototipo('clothing_side_v1');
    expect(mf.totalSprites).toBe(64);
  });
});
