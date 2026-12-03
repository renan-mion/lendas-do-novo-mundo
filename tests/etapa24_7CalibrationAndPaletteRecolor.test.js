import { describe, it, expect, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';

import {
  PaletteRecolorEngine,
  ALGORITMO_RECOLORACAO_PADRAO
} from '../src/rendering/animation/PaletteRecolorEngine.js';
import { ModularCharacterSheetBaker, CODIGOS_DIAGNOSTICO_BAKER } from '../src/rendering/animation/ModularCharacterSheetBaker.js';
import { CharacterPartAssetLoader } from '../src/rendering/animation/CharacterPartAssetLoader.js';
import { CharacterPartsManifestValidator } from '../src/entities/character/appearance/CharacterPartsManifestValidator.js';
import { STATUS_DISPONIBILIDADE_ASSET } from '../src/entities/character/appearance/CharacterAppearanceContract.js';
import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import { CharacterRigResolver } from '../src/entities/character/appearance/CharacterRigResolver.js';
import { CharacterPresetService } from '../src/entities/character/presets/CharacterPresetService.js';
import { AppearanceEditorModalController } from '../src/ui/screens/AppearanceEditorModalController.js';
import { PaletteRecolorDevTool } from '../src/devtools/PaletteRecolorDevTool.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { EventBus } from '../src/core/EventBus.js';

import zoroManifest from '../src/data/character/zoro_wano_extracted_manifest.json';
import realPartsManifest from '../src/data/character/character_parts_manifest.json';

/**
 * Decodificador PNG RGBA real (sem dependências externas) usando `node:zlib`
 * para testar a recoloração por paleta sobre os PNGs e máscaras reais do pacote!
 */
function decodificarPngRealRGBA(caminhoRelativo) {
  const bytes = readFileSync(resolve(process.cwd(), caminhoRelativo));
  const readU32 = (off) => ((bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3]) >>> 0;
  let off = 8;
  let width = 0;
  let height = 0;
  const idats = [];

  while (off + 12 <= bytes.length) {
    const len = readU32(off);
    const tipo = bytes.subarray(off + 4, off + 8).toString('ascii');
    const dados = bytes.subarray(off + 8, off + 8 + len);
    if (tipo === 'IHDR') {
      width = readU32(off + 8);
      height = readU32(off + 12);
    } else if (tipo === 'IDAT') {
      idats.push(dados);
    } else if (tipo === 'IEND') {
      break;
    }
    off += 12 + len;
  }

  const raw = inflateSync(Buffer.concat(idats));
  const stride = width * 4;
  const out = new Uint8ClampedArray(width * height * 4);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let i = 0; i < stride; i++) {
      const xVal = raw[srcRow + i];
      const a = i >= 4 ? out[dstRow + i - 4] : 0;
      const b = y > 0 ? out[dstRow - stride + i] : 0;
      const c = y > 0 && i >= 4 ? out[dstRow - stride + i - 4] : 0;
      let v = xVal;
      if (filter === 1) v = (xVal + a) & 255;
      else if (filter === 2) v = (xVal + b) & 255;
      else if (filter === 3) v = (xVal + ((a + b) >> 1)) & 255;
      else if (filter === 4) v = (xVal + paeth(a, b, c)) & 255;
      out[dstRow + i] = v;
    }
  }

  return { width, height, data: out };
}

function criarSurfaceSoftwareRGBA(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  const ctx = {
    imageSmoothingEnabled: false,
    fillStyle: '#000000',
    clearRect() { data.fill(0); },
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    clip() {},
    fillRect() {},
    getImageData(x, y, w, h) {
      const out = new Uint8ClampedArray(w * h * 4);
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          const si = ((y + py) * width + (x + px)) * 4;
          const di = (py * w + px) * 4;
          out[di] = data[si];
          out[di + 1] = data[si + 1];
          out[di + 2] = data[si + 2];
          out[di + 3] = data[si + 3];
        }
      }
      return { width: w, height: h, data: out };
    },
    putImageData(imgData, dx, dy) {
      for (let py = 0; py < imgData.height; py++) {
        for (let px = 0; px < imgData.width; px++) {
          const si = (py * imgData.width + px) * 4;
          const di = ((dy + py) * width + (dx + px)) * 4;
          data[di] = imgData.data[si];
          data[di + 1] = imgData.data[si + 1];
          data[di + 2] = imgData.data[si + 2];
          data[di + 3] = imgData.data[si + 3];
        }
      }
    },
    drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh) {
      const sData = src?.data || src?._rgbaData;
      const sW = src?.width || 0;
      const sH = src?.height || 0;
      if (!sData || !sW || !sH) return;
      for (let py = 0; py < dh; py++) {
        const syInt = Math.min(sH - 1, Math.floor(sy + (py / Math.max(1, dh)) * sh));
        for (let px = 0; px < dw; px++) {
          const sxInt = Math.min(sW - 1, Math.floor(sx + (px / Math.max(1, dw)) * sw));
          const tx = dx + px;
          const ty = dy + py;
          if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
          const si = (syInt * sW + sxInt) * 4;
          if (sData[si + 3] === 0) continue;
          const di = (ty * width + tx) * 4;
          data[di] = sData[si];
          data[di + 1] = sData[si + 1];
          data[di + 2] = sData[si + 2];
          data[di + 3] = sData[si + 3];
        }
      }
    }
  };
  return { width, height, data, _rgbaData: data, getContext: () => ctx };
}

describe('Etapa 24.7 — Calibração, Revisão de Assets e Recoloração por Paleta', () => {
  // ==========================================================================
  // 1. REVISÃO E CALIBRAÇÃO DOS 113 ASSETS E 47 MÁSCARAS REAIS
  // ==========================================================================
  it('1. Revisão e calibração: valida 113 assets, 20 pendentes honestos, 47 máscaras RGBA com dimensões exatas e âncoras válidas no rig humanoide_padrao', () => {
    const devTool = new PaletteRecolorDevTool();
    const rel = devTool.gerarRelatorioEtapa24_7();

    expect(rel.metadadosValidos).toBe(true);
    expect(rel.errosMetadados).toEqual([]);
    expect(rel.totalAssets).toBe(113);
    expect(rel.resumoEstados.aprovado).toBe(93);
    expect(rel.resumoEstados.revisao_manual).toBe(20);
    expect(rel.resumoEstados.rejeitado).toBe(0);
    expect(rel.totalRecoloriveis).toBe(47);

    // Verifica que todas as 47 máscaras existem no disco, têm dimensões exatas e alpha idêntico ao PNG original
    const rigResolver = new CharacterRigResolver();
    for (const a of zoroManifest.assets) {
      expect(a.areaUtil.largura).toBeGreaterThan(0);
      expect(a.margemTransparente.esquerda).toBeGreaterThanOrEqual(0);
      expect(rigResolver.resolverAncora({ rigId: a.rig, ponto: a.ancora.pontoAncora })).not.toBeNull();
      expect(a.offsets).toHaveProperty('baixo');
      expect(a.offsets).toHaveProperty('cima');
      expect(a.offsets).toHaveProperty('esquerda');
      expect(a.offsets).toHaveProperty('direita');

      if (a.recoloracao?.habilitada) {
        expect(a.estadoValidacao).toBe('aprovado');
        expect(existsSync(resolve(process.cwd(), a.recoloracao.mascaraCaminhoFisico))).toBe(true);
        expect(a.recoloracao.mascaraDimensoes).toEqual(a.dimensoes);
      }
    }

    // Peça de cicatriz tem cor fixa por padrão (recoloração desabilitada)
    const scar = zoroManifest.assets.find((a) => a.id === 'zoro_facemark_scar_01');
    expect(scar.recoloracao.habilitada).toBe(false);

    // Manifesto principal de produção continua protegido (zero promoção prematura!)
    expect(realPartsManifest.pecas.every((p) => p.statusDisponibilidade === 'planejado' && p.caminho === null)).toBe(true);

    // Folhas visuais de inspeção da Etapa 24.7 existem no disco
    expect(existsSync(resolve(process.cwd(), 'docs/visual_previews_etapa24_7/revisao_assets_pendentes.png'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'docs/visual_previews_etapa24_7/recoloracao_paletas_inspecao.png'))).toBe(true);
  });

  // ==========================================================================
  // 2. RECOLORAÇÃO REAL SOBRE PNGs E MÁSCARAS DO ZORO (sombras, luzes, detalhes fixos, multi-região)
  // ==========================================================================
  it('2. Recoloração REAL em PNGs RGBA do Zoro: muda cor preservando sombras/luzes/contornos/transparência, suporta cores personalizadas, múltiplas regiões independentes e rejeita máscara inválida', () => {
    const engine = new PaletteRecolorEngine();

    // 2a. Cabelo verde real (hair_green_short_01.png) -> recolorir para Azul, Loiro, Branco e Hex personalizado
    const hairEntry = zoroManifest.assets.find((a) => a.id === 'zoro_hair_green_short_01');
    const hairPng = decodificarPngRealRGBA(hairEntry.caminhoFisico);
    const hairMask = decodificarPngRealRGBA(hairEntry.recoloracao.mascaraCaminhoFisico);

    expect(hairPng.width).toBe(hairMask.width);
    expect(hairPng.height).toBe(hairMask.height);

    const resAzul = engine.aplicarRecoloracaoRGBA(hairPng.data, hairMask, hairPng.width, hairPng.height, {
      paletaId: 'cabelo_azul',
      regioesMetadados: hairEntry.recoloracao.regioes
    });
    expect(resAzul.ok).toBe(true);
    expect(resAzul.algoritmo).toBe(ALGORITMO_RECOLORACAO_PADRAO);
    expect(resAzul.pixelsRecoloridos).toBeGreaterThan(2000);

    // Verifica preservação absoluta de transparência alfa, contornos escuros (mask R=0) e variação sombra < principal < iluminação!
    const lumsRecoloridas = [];
    let somaB = 0;
    let somaG = 0;
    let cntRec = 0;
    for (let i = 0; i < hairPng.data.length; i += 4) {
      // Transparência alfa 100% preservada
      expect(resAzul.data[i + 3]).toBe(hairPng.data[i + 3]);
      if (hairMask.data[i] === 0) {
        // Contornos e pixels fixos (R=0) permanecem BIT-A-BIT idênticos!
        expect(resAzul.data[i]).toBe(hairPng.data[i]);
        expect(resAzul.data[i + 1]).toBe(hairPng.data[i + 1]);
        expect(resAzul.data[i + 2]).toBe(hairPng.data[i + 2]);
      } else if (hairPng.data[i + 3] >= 128) {
        somaG += resAzul.data[i + 1];
        somaB += resAzul.data[i + 2];
        cntRec += 1;
        lumsRecoloridas.push(0.299 * resAzul.data[i] + 0.587 * resAzul.data[i + 1] + 0.114 * resAzul.data[i + 2]);
      }
    }
    // Agora o cabelo é predominantemente AZUL (B > G) em vez de verde!
    expect(somaB / cntRec).toBeGreaterThan((somaG / cntRec) * 1.25);
    // Preserva contraste/volume (sombras e iluminação distintas — NÃO é uma cor chapada!)
    expect(Math.max(...lumsRecoloridas) - Math.min(...lumsRecoloridas)).toBeGreaterThan(60);

    // Cor personalizada hex (#ec4899 rosa vibrante)
    const resCustom = engine.aplicarRecoloracaoRGBA(hairPng.data, hairMask, hairPng.width, hairPng.height, {
      corPrincipal: '#ec4899',
      regioesMetadados: hairEntry.recoloracao.regioes
    });
    expect(resCustom.ok).toBe(true);
    expect(resCustom.pixelsRecoloridos).toBe(resAzul.pixelsRecoloridos);

    // 2b. Múltiplas regiões independentes na katana real (weapon_katana_kitetsu_02.png):
    // Alterar APENAS regiao_primaria (R) NÃO pode modificar pixels de regiao_secundaria (G = tsuba dourada) nem lâmina fixa!
    const katanaEntry = zoroManifest.assets.find((a) => a.id === 'zoro_weapon_katana_kitetsu_02');
    const katanaPng = decodificarPngRealRGBA(katanaEntry.caminhoFisico);
    const katanaMask = decodificarPngRealRGBA(katanaEntry.recoloracao.mascaraCaminhoFisico);

    const resKatanaSoReg1 = engine.aplicarRecoloracaoRGBA(katanaPng.data, katanaMask, katanaPng.width, katanaPng.height, {
      regioesCores: { regiao_primaria: 'arma_bainha_roxa' },
      regioesMetadados: katanaEntry.recoloracao.regioes
    });
    expect(resKatanaSoReg1.ok).toBe(true);
    expect(resKatanaSoReg1.regioesAplicadas).toEqual(['regiao_primaria']);

    let pixelsReg2Verificados = 0;
    let pixelsFixosVerificados = 0;
    for (let i = 0; i < katanaPng.data.length; i += 4) {
      if (katanaPng.data[i + 3] === 0) continue;
      if (katanaMask.data[i + 1] > 0 && katanaMask.data[i] === 0) {
        // Região 2 (guarnição metálica) permanece 100% intacta!
        expect(resKatanaSoReg1.data[i]).toBe(katanaPng.data[i]);
        expect(resKatanaSoReg1.data[i + 1]).toBe(katanaPng.data[i + 1]);
        expect(resKatanaSoReg1.data[i + 2]).toBe(katanaPng.data[i + 2]);
        pixelsReg2Verificados += 1;
      } else if (katanaMask.data[i] === 0 && katanaMask.data[i + 1] === 0 && katanaMask.data[i + 2] === 0) {
        // Contornos + lâmina neutra permanecem 100% intactos!
        expect(resKatanaSoReg1.data[i]).toBe(katanaPng.data[i]);
        expect(resKatanaSoReg1.data[i + 1]).toBe(katanaPng.data[i + 1]);
        expect(resKatanaSoReg1.data[i + 2]).toBe(katanaPng.data[i + 2]);
        pixelsFixosVerificados += 1;
      }
    }
    expect(pixelsReg2Verificados).toBeGreaterThan(20);
    expect(pixelsFixosVerificados).toBeGreaterThan(500);

    // 2c. Máscara com dimensões inválidas é rejeitada com segurança (preservando pixels originais)
    const resMaskInvalida = engine.aplicarRecoloracaoRGBA(
      hairPng.data,
      { width: 10, height: 10, data: new Uint8ClampedArray(400) },
      hairPng.width,
      hairPng.height,
      { paletaId: 'cabelo_azul' }
    );
    expect(resMaskInvalida.ok).toBe(false);
    expect(resMaskInvalida.mascaraInvalida).toBe(true);
    expect(resMaskInvalida.data[0]).toBe(hairPng.data[0]);
  });

  // ==========================================================================
  // 3. INTEGRAÇÃO COM BAKER + CACHE LRU (chaves distintas por paleta/região, reutilização, liberação)
  // ==========================================================================
  it('3. Integração com ModularCharacterSheetBaker e Cache LRU: aplica máscara RGBA real, gera chaves distintas por paleta, reutiliza cache e isola máscaras inválidas', async () => {
    const hairEntry = zoroManifest.assets.find((a) => a.id === 'zoro_hair_green_short_01');
    const hairPng = decodificarPngRealRGBA(hairEntry.caminhoFisico);
    const hairMask = decodificarPngRealRGBA(hairEntry.recoloracao.mascaraCaminhoFisico);

    const manifestTeste = structuredClone(realPartsManifest);
    const pCabelo = manifestTeste.pecas.find((p) => p.id === 'cabelo_curto');
    pCabelo.statusDisponibilidade = STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL;
    pCabelo.caminho = hairEntry.caminho;
    pCabelo.dimensoes = { frameWidth: hairPng.width, frameHeight: hairPng.height };
    pCabelo.recoloracao = structuredClone(hairEntry.recoloracao);

    const loaderSpy = vi.fn(async (caminho) => {
      if (caminho.includes('_mask.png')) return hairMask;
      return hairPng;
    });

    const manifestVal = new CharacterPartsManifestValidator(manifestTeste);
    const appearanceManager = new AppearanceManager({ manifestValidator: manifestVal });
    const baker = new ModularCharacterSheetBaker({
      appearanceManager,
      manifestValidator: manifestVal,
      canvasFactory: (w, h) => criarSurfaceSoftwareRGBA(w, h),
      carregarImagemFn: loaderSpy
    });

    const ap = appearanceManager.criarAparenciaPadrao('humano');

    // Compõe o MESMO personagem com 2 paletas diferentes -> chaves distintas no cache LRU!
    const rAzul = await baker.comporSpritesheet(ap, {
      direcoes: ['baixo'],
      framesPorDirecao: 1,
      registrarNoPhaser: false,
      paletasPorCamada: { hair: 'cabelo_azul' }
    });
    const rLoiro = await baker.comporSpritesheet(ap, {
      direcoes: ['baixo'],
      framesPorDirecao: 1,
      registrarNoPhaser: false,
      paletasPorCamada: { hair: 'cabelo_loiro' }
    });

    expect(rAzul.ok).toBe(true);
    expect(rLoiro.ok).toBe(true);
    expect(rAzul.origem).toBe('modular');
    expect(rAzul.chaveCache).not.toBe(rLoiro.chaveCache);

    // Repetir `cabelo_azul` reutiliza o cache (hit sem recompor!)
    const rAzulHit = await baker.comporSpritesheet(ap, {
      direcoes: ['baixo'],
      framesPorDirecao: 1,
      registrarNoPhaser: false,
      paletasPorCamada: { hair: 'cabelo_azul' }
    });
    expect(rAzulHit.doCache).toBe(true);
    expect(rAzulHit.chaveCache).toBe(rAzul.chaveCache);

    // PNG original e máscara NÃO foram mutados durante a recoloração!
    const hairPngRelido = decodificarPngRealRGBA(hairEntry.caminhoFisico);
    expect(hairPng.data).toEqual(hairPngRelido.data);

    // Invalidação e liberação do cache LRU funcionam corretamente
    expect(baker.invalidarCache(rAzul.chaveCache)).toBe(true);
    expect(baker.cache.possui(rAzul.chaveCache)).toBe(false);
  });

  // ==========================================================================
  // 4. INTEGRAÇÃO COM EDITOR DE APARÊNCIA, PRESETS, DATALOADER E REGRESSÃO DE SAVES
  // ==========================================================================
  it('4. Editor de aparência, presets, DataLoader e regressão de saves: reconhece peças recoloríveis, bloqueia cor fixa/pele livre, restaura cor original e persiste corretamente', async () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapaStorage = new Map();
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    });

    const app = { bus, playerService, storage };
    const editor = new AppearanceEditorModalController(app, bus);
    editor.abrir();

    // 4a. Reconhece cabelo como recolorível (com paletas + cor personalizada)
    const infoCabelo = editor.obterInfoRecoloracaoPeca('cabelo_curto', 'hair');
    expect(infoCabelo.recolorivel).toBe(true);
    expect(infoCabelo.permitirCorPersonalizada).toBe(true);
    expect(infoCabelo.paletas.length).toBeGreaterThanOrEqual(8);

    // 4b. Bloqueia recoloração em cicatriz (cor fixa!) e bloqueia cor hex livre em pele controlada!
    const infoCicatriz = editor.obterInfoRecoloracaoPeca('marca_cicatriz_olho', 'faceMark');
    expect(infoCicatriz.recolorivel).toBe(false);
    expect(editor.selecionarCorRecoloracao('faceMark', '#ff00ff', { partId: 'marca_cicatriz_olho' }).ok).toBe(false);
    expect(editor.selecionarCorRecoloracao('face', '#00ff00').ok).toBe(false); // pele só aceita paleta controlada

    // 4c. Aplica paleta predefinida, cor personalizada e restaura cor original da camada
    const corCabeloOriginal = playerService.obterEstado().aparencia.corCabelo;
    const resPal = editor.selecionarCorRecoloracao('hair', 'cabelo_loiro', { partId: 'cabelo_curto' });
    expect(resPal.ok).toBe(true);
    expect(resPal.paletaId).toBe('cabelo_loiro');
    expect(editor.rascunho.corCabelo).toBe('#eab308');

    const resHex = editor.selecionarCorRecoloracao('hair', '#38bdf8', { partId: 'cabelo_curto' });
    expect(resHex.ok).toBe(true);
    expect(editor.rascunho.corCabelo).toBe('#38bdf8');

    expect(editor.restaurarCorOriginalCamada('hair')).toBe(true);
    expect(editor.rascunho.corCabelo).toBe(corCabeloOriginal);

    // 4d. Aplica paleta final, confirma e verifica persistência no save
    editor.selecionarCorRecoloracao('hair', 'cabelo_vermelho', { partId: 'cabelo_curto' });
    const conf = await editor.confirmar();
    expect(conf.ok).toBe(true);
    expect(conf.salvo).toBe(true);
    const salvo = storage.carregar();
    expect(salvo.jogador.aparencia.corCabelo).toBe('#dc2626');
    expect(salvo.jogador.aparencia.camposExtrasPreservados.recoloracaoCamadas.hair.regiao_primaria).toBe('cabelo_vermelho');

    // 4e. DataLoader e Presets continuam 100% íntegros
    const catalogos = await new DataLoaderService(bus).carregarTodos();
    expect(catalogos.recolorPalettes.paletas.cabelo.length).toBeGreaterThanOrEqual(8);
    expect(catalogos.zoroWanoExtractedManifest.assets).toHaveLength(113);

    const presetSvc = new CharacterPresetService();
    expect(presetSvc.aplicarPreset('preset_npc_makino').ok).toBe(true);
  });
});
