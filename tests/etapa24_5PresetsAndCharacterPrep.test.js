import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';

import {
  CATEGORIAS_PRESET,
  ESTADOS_CONVERSAO_PERSONAGEM,
  ESTADOS_ANIMACAO_PRESET,
  avaliarAnimacoesPreset
} from '../src/entities/character/presets/CharacterPresetContract.js';
import { CharacterPresetRegistry } from '../src/entities/character/presets/CharacterPresetRegistry.js';
import { CharacterPresetService } from '../src/entities/character/presets/CharacterPresetService.js';
import { CharacterRegistryService } from '../src/entities/character/CharacterRegistryService.js';
import {
  ModularCharacterAssetImporter,
  inspecionarBufferPNG
} from '../src/devtools/ModularCharacterAssetImporter.js';
import { CharacterModularityDevTool } from '../src/devtools/CharacterModularityDevTool.js';

import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import { CharacterPartsManifestValidator } from '../src/entities/character/appearance/CharacterPartsManifestValidator.js';
import { STATUS_DISPONIBILIDADE_ASSET } from '../src/entities/character/appearance/CharacterAppearanceContract.js';
import { ModularCharacterSheetBaker } from '../src/rendering/animation/ModularCharacterSheetBaker.js';
import { CharacterPhysicalAnchorService } from '../src/entities/character/CharacterPhysicalAnchorService.js';
import { PlayerController } from '../src/entities/player/PlayerController.js';
import { NPCManager } from '../src/entities/npc/NPCManager.js';
import { AppearanceEditorModalController } from '../src/ui/screens/AppearanceEditorModalController.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { EquipmentSystem } from '../src/systems/equipment/EquipmentSystem.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { InteractionManager } from '../src/world/interactions/InteractionManager.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { EventBus } from '../src/core/EventBus.js';

import realPartsManifest from '../src/data/character/character_parts_manifest.json';
import itemsCatalog from '../src/data/items/items_catalog.json';

/**
 * Gera um buffer binário PNG 100% válido em memória (assinatura + IHDR + IDAT + IEND)
 * para testar o parser real de transparência, dimensões e margens do importador sem criar PNGs no disco.
 */
function criarPngBinarioTeste(width, height, { colorType = 6, desenharRetangulo = null } = {}) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const makeChunk = (tipo, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(tipo, 4, 4, 'ascii');
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bitDepth
  ihdr[9] = colorType; // 6=RGBA, 2=RGB sem alfa
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const bpp = colorType === 6 ? 4 : 3;
  const raw = Buffer.alloc((width * bpp + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (width * bpp + 1);
    raw[rowOff] = 0; // filtro None
    for (let x = 0; x < width; x++) {
      const pOff = rowOff + 1 + x * bpp;
      const dentro =
        desenharRetangulo &&
        x >= desenharRetangulo.x &&
        x < desenharRetangulo.x + desenharRetangulo.w &&
        y >= desenharRetangulo.y &&
        y < desenharRetangulo.y + desenharRetangulo.h;
      if (colorType === 6) {
        raw[pOff] = dentro ? 220 : 0;
        raw[pOff + 1] = dentro ? 60 : 0;
        raw[pOff + 2] = dentro ? 60 : 0;
        raw[pOff + 3] = dentro ? 255 : 0;
      } else {
        raw[pOff] = dentro ? 220 : 10;
        raw[pOff + 1] = dentro ? 60 : 10;
        raw[pOff + 2] = dentro ? 60 : 10;
      }
    }
  }

  const idat = deflateSync(raw);
  return Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}

function carregarDomIndex() {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
}

describe('Etapa 24.5 — Infraestrutura de Presets e Preparação dos Personagens', () => {
  let presetService;
  let characterRegistry;
  let devTool;

  beforeEach(() => {
    presetService = new CharacterPresetService();
    characterRegistry = new CharacterRegistryService({ presetService });
    devTool = new CharacterModularityDevTool({ presetService, characterRegistry });
  });

  // ==========================================================================
  // 1. PRESETS: criação, carregamento, validação, aplicação, isolamento, fallback
  // ==========================================================================
  it('1. Presets: carrega 28 presets válidos, suporta as 6 categorias, garante imutabilidade/clonagem independente e fallback em preset inválido', () => {
    const todos = presetService.registry.listarTodos();
    expect(todos.length).toBeGreaterThanOrEqual(28);
    expect(presetService.registry.listarCategoriasSuportadas()).toEqual(CATEGORIAS_PRESET);

    // Todas as 6 categorias possuem ao menos 1 preset registrado e 100% passam validação
    for (const cat of CATEGORIAS_PRESET) {
      expect(presetService.registry.listarPorCategoria(cat).length).toBeGreaterThanOrEqual(1);
    }
    const audit = devTool.validarTodosPresets();
    expect(audit.valido).toBe(true);
    expect(audit.totalInvalidos).toBe(0);

    // Imutabilidade do template compartilhado + clonagem independente
    const templateCongelado = presetService.registry.obterTemplateCongelado('preset_npc_comum_marinheiro');
    expect(Object.isFrozen(templateCongelado)).toBe(true);
    expect(Object.isFrozen(templateCongelado.cores)).toBe(true);

    const instA = presetService.aplicarPreset('preset_npc_comum_marinheiro');
    const instB = presetService.aplicarPreset('preset_npc_comum_marinheiro');
    expect(instA.ok).toBe(true);
    expect(instB.ok).toBe(true);
    // Alterar instância A JAMAIS modifica instância B nem o preset original!
    instA.aparencia.corCabelo = '#ff00ff';
    instA.aparencia.vestimentas.top.cor = '#00ff00';
    expect(instB.aparencia.corCabelo).not.toBe('#ff00ff');
    expect(presetService.registry.obter('preset_npc_comum_marinheiro').cores.corCabelo).not.toBe('#ff00ff');

    // Preset com peças planejadas NUNCA é reportado como pronto em PNG (`modular`)
    expect(instA.disponibilidadeAssets.planejadas.length).toBeGreaterThan(0);
    expect(instA.disponibilidadeAssets.disponiveis.length).toBe(0);
    expect(instA.disponibilidadeAssets.prontoParaRenderizacaoModular).toBe(false);
    expect(instA.estadoConversao).toBe(ESTADOS_CONVERSAO_PERSONAGEM.PREPARADO);

    // Preset inexistente e preset com referência inválida acionam fallback seguro sem lançar erro
    const resInexistente = presetService.aplicarPreset('preset_que_nao_existe');
    expect(resInexistente.ok).toBe(false);
    expect(resInexistente.usouFallback).toBe(true);
    expect(resInexistente.aparencia.versaoContrato).toBe(2);

    const presetQuebrado = {
      ...presetService.registry.obter('preset_protagonista_padrao'),
      id: 'preset_ref_invalida',
      pecasPorCamada: { body: 'peca_fantasma_nao_catalogada' }
    };
    const valQuebrado = presetService.validarPreset(presetQuebrado);
    expect(valQuebrado.valido).toBe(false);
    expect(valQuebrado.erros.some((e) => e.includes('Referência inválida'))).toBe(true);
    const aplQuebrado = presetService.aplicarPreset(presetQuebrado);
    expect(aplQuebrado.usouFallback).toBe(true);

    // Criação/registro de novo preset válido em memória e rejeição de ID duplicado
    const novoPreset = {
      ...presetService.registry.obter('preset_npc_comum_artesao'),
      id: 'preset_custom_teste',
      nome: 'Artesão Customizado'
    };
    expect(presetService.registry.registrar(novoPreset).ok).toBe(true);
    expect(presetService.registry.registrar(novoPreset).ok).toBe(false); // duplicado bloqueado
  });

  // ==========================================================================
  // 2. REGISTRO DE PERSONAGENS: IDs únicos, categorias, sem preset, estados de conversão
  // ==========================================================================
  it('2. Registro central de personagens: valida 37 personagens, estados reais de conversão (zero falso modular) e compatibilidade legada', () => {
    const valReg = characterRegistry.validarRegistro();
    expect(valReg.valido).toBe(true);
    expect(valReg.totalPersonagens).toBe(37);

    // IDs únicos e todas as categorias cobertas
    const todos = characterRegistry.listarTodos();
    expect(new Set(todos.map((p) => p.id)).size).toBe(37);
    expect(characterRegistry.listarPorCategoria('protagonista')).toHaveLength(1);
    expect(characterRegistry.listarPorCategoria('npc_importante').length).toBeGreaterThanOrEqual(9);
    expect(characterRegistry.listarPorCategoria('npc_comum').length).toBeGreaterThanOrEqual(10);
    expect(characterRegistry.listarPorCategoria('chefe')).toHaveLength(6);

    // Identifica corretamente personagens sem preset (criaturas marinhas mantidas em 'legado')
    const semPreset = characterRegistry.listarSemPreset();
    expect(semPreset.map((p) => p.id)).toEqual(
      expect.arrayContaining(['fera_marinha_chefe', 'fera_marinha_tentaculo'])
    );
    expect(semPreset.every((p) => p.estadoConversao === ESTADOS_CONVERSAO_PERSONAGEM.LEGADO)).toBe(true);

    // Nenhum personagem é marcado como 'modular' enquanto manifesto só tem peças planejadas!
    expect(characterRegistry.listarPorEstadoConversao(ESTADOS_CONVERSAO_PERSONAGEM.MODULAR)).toHaveLength(0);
    expect(characterRegistry.listarPorEstadoConversao(ESTADOS_CONVERSAO_PERSONAGEM.PREPARADO)).toHaveLength(35);
    expect(characterRegistry.listarPorEstadoConversao(ESTADOS_CONVERSAO_PERSONAGEM.LEGADO)).toHaveLength(2);

    // Mesmo se um registro tentar mentir estadoConversao='modular', o serviço recalcula dinamicamente!
    characterRegistry.registrar({
      id: 'npc_falso_modular',
      nome: 'Falso Modular',
      tipoEntidade: 'npc',
      categoria: 'npc_comum',
      presetId: 'preset_npc_comum_marinheiro',
      rigId: 'humanoide_padrao',
      estadoConversao: 'modular',
      compatibilidadeModular: true
    });
    expect(characterRegistry.obter('npc_falso_modular').estadoConversao).toBe(
      ESTADOS_CONVERSAO_PERSONAGEM.PREPARADO
    );

    // Personagem legado preserva aparência legada intacta
    const resLeg = characterRegistry.resolverAparenciaPersonagem('fera_marinha_chefe', {
      corPele: '#0ea5e9',
      corRoupa: '#0284c7'
    });
    expect(resLeg.usouFallbackLegado).toBe(true);
    expect(resLeg.aparencia.corPele).toBe('#0ea5e9');
  });

  // ==========================================================================
  // 3. IMPORTADOR DE ASSETS PNG (ETAPA 24.6): transparência, dimensões, duplicados, segurança
  // ==========================================================================
  it('3. Importador de assets: valida PNG binário real, margens, transparência, dimensões, duplicados e protege o manifesto contra atualização indevida', async () => {
    const importer = new ModularCharacterAssetImporter({
      inflateFn: (buf) => inflateSync(buf)
    });

    // 3a. PNG RGBA 64x64 válido com transparência real e margens [16..47, 12..55]
    const pngValido = criarPngBinarioTeste(64, 64, {
      colorType: 6,
      desenharRetangulo: { x: 16, y: 12, w: 32, h: 44 }
    });
    const insp = inspecionarBufferPNG(pngValido, { inflateFn: (b) => inflateSync(b) });
    expect(insp.valido).toBe(true);
    expect(insp.possuiCanalAlfa).toBe(true);
    expect(insp.analisePixels.possuiTransparenciaReal).toBe(true);
    expect(insp.analisePixels.margens).toEqual({ esquerda: 16, direita: 16, superior: 12, inferior: 8 });
    expect(insp.analisePixels.areaUtil).toEqual({ x: 16, y: 12, largura: 32, altura: 44 });

    // 3b. PNG sem canal alfa (colorType 2 RGB) deve ser rejeitado!
    const pngSemAlfa = criarPngBinarioTeste(64, 64, {
      colorType: 2,
      desenharRetangulo: { x: 10, y: 10, w: 20, h: 20 }
    });

    // 3c. Lote misto testando todos os casos de erro e sucesso
    const relatorio = await importer.validarLote([
      {
        caminho: 'assets/sprites/characters/clothing/tops/top_novo_corsario_move.png',
        buffer: pngValido,
        metadados: {
          id: 'top_novo_corsario',
          nome: 'Camisa Nova de Corsário',
          categoria: 'top',
          camada: 'top',
          rigId: 'humanoide_padrao',
          frameWidth: 64,
          frameHeight: 64,
          ancoras: { origemX: 0.5, origemY: 0.875, pontoAncora: 'pes' }
        }
      },
      // Arquivo corrompido / assinatura inválida
      {
        caminho: 'assets/sprites/characters/hair/corrompido.png',
        buffer: Buffer.from('nao_e_um_png_valido'),
        metadados: { id: 'hair_corrompido', nome: 'Corrompido', categoria: 'hair', camada: 'hair', rigId: 'humanoide_padrao', frameWidth: 64, frameHeight: 64 }
      },
      // Sem transparência alfa
      {
        caminho: 'assets/sprites/characters/hair/sem_alfa.png',
        buffer: pngSemAlfa,
        metadados: { id: 'hair_sem_alfa', nome: 'Sem Alfa', categoria: 'hair', camada: 'hair', rigId: 'humanoide_padrao', frameWidth: 64, frameHeight: 64 }
      },
      // Dimensões incompatíveis (64x64 não é múltiplo de 48x48)
      {
        caminho: 'assets/sprites/characters/hair/dim_errada.png',
        buffer: pngValido,
        metadados: { id: 'hair_dim_errada', nome: 'Dim Errada', categoria: 'hair', camada: 'hair', rigId: 'humanoide_padrao', frameWidth: 48, frameHeight: 48 }
      },
      // ID duplicado no lote + metadados incompletos + rig inexistente
      {
        caminho: 'assets/sprites/characters/clothing/tops/top_duplicado.png',
        buffer: pngValido,
        metadados: { id: 'top_novo_corsario', nome: '', categoria: 'top', camada: 'camada_falsa', rigId: 'rig_falso', frameWidth: 64, frameHeight: 64 }
      },
      // Caminho inexistente no disco
      {
        caminho: 'public/assets/sprites/characters/nao_existe_em_lugar_nenhum.png',
        metadados: { id: 'peca_ausente', nome: 'Ausente', categoria: 'top', camada: 'top', rigId: 'humanoide_padrao', frameWidth: 64, frameHeight: 64 }
      }
    ]);

    expect(relatorio.ok).toBe(false);
    expect(relatorio.totalAnalisados).toBe(6);
    expect(relatorio.totalValidos).toBe(1);
    expect(relatorio.totalInvalidos).toBe(5);

    // Sugestão NUNCA aprova automaticamente nem promove `planejado` para `disponivel`!
    const sug = relatorio.sugestoesNaoAprovadas[0];
    expect(sug.aprovadoAutomaticamente).toBe(false);
    expect(sug.entradaSugerida.statusDisponibilidade).toBe(STATUS_DISPONIBILIDADE_ASSET.PLANEJADO);
    expect(sug.entradaSugerida.caminho).toBeNull();

    // Segurança do manifesto: bloqueia se houver inválidos ou se faltar aprovacaoExplicita
    expect(importer.aplicarSugestoesNoManifesto(relatorio, realPartsManifest, { aprovacaoExplicita: true }).ok).toBe(false);

    const loteValido = await importer.validarLote([
      {
        caminho: 'assets/sprites/characters/clothing/tops/top_novo_corsario_move.png',
        buffer: pngValido,
        metadados: {
          id: 'top_novo_corsario',
          nome: 'Camisa Nova de Corsário',
          categoria: 'top',
          camada: 'top',
          rigId: 'humanoide_padrao',
          frameWidth: 64,
          frameHeight: 64,
          ancoras: { origemX: 0.5, origemY: 0.875, pontoAncora: 'pes' }
        }
      }
    ]);
    expect(loteValido.ok).toBe(true);
    // Sem aprovação explícita -> bloqueado
    expect(importer.aplicarSugestoesNoManifesto(loteValido, realPartsManifest, {}).ok).toBe(false);
    // Com aprovação explícita -> gera cópia válida mantendo status 'planejado' até promoção física
    const resAplic = importer.aplicarSugestoesNoManifesto(loteValido, realPartsManifest, {
      aprovacaoExplicita: true
    });
    expect(resAplic.ok).toBe(true);
    expect(resAplic.manifesto.pecas.find((p) => p.id === 'top_novo_corsario').statusDisponibilidade).toBe('planejado');
    // Manifesto real no disco continua intocado (60 peças planejadas, caminho: null)
    expect(realPartsManifest.pecas).toHaveLength(60);
    expect(realPartsManifest.pecas.every((p) => p.statusDisponibilidade === 'planejado' && p.caminho === null)).toBe(true);
  });

  // ==========================================================================
  // 4. ANIMAÇÕES: direções, frames disponíveis, incompletas, fallback, rigs
  // ==========================================================================
  it('4. Animações em presets: identifica direções, frames reais, animações incompletas, fallbacks e compatibilidade com rigs', () => {
    const relAnims = devTool.verificarAnimacoesDisponiveis();
    expect(relAnims).toHaveLength(28);
    for (const item of relAnims) {
      expect(item.direcoesSuportadas).toEqual(['baixo', 'cima', 'esquerda', 'direita']);
      expect(item.disponiveis).toEqual(expect.arrayContaining(['parado', 'caminhada']));
      expect(item.incompletas).toEqual(expect.arrayContaining(['corrida', 'ataque', 'dano', 'morte']));
      expect(item.fallbacks.ataque).toBeTruthy();
      expect(item.fallbacks.morte).toBeTruthy();
    }

    // Não fabrica frames: se `ataque` declarar disponivel=true mas frames=0, continua marcado incompleto!
    const av = avaliarAnimacoesPreset({
      direcoesSuportadas: ['baixo', 'cima'],
      estados: {
        parado: { disponivel: true, direcoes: ['baixo', 'cima'], frames: 1 },
        ataque: { disponivel: true, direcoes: ['baixo', 'cima', 'esquerda', 'direita'], frames: 0 }
      }
    });
    expect(av.estados.ataque.disponivel).toBe(false);
    expect(av.animacoesIncompletas).toContain('ataque');
    expect(av.estados.parado.completa).toBe(false); // só 2 de 4 direções -> incompleta com fallback
    expect(ESTADOS_ANIMACAO_PRESET).toHaveLength(6);
  });

  // ==========================================================================
  // 5. INTEGRAÇÃO COMPLETA (Editor + Isolamento NPC + Baker/LRU + NPCManager + DevTool)
  // ==========================================================================
  it('5. Integração: editor usa presets sem alterar protagonista ao editar NPC, NPCManager associa registro e DevTool gera relatório 24.6', async () => {
    carregarDomIndex();
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapaStorage = new Map();
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    });

    const app = { bus, playerService, storage, characterPresetService: presetService, characterRegistryService: characterRegistry };
    const editor = new AppearanceEditorModalController(app, bus, {
      presetService,
      characterRegistryService: characterRegistry
    });

    const corProtagonistaAntes = playerService.obterEstado().aparencia.corPeleId;
    const cabeloProtagonistaAntes = playerService.obterEstado().aparencia.corCabelo;

    // 5a. Editar NPC Makino a partir do registro/preset e confirmar NUNCA modifica o protagonista!
    let npcRecebido = null;
    const openNpc = editor.abrirParaPersonagemRegistrado('npc_makino', {
      onConfirmarEntidade: (ent, ap) => { npcRecebido = { ent, ap }; }
    });
    expect(openNpc.ok).toBe(true);
    expect(openNpc.entidadeAlvo).toEqual({ tipo: 'npc', id: 'npc_makino' });
    expect(openNpc.disponibilidadeAssets.planejadas.length).toBeGreaterThan(0);

    editor.selecionarOpcao('corPeleId', 'pele_oliva');
    editor.selecionarOpcao('corCabelo', '#ec4899');
    const confNpc = await editor.confirmar();
    expect(confNpc.ok).toBe(true);
    expect(npcRecebido.ent.id).toBe('npc_makino');
    expect(npcRecebido.ap.corPeleId).toBe('pele_oliva');

    // Protagonista permanece 100% intocado!
    expect(playerService.obterEstado().aparencia.corPeleId).toBe(corProtagonistaAntes);
    expect(playerService.obterEstado().aparencia.corCabelo).toBe(cabeloProtagonistaAntes);

    // 5b. Protagonista pode aplicar preset compatível no rascunho, confirmar e persistir no save
    editor.abrir();
    const aplProt = editor.aplicarPresetNoRascunho('preset_npc_exploradora_lina');
    expect(aplProt.ok).toBe(true);
    const confProt = await editor.confirmar();
    expect(confProt.ok).toBe(true);
    expect(confProt.salvo).toBe(true);
    expect(storage.carregar().jogador.aparencia.corCabelo).toBe('#d97706');

    // 5c. Baker + Cache LRU + NPCManager + DataLoaderService integrados
    const dataLoader = new DataLoaderService(bus);
    const catalogos = await dataLoader.carregarTodos();
    expect(catalogos.characterPresets.presets).toHaveLength(28);
    expect(catalogos.characterRegistry.personagens).toHaveLength(37);

    const baker = new ModularCharacterSheetBaker({
      appearanceManager: presetService.appearanceManager,
      proceduralFactory: { gerarSpritesheetPersonagem: vi.fn((k) => k) }
    });
    const resBake = await baker.comporSpritesheet(presetService.aplicarPreset('preset_npc_makino').aparencia);
    expect(resBake.ok).toBe(true);
    expect(resBake.usouFallbackProcedural).toBe(true); // peças planejadas -> fallback procedural seguro!

    // Relatório de prontidão da ferramenta dev para a Etapa 24.6
    const relatorio246 = devTool.gerarRelatorioPreparacaoEtapa24_6();
    expect(relatorio246.prontoParaImportacaoAssets).toBe(true);
    expect(relatorio246.resumoPersonagens.totalRegistrados).toBe(37);
    expect(relatorio246.resumoPersonagens.porEstadoConversao.preparado).toBe(35);
    expect(relatorio246.resumoPersonagens.porEstadoConversao.legado).toBe(2);
    expect(relatorio246.resumoPersonagens.porEstadoConversao.modular).toBe(0);
    expect(relatorio246.resumoManifesto.planejadas).toBe(60);
    expect(relatorio246.resumoManifesto.disponiveis).toBe(0);
    expect(relatorio246.integridadeReferencias.limpo).toBe(true);
  });

  // ==========================================================================
  // 6. REGRESSÃO: movimentação, colisões, NPCManager, equipamentos e saves
  // ==========================================================================
  it('6. Regressão: PlayerController, NPCManager com registro, colisões, equipamentos e renderização procedural continuam intactos', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const inv = new InventorySystem(itemsCatalog.itens, bus);
    const eqSys = new EquipmentSystem(inv, bus);
    const jogador = playerService.obterEstado();
    inv.adicionarItem(jogador, itemsCatalog.itens.find((i) => i.id === 'espada_cutelo'), 1);
    expect(eqSys.equipar(jogador, 'espada_cutelo').ok).toBe(true);

    const mapa = {
      id: 'foosha_reg_24_5',
      nome: 'Foosha Regressão',
      largura: 10,
      altura: 10,
      tamanhoTile: 32,
      ehInterior: false,
      pontosEntrada: { padrao: { x: 4, y: 4 } },
      camadas: {
        terreno: Array.from({ length: 10 }, () => Array(10).fill(2)),
        colisao: Array.from({ length: 10 }, () => Array(10).fill(0)),
        decoracao: []
      },
      entradas: [],
      npcs: [],
      pontosInteresse: [],
      decoracoes: []
    };

    const sceneMock = {
      registry: { get: vi.fn() },
      textures: { exists: () => true, get: () => null },
      anims: { exists: () => false, create: vi.fn() },
      add: {
        sprite: (x, y, key) => ({
          x, y, key, originX: 0.5, originY: 0.5,
          setOrigin(ox, oy = ox) { this.originX = ox; this.originY = oy; return this; },
          setScale() { return this; },
          setPosition(nx, ny) { this.x = nx; this.y = ny; return this; },
          setDepth() { return this; },
          setFrame() { return this; },
          setFlipX() { return this; },
          setData() { return this; },
          play() { return this; },
          destroy: vi.fn()
        }),
        text: (x, y) => ({
          x, y, setOrigin() { return this; }, setDepth() { return this; }, setPosition() { return this; }, destroy: vi.fn()
        })
      },
      tweens: {
        add: (cfg) => {
          if (cfg.targets && typeof cfg.x === 'number') { cfg.targets.x = cfg.x; cfg.targets.y = cfg.y; }
          cfg.onComplete?.();
        }
      }
    };

    const colisao = new CollisionManager(mapa);
    const anchorService = new CharacterPhysicalAnchorService({ tamanhoTile: 32 });
    const textureFactory = { gerarSpritesheetPersonagem: vi.fn((k) => k) };
    const npcMgr = new NPCManager(sceneMock, textureFactory, colisao, {
      anchorService,
      characterRegistryService: characterRegistry
    });

    npcMgr.criarNpcsDoMapa(
      [{ id: 'npc_makino', nome: 'Makino', x: 4, y: 5, direcao: 'cima', aparencia: { corPele: '#f1c27d', corRoupa: '#f59e0b' } }],
      32
    );
    const makino = npcMgr.obterNpcEm(4, 5);
    expect(makino.presetId).toBe('preset_npc_makino');
    expect(makino.estadoConversao).toBe(ESTADOS_CONVERSAO_PERSONAGEM.PREPARADO);
    // Continua usando renderização procedural (modoVisual === 'procedural') até PNGs existirem
    expect(makino.perfilFisico.modoVisual).toBe('procedural');
    expect(colisao.podeMoverPara(4, 5, 'jogador')).toBe(false);

    const interactionMgr = new InteractionManager(mapa, npcMgr, playerService, bus);
    const player = new PlayerController(sceneMock, {
      mapa,
      posicaoInicial: { x: 4, y: 4 },
      textureFactory,
      collisionManager: colisao,
      interactionManager: interactionMgr,
      anchorService,
      playerService,
      bus
    });

    // Movimento livre para a direita e colisão com NPC Makino preservados
    player.tentarMover('baixo'); // bloqueado por Makino em (4,5)
    expect(player.tileY).toBe(4);
    player.tentarMover('direita'); // livre -> (5,4)
    expect(player.tileX).toBe(5);
  });
});
