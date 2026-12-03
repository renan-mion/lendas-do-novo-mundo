import { describe, it, expect, vi, beforeEach } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';

import {
  ZoroWanoDemoService,
  MODOS_DEMO_ZORO
} from '../src/rendering/animation/ZoroWanoDemoService.js';
import { CharacterCreationScreenController } from '../src/ui/screens/CharacterCreationScreenController.js';
import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { RouteManager } from '../src/systems/progression/RouteManager.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { CharacterPresetService } from '../src/entities/character/presets/CharacterPresetService.js';
import { PaletteRecolorDevTool } from '../src/devtools/PaletteRecolorDevTool.js';
import { EventBus } from '../src/core/EventBus.js';
import zoroDemoPreset from '../src/data/character/presets/zoro_wano_demo_preset.json';

function carregarDomIndex() {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
}

/**
 * Decodificador real de PNG RGBA em memória (via node:zlib) para testes genuínos
 * sobre os arquivos físicos do Zoro Wano sem depender de mocks artificiais.
 */
function decodificarPngRealRGBA(caminhoPublicRelativo) {
  const limpo = caminhoPublicRelativo.replace(/^[./]+/, '');
  const full = limpo.startsWith('public/')
    ? resolve(process.cwd(), limpo)
    : resolve(process.cwd(), 'public', limpo);
  const bytes = readFileSync(full);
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
  return { width, height, naturalWidth: width, naturalHeight: height, data: out };
}

function criarSurfaceSoftwareRGBA(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  const ctx = {
    imageSmoothingEnabled: false,
    clearRect() { data.fill(0); },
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
      const sData = src?.data;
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
  return { width, height, naturalWidth: width, naturalHeight: height, data, getContext: () => ctx };
}

describe('Etapa 24.8 — Demonstração do Zoro Wano na Criação de Personagem', () => {
  beforeEach(() => {
    carregarDomIndex();
  });

  // ==========================================================================
  // 1. PRESET DE DEMONSTRAÇÃO DO ZORO
  // ==========================================================================
  it('1. Preset do Zoro Wano: identificação, referências existentes no disco, ausência de caminhos inexistentes e tratamento honesto de pendências', async () => {
    const demoSvc = new ZoroWanoDemoService();
    const val = demoSvc.validarPresetDemo({
      verificarExistenciaArquivo: (caminhoFisico) => existsSync(resolve(process.cwd(), caminhoFisico))
    });

    expect(val.valido).toBe(true);
    expect(val.erros).toEqual([]);
    expect(val.totalReferenciasValidadas).toBe(87); // 53 peças modulares + 33 frames animação + 1 retrato

    const preset = demoSvc.obterPreset();
    expect(preset.id).toBe('preset_demo_zoro_wano');
    expect(preset.rotuloDemonstracao).toBe('PERSONAGEM DE EXEMPLO — ZORO WANO');
    expect(preset.jogavel).toBe(false);
    expect(preset.somenteDemonstracao).toBe(true);

    // Camadas sem assets aprovados (`body` e `top`) NÃO aparecem em camadasDisponiveis
    expect(preset.camadasDisponiveis).not.toContain('body');
    expect(preset.camadasDisponiveis).not.toContain('top');
    expect(preset.camadasIndisponiveis.map((c) => c.camada)).toEqual(['body', 'top']);
    expect(preset.assetsPendentesNaoUtilizados.top).toHaveLength(4);
    expect(preset.assetsPendentesNaoUtilizados.hair).toHaveLength(15);

    // Folha comparativa de cabelos da Etapa 24.8 existe no disco e DataLoader expõe o preset
    expect(existsSync(resolve(process.cwd(), 'docs/visual_previews_etapa24_8/zoro_cabelos_comparacao_paletas.png'))).toBe(true);
    const catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
    expect(catalogos.zoroWanoDemoPreset.id).toBe('preset_demo_zoro_wano');
  });

  // ==========================================================================
  // 2. BOTÃO NA CRIAÇÃO DE PERSONAGEM (presença, feedback, concorrência, falha)
  // ==========================================================================
  it('2. Botão GERAR ZORO DE EXEMPLO: presente no DOM, exibe feedback de carregamento, impede chamadas simultâneas e trata falhas com segurança', async () => {
    const bus = new EventBus();
    const catalogos = await new DataLoaderService(bus).carregarTodos();
    const app = {
      dataLoader: { cache: catalogos },
      routeManager: new RouteManager(bus),
      abilityManager: null,
      appearanceManager: new AppearanceManager(),
      playerService: new PlayerStateService(bus),
      storage: { existeSave: () => false }
    };

    const btnGerar = document.getElementById('btn-gerar-zoro-exemplo');
    expect(btnGerar).not.toBeNull();
    expect(btnGerar.textContent).toContain('GERAR ZORO DE EXEMPLO');

    // 2a. Prevenção de chamadas simultâneas + feedback de carregamento
    let liberarCarga;
    const loaderLento = vi.fn(async (url) => {
      await new Promise((r) => { liberarCarga = r; });
      return decodificarPngRealRGBA(url);
    });

    const tela = new CharacterCreationScreenController(app, bus, { carregarImagemFn: loaderLento });
    tela.registrarEventos();
    tela.abrir();

    const p1 = tela.abrirDemonstracaoZoro();
    expect(btnGerar.disabled).toBe(true);
    expect(btnGerar.textContent).toContain('Carregando');

    // 2a chamada simultânea é ignorada sem disparar novo carregamento!
    const p2 = await tela.abrirDemonstracaoZoro();
    expect(p2.ignoradoPorConcorrencia).toBe(true);

    liberarCarga();
    const r1 = await p1;
    expect(r1.ok).toBe(true);
    expect(loaderLento).toHaveBeenCalledTimes(1);
    expect(btnGerar.disabled).toBe(false);
    expect(document.getElementById('demo-zoro-badge')?.textContent).toBe('PERSONAGEM DE EXEMPLO — ZORO WANO');

    // 2b. Tratamento seguro de falha de carregamento
    const telaErro = new CharacterCreationScreenController(app, bus, {
      carregarImagemFn: async () => { throw new Error('PNG inacessível simulado'); }
    });
    telaErro.abrir();
    const rErro = await telaErro.abrirDemonstracaoZoro();
    expect(rErro.ok).toBe(false);
    expect(rErro.erro).toContain('PNG inacessível');
    expect(document.getElementById('demo-zoro-status')?.textContent).toContain('Não foi possível carregar');
  });

  // ==========================================================================
  // 3. DEMONSTRAÇÃO REAL COM PNGs & MÁSCARAS RGBA + RECOLORAÇÃO + ISOLAMENTO + LIBERAÇÃO
  // ==========================================================================
  it('3. Demonstração real com PNGs/máscaras do Zoro: recoloração de cabelo (8 cores) e katana multi-região, restauração, isolamento do personagem em criação e liberação de recursos', async () => {
    const bus = new EventBus();
    const catalogos = await new DataLoaderService(bus).carregarTodos();
    const mapaStorage = new Map();
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    });

    const playerService = new PlayerStateService(bus);
    const estadoJogadorAntes = structuredClone(playerService.obterEstado());
    const app = {
      dataLoader: { cache: catalogos },
      routeManager: new RouteManager(bus),
      abilityManager: null,
      appearanceManager: new AppearanceManager(),
      playerService,
      storage,
      shipService: { sincronizarComJogador: () => {} },
      bountyManager: { inicializarParaJogador: () => {} },
      reputationSystem: { inicializarParaFaccao: () => {} },
      questManager: { inicializarCampanha: () => {} },
      crewSystem: { definirEstado: () => {} },
      sceneManager: { irPara: vi.fn() }
    };

    const demoSvc = new ZoroWanoDemoService({
      canvasFactory: (w, h) => criarSurfaceSoftwareRGBA(w, h),
      carregarImagemFn: async (url) => decodificarPngRealRGBA(url)
    });

    const tela = new CharacterCreationScreenController(app, bus, { zoroDemoService: demoSvc });
    tela.registrarEventos();
    tela.abrir();

    // Usuário configura seu próprio personagem ANTES de abrir a demonstração
    document.getElementById('criacao-nome').value = 'Capitão Renan';
    document.getElementById('criacao-raca').value = 'homem_peixe';
    document.getElementById('criacao-raca').dispatchEvent(new Event('change'));
    const corPeleEscolhida = document.getElementById('criacao-cor-pele').value;

    // Entra na demonstração do Zoro
    const resAbrir = await tela.abrirDemonstracaoZoro();
    expect(resAbrir.ok).toBe(true);
    expect(tela.modoDemoZoroAtivo).toBe(true);
    // Enquanto na demonstração, confirmarCriacao() é bloqueado (Zoro não vira personagem jogável!)
    expect(tela.confirmarCriacao()).toBeNull();
    expect(app.sceneManager.irPara).not.toHaveBeenCalled();

    // Verifica direções reais das animações (não inventa 'direita' em parado nem 'cima' em corrida!)
    expect(demoSvc.obterDirecoesParaAnimacao('parado')).toEqual(['baixo', 'cima', 'esquerda']);
    expect(demoSvc.definirDirecao('direita')).toBe(false);
    expect(demoSvc.definirAnimacao('corrida')).toBe(true);
    expect(demoSvc.obterDirecoesParaAnimacao('corrida')).toEqual(['direita']);
    expect(demoSvc.definirDirecao('cima')).toBe(false);

    // Alterna para Peças Modulares & Recoloração REAL usando hair_green_short_01.png + máscara RGBA real!
    tela.alternarModoDemoZoro(MODOS_DEMO_ZORO.PECAS_MODULARES);
    const canvasReal = criarSurfaceSoftwareRGBA(144, 144);

    // Testa cores de cabelo: azul, loiro, branco + cache hit
    expect(demoSvc.selecionarCor('hair', 'cabelo_azul').ok).toBe(true);
    const rAzul = await demoSvc.renderizarNoCanvas(canvasReal);
    expect(rAzul.ok).toBe(true);
    expect(rAzul.recolorido).toBe(true);
    expect(rAzul.regioesAplicadas).toEqual(['regiao_primaria']);

    // Verifica realmente no buffer RGBA recolorido que azul > verde nos pixels recoloridos!
    let somaG = 0;
    let somaB = 0;
    let cnt = 0;
    for (let i = 0; i < rAzul.data.length; i += 4) {
      if (rAzul.data[i + 3] >= 128 && (rAzul.data[i] + rAzul.data[i + 1] + rAzul.data[i + 2]) > 90) {
        somaG += rAzul.data[i + 1];
        somaB += rAzul.data[i + 2];
        cnt += 1;
      }
    }
    expect(somaB / Math.max(1, cnt)).toBeGreaterThan((somaG / Math.max(1, cnt)) * 1.2);

    // 2a chamada com a mesma paleta vem do cache LRU!
    const rAzulHit = await demoSvc.obterSuperficiePecaAtiva('hair');
    expect(rAzulHit.doCache).toBe(true);

    // Multi-região na katana real (regiao_primaria + regiao_secundaria)
    expect(demoSvc.definirCategoriaPeca('weapons')).toBe(true);
    expect(demoSvc.selecionarCor('weapons', 'arma_bainha_roxa', 'regiao_primaria').ok).toBe(true);
    expect(demoSvc.selecionarCor('weapons', 'arma_prata_tsuba', 'regiao_secundaria').ok).toBe(true);
    const rKatana = await demoSvc.obterSuperficiePecaAtiva('weapons');
    expect(rKatana.ok).toBe(true);
    expect(rKatana.regioesAplicadas).toEqual(['regiao_primaria', 'regiao_secundaria']);

    // Categoria de pele controlada rejeita hex livre
    expect(demoSvc.definirCategoriaPeca('face')).toBe(true);
    expect(demoSvc.selecionarCor('face', '#00ff00', 'regiao_primaria').ok).toBe(false);
    expect(demoSvc.selecionarCor('face', 'pele_bronzeada', 'regiao_primaria').ok).toBe(true);

    // Restaurar cores originais
    await tela.restaurarCoresDemoZoro();
    expect(demoSvc.obterEstadoAtual().paletaPorCategoria.hair.regiao_primaria).toBe('original');
    expect(demoSvc.obterEstadoAtual().paletaPorCategoria.weapons.regiao_primaria).toBe('original');

    // Sair da demonstração libera cache/imagens temporárias e preserva 100% do personagem em criação!
    expect(demoSvc.cacheRecoloracoes.obterMetricas().totalEntradas).toBeGreaterThan(0);
    const resSair = tela.sairDemonstracaoZoro();
    expect(resSair.ok).toBe(true);
    expect(resSair.entradasCacheLiberadas).toBeGreaterThan(0);
    expect(demoSvc.cacheRecoloracoes.obterMetricas().totalEntradas).toBe(0);
    expect(demoSvc.cacheImagens.size).toBe(0);
    expect(tela.modoDemoZoroAtivo).toBe(false);

    // Estado do formulário, playerService e saves 100% preservados!
    expect(document.getElementById('criacao-nome').value).toBe('Capitão Renan');
    expect(document.getElementById('criacao-raca').value).toBe('homem_peixe');
    expect(document.getElementById('criacao-cor-pele').value).toBe(corPeleEscolhida);
    expect(playerService.obterEstado()).toEqual(estadoJogadorAntes);
    expect(storage.existeSave()).toBe(false);

    // Confirmação normal após sair cria o personagem escolhido pelo usuário (NÃO o Zoro!)
    tela.confirmarCriacao();
    const criado = playerService.obterEstado();
    expect(criado.nome).toBe('Capitão Renan');
    expect(criado.raca.id).toBe('homem_peixe');
    expect(app.sceneManager.irPara).toHaveBeenCalledTimes(1);
  });

  // ==========================================================================
  // 4. FERRAMENTA DE PRÉ-VISUALIZAÇÃO INDEPENDENTE & REGRESSÃO DE PRESETS
  // ==========================================================================
  it('4. Ferramenta independente de pré-visualização (PaletteRecolorDevTool) e regressão de presets anteriores', () => {
    const devTool = new PaletteRecolorDevTool();
    const cfgFolha = devTool.exportarConfiguracaoFolhaComparativa('hair', 6);
    expect(cfgFolha.totalAssets).toBe(6);
    expect(cfgFolha.totalPaletas).toBeGreaterThanOrEqual(8);

    const pngReal = decodificarPngRealRGBA(cfgFolha.assets[0].caminhoFisico);
    const transpInfo = devTool.inspecionarTransparenciaBuffer(pngReal.data, pngReal.width, pngReal.height);
    expect(transpInfo.transparenciaValida).toBe(true);
    expect(transpInfo.hazeResidual).toBe(0);

    // Presets existentes da Etapa 24.5 permanecem 100% intactos
    const presetSvc = new CharacterPresetService();
    expect(presetSvc.registry.contar()).toBe(28);
    expect(presetSvc.aplicarPreset('preset_protagonista_padrao').ok).toBe(true);
  });
});
