import { normalizarGeneroPersonagem } from '../../entities/character/appearance/CharacterAppearanceContract.js';
import { CharacterRigResolver } from '../../entities/character/appearance/CharacterRigResolver.js';
import {
  ehRacaSuportadaBibliotecaRacial,
  resolverCorpoBaseCompartilhado,
  normalizarCaracteristicasRaciais,
  FRAMES_POR_DIRECAO_RACIAL,
  TOTAL_FRAMES_SHEET_RACIAL,
  DIMENSAO_QUADRO_RACIAL,
  LINHA_PES_RACIAL,
  ESCALA_RENDER_RACIAL,
  RIG_BIBLIOTECA_RACIAL,
  ORDEM_CAMADAS_ROUPA_LATERAL,
  ehRoupaLateralAtiva,
  ehRoupaLateralVazia,
  gerarDefinicaoAnimacoesRaciaisCustom
} from '../../entities/character/appearance/RacialLibraryCatalog.js';
import { CharacterSheetLRUCache } from './CharacterSheetLRUCache.js';
import { RacialLibraryAssetLoader } from './RacialLibraryAssetLoader.js';
import { parseHexParaRGB } from './PaletteRecolorEngine.js';

const PELE_REFERENCIA_CORPO_PADRAO = Object.freeze({ r: 226, g: 168, b: 121 });

function ehPixelDeContorno(r, g, b) {
  return r <= 48 && g <= 46 && b <= 46;
}

function criarFonteCorpoRecolorida(imagem, corHexAlvo, criarCanvasFn) {
  if (!imagem || !corHexAlvo) return imagem;
  const alvo = parseHexParaRGB(corHexAlvo);
  if (!alvo) return imagem;

  const distRef =
    Math.abs(alvo.r - PELE_REFERENCIA_CORPO_PADRAO.r) +
    Math.abs(alvo.g - PELE_REFERENCIA_CORPO_PADRAO.g) +
    Math.abs(alvo.b - PELE_REFERENCIA_CORPO_PADRAO.b);
  if (distRef <= 38) return imagem;

  const w = imagem.width || DIMENSAO_QUADRO_RACIAL;
  const h = imagem.height || DIMENSAO_QUADRO_RACIAL;
  const canvas = criarCanvasFn(w, h);
  const ctx = canvas?.getContext?.('2d');
  if (!ctx || typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') {
    return imagem;
  }

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(imagem, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const lumRef =
    0.299 * PELE_REFERENCIA_CORPO_PADRAO.r +
    0.587 * PELE_REFERENCIA_CORPO_PADRAO.g +
    0.114 * PELE_REFERENCIA_CORPO_PADRAO.b;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    if (ehPixelDeContorno(r, g, b)) continue;

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const fator = Math.max(0.42, Math.min(1.38, lum / lumRef));
    d[i] = Math.max(0, Math.min(255, Math.round(alvo.r * fator)));
    d[i + 1] = Math.max(0, Math.min(255, Math.round(alvo.g * fator)));
    d[i + 2] = Math.max(0, Math.min(255, Math.round(alvo.b * fator)));
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

/**
 * Compositor oficial dos corpos-base humanos laterais 3/4 (`humanoid_side_v1`, 128x128 RGBA).
 *
 * - Utiliza exclusivamente os 8 novos sprites (`idle: 1`, `walk: 2`, `fallen: 1` x `male`/`female`).
 * - Mantém orientação nativa voltada para a esquerda e aplica espelhamento horizontal (`flipX`)
 *   para a direita.
 * - Gera spritesheet 4x1 (512x128 RGBA: `[idle, walk_01, walk_02, fallen]`) e registra frames
 *   no Phaser com `rigId: 'humanoide_side_hd_128'` (`linhaPesPx: 116`, `escalaRender: 0.46`).
 */
export class RacialCharacterSpritesheetComposer {
  constructor(opcoes = {}) {
    this.scene = opcoes.scene || null;
    this.rigResolver = opcoes.rigResolver || new CharacterRigResolver();
    this.assetLoader = opcoes.assetLoader || new RacialLibraryAssetLoader({
      rigResolver: this.rigResolver,
      carregarImagemFn: opcoes.carregarImagemFn,
      manifestoCarregadorFn: opcoes.manifestoCarregadorFn,
      verificarExistenciaFn: opcoes.verificarExistenciaFn
    });
    this.cache =
      opcoes.cache ||
      new CharacterSheetLRUCache({ maxEntradas: 32, maxBytes: 24 * 1024 * 1024 });
    this.criarCanvasFn =
      typeof opcoes.criarCanvasFn === 'function'
        ? opcoes.criarCanvasFn
        : (w, h) => {
            if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
              const c = document.createElement('canvas');
              c.width = w;
              c.height = h;
              return c;
            }
            return null;
          };
  }

  vincularCena(novaCena) {
    if (novaCena) this.scene = novaCena;
  }

  suportaRaca(racaId) {
    return ehRacaSuportadaBibliotecaRacial(racaId);
  }

  /**
   * Compõe um único quadro 128x128 em `(offsetX, offsetY)` usando exclusivamente o corpo-base
   * lateral 3/4 (`humanoid_side_v1/{male,female}`). Aplica espelhamento horizontal quando `espelharX` é true.
   */
  async comporQuadroNoContexto({
    ctx,
    offsetX = 0,
    offsetY = 0,
    aparencia,
    direcao = 'esquerda',
    animacao = 'idle',
    frameIndex = 0,
    espelharX = null
  }) {
    await this.assetLoader.garantirManifestoCarregado();

    const racaId = aparencia?.anatomia?.racaId || aparencia?.racaId || 'humano';
    if (!this.suportaRaca(racaId)) {
      return { ok: false, motivo: `Raça "${racaId}" fora da biblioteca lateral 3/4.`, camadasDesenhadas: [] };
    }

    const genero = normalizarGeneroPersonagem(aparencia?.anatomia?.genero || aparencia?.genero, 'masculino');
    const corpoCfg = resolverCorpoBaseCompartilhado(racaId, genero);
    const caracteristicasAtivas = normalizarCaracteristicasRaciais(
      racaId,
      aparencia?.anatomia?.caracteristicasRaciaisAtivas || aparencia?.caracteristicasRaciaisAtivas
    );

    const ehFallen = this.assetLoader.normalizarEstadoCorpoSimplificado(animacao) === 'fallen';
    const direcaoEfetiva = ehFallen ? 'baixo' : direcao;
    const bodyAsset = this.assetLoader.resolverAssetCorpo(racaId, genero, animacao, direcaoEfetiva, frameIndex);
    if (!bodyAsset) {
      return { ok: false, motivo: 'Corpo-base lateral 3/4 não encontrado no manifesto.', camadasDesenhadas: [] };
    }

    const resCorpo = await this.assetLoader.carregarImagemAsset(bodyAsset);
    if (!resCorpo.ok || !resCorpo.imagem) {
      return {
        ok: false,
        motivo: resCorpo.motivo || 'Falha ao carregar sprite de humanoid_side_v1.',
        camadasDesenhadas: []
      };
    }

    // Resolve camadas modulares de roupas (`clothing_side_v1`: bottom -> footwear -> top)
    const vestuarioIds = {
      bottom: aparencia?.vestimentas?.bottom?.id || aparencia?.vestuario?.bottom?.id || null,
      footwear: aparencia?.vestimentas?.footwear?.id || aparencia?.vestuario?.footwear?.id || null,
      top: aparencia?.vestimentas?.top?.id || aparencia?.vestuario?.top?.id || null
    };
    const precisaRoupas = ORDEM_CAMADAS_ROUPA_LATERAL.some(
      (cat) => ehRoupaLateralAtiva(vestuarioIds[cat]) && !ehRoupaLateralVazia(vestuarioIds[cat])
    );
    const roupasCarregadas = [];
    const falhasFeatures = [];
    if (precisaRoupas) {
      await this.assetLoader.garantirManifestoRoupasCarregado();
      for (const cat of ORDEM_CAMADAS_ROUPA_LATERAL) {
        const pecaId = vestuarioIds[cat];
        if (!pecaId || !ehRoupaLateralAtiva(pecaId) || ehRoupaLateralVazia(pecaId)) continue;
        const assetRoupa = this.assetLoader.resolverAssetRoupa(cat, genero, pecaId, animacao, direcaoEfetiva, frameIndex);
        if (!assetRoupa) continue;
        const resRoupa = await this.assetLoader.carregarImagemAsset(assetRoupa);
        if (resRoupa.ok && resRoupa.imagem) {
          roupasCarregadas.push({ camada: cat, pecaId, asset: assetRoupa, imagem: resRoupa.imagem });
        } else {
          falhasFeatures.push({ categoria: cat, pecaId, motivo: resRoupa.motivo });
        }
      }
    }

    const corPeleHex = aparencia?.anatomia?.paletaPele?.hex || aparencia?.corPele || null;
    const imagemCorpoPronta = criarFonteCorpoRecolorida(resCorpo.imagem, corPeleHex, this.criarCanvasFn);
    const deveEspelhar = ehFallen ? false : (espelharX !== null ? Boolean(espelharX) : direcaoEfetiva === 'direita');

    ctx.save?.();
    if (typeof ctx.beginPath === 'function' && typeof ctx.rect === 'function' && typeof ctx.clip === 'function') {
      ctx.beginPath();
      ctx.rect(offsetX, offsetY, DIMENSAO_QUADRO_RACIAL, DIMENSAO_QUADRO_RACIAL);
      ctx.clip();
    }
    ctx.imageSmoothingEnabled = false;

    const desenharCamada128 = (img) => {
      if (deveEspelhar && typeof ctx.translate === 'function' && typeof ctx.scale === 'function') {
        ctx.drawImage?.(img, 0, 0, DIMENSAO_QUADRO_RACIAL, DIMENSAO_QUADRO_RACIAL);
      } else {
        ctx.drawImage?.(img, offsetX, offsetY, DIMENSAO_QUADRO_RACIAL, DIMENSAO_QUADRO_RACIAL);
      }
    };

    if (deveEspelhar && typeof ctx.translate === 'function' && typeof ctx.scale === 'function') {
      ctx.translate(offsetX + DIMENSAO_QUADRO_RACIAL, offsetY);
      ctx.scale(-1, 1);
    }

    desenharCamada128(imagemCorpoPronta);
    for (const roupa of roupasCarregadas) {
      desenharCamada128(roupa.imagem);
    }

    ctx.restore?.();

    const camadasDesenhadas = [
      {
        camada: 'body',
        assetId: bodyAsset.id,
        caminho: bodyAsset.caminho,
        modeloBase: corpoCfg.modeloBase,
        espelharX: deveEspelhar
      },
      ...roupasCarregadas.map((r) => ({
        camada: r.camada,
        pecaId: r.pecaId,
        assetId: r.asset.id,
        caminho: r.asset.caminho,
        espelharX: deveEspelhar
      }))
    ];

    return {
      ok: true,
      origem: 'humanoid_side_v1',
      racaId,
      genero,
      corpoBase: corpoCfg,
      caracteristicasAtivas,
      direcao: deveEspelhar ? 'direita' : direcao,
      espelharX: deveEspelhar,
      animacao: bodyAsset.animacao,
      frameIndex,
      camadasDesenhadas,
      falhasFeatures
    };
  }

  async comporQuadroPreview(canvas, aparencia, estadoAnimacao = {}) {
    if (!canvas) return { ok: false, motivo: 'Canvas de pré-visualização ausente.' };
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return { ok: false, motivo: 'Contexto 2D indisponível.' };

    const buffer = this.criarCanvasFn(DIMENSAO_QUADRO_RACIAL, DIMENSAO_QUADRO_RACIAL);
    const bCtx = buffer?.getContext?.('2d');
    if (!buffer || !bCtx) {
      return { ok: false, motivo: 'Não foi possível criar buffer 128x128.' };
    }

    const res = await this.comporQuadroNoContexto({
      ctx: bCtx,
      offsetX: 0,
      offsetY: 0,
      aparencia,
      direcao: estadoAnimacao.direcao || 'baixo',
      animacao: estadoAnimacao.animacao || 'idle',
      frameIndex: estadoAnimacao.frameIndex || 0,
      espelharX: estadoAnimacao.espelharX ?? null
    });

    if (!res.ok) return res;

    const w = canvas.width || DIMENSAO_QUADRO_RACIAL;
    const h = canvas.height || DIMENSAO_QUADRO_RACIAL;
    ctx.clearRect?.(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;
    const escala = Math.min(w / DIMENSAO_QUADRO_RACIAL, h / DIMENSAO_QUADRO_RACIAL);
    const dw = Math.round(DIMENSAO_QUADRO_RACIAL * escala);
    const dh = Math.round(DIMENSAO_QUADRO_RACIAL * escala);
    const dx = Math.floor((w - dw) / 2);
    const dy = Math.floor((h - dh) / 2);
    ctx.drawImage?.(buffer, 0, 0, DIMENSAO_QUADRO_RACIAL, DIMENSAO_QUADRO_RACIAL, dx, dy, dw, dh);

    return {
      ...res,
      frameWidth: DIMENSAO_QUADRO_RACIAL,
      frameHeight: DIMENSAO_QUADRO_RACIAL
    };
  }

  registrarTexturaNoPhaser(chaveTextura, canvas) {
    if (!this.scene?.textures || !canvas) return false;
    if (this.scene.textures.exists?.(chaveTextura)) {
      return true;
    }
    if (typeof this.scene.textures.addCanvas !== 'function') {
      return false;
    }

    const tex = this.scene.textures.addCanvas(chaveTextura, canvas);
    if (!tex || typeof tex.add !== 'function') return false;

    let fIdx = 0;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < FRAMES_POR_DIRECAO_RACIAL; col++) {
        tex.add(
          fIdx,
          0,
          col * DIMENSAO_QUADRO_RACIAL,
          row * DIMENSAO_QUADRO_RACIAL,
          DIMENSAO_QUADRO_RACIAL,
          DIMENSAO_QUADRO_RACIAL
        );
        fIdx += 1;
      }
    }
    return true;
  }

  /**
   * Compõe o spritesheet lateral 3/4 de 4 colunas (`512x128` RGBA: `[idle, walk_01, walk_02, fallen]`)
   * voltado para a esquerda, com espelhamento horizontal (`flipX`) automático para a direita.
   */
  async comporSpritesheetCompleta(aparencia, opcoes = {}) {
    const racaId = opcoes.racaId || aparencia?.anatomia?.racaId || aparencia?.racaId || 'humano';
    if (!this.suportaRaca(racaId)) {
      return {
        ok: false,
        origem: 'nao_suportada',
        motivo: `Raça "${racaId}" não utiliza humanoid_side_v1.`
      };
    }

    const genero = normalizarGeneroPersonagem(aparencia?.anatomia?.genero || aparencia?.genero, 'masculino');
    const caracteristicasAtivas = normalizarCaracteristicasRaciais(
      racaId,
      aparencia?.anatomia?.caracteristicasRaciaisAtivas || aparencia?.caracteristicasRaciaisAtivas
    );

    const chaveCache = CharacterSheetLRUCache.gerarChaveDeterministica(
      {
        tipo: 'humanoid_side_v1_sheet',
        racaId,
        genero,
        corPele: aparencia?.anatomia?.paletaPele?.hex || aparencia?.corPele || '#f1c27d',
        vestuario: {
          top: aparencia?.vestimentas?.top?.id || aparencia?.vestuario?.top?.id || null,
          bottom: aparencia?.vestimentas?.bottom?.id || aparencia?.vestuario?.bottom?.id || null,
          footwear: aparencia?.vestimentas?.footwear?.id || aparencia?.vestuario?.footwear?.id || null
        }
      },
      `side_${racaId}_${genero}`
    );

    if (!opcoes.ignorarCache) {
      const hit = this.cache.obter(chaveCache);
      if (hit) {
        if (opcoes.reterNoCache) this.cache.reter(chaveCache);
        if (opcoes.registrarNoPhaser !== false && hit.canvas) {
          this.registrarTexturaNoPhaser(hit.chaveTextura, hit.canvas);
        }
        return { ...hit, doCache: true };
      }
    }

    const dirsLinhas = ['baixo', 'cima', 'esquerda'];
    const larguraSheet = FRAMES_POR_DIRECAO_RACIAL * DIMENSAO_QUADRO_RACIAL;
    const alturaSheet = dirsLinhas.length * DIMENSAO_QUADRO_RACIAL;
    const canvas = this.criarCanvasFn(larguraSheet, alturaSheet);
    const ctx = canvas?.getContext?.('2d');
    if (!canvas || !ctx) {
      return { ok: false, motivo: 'Canvas indisponível para compor spritesheet SD.' };
    }

    const colunas = [
      { animacao: 'idle', frameIndex: 0 },
      { animacao: 'walk', frameIndex: 0 },
      { animacao: 'walk', frameIndex: 1 },
      { animacao: 'fallen', frameIndex: 0 }
    ];

    let quadrosCompostos = 0;
    for (let row = 0; row < dirsLinhas.length; row++) {
      for (let col = 0; col < colunas.length; col++) {
        const resQuadro = await this.comporQuadroNoContexto({
          ctx,
          offsetX: col * DIMENSAO_QUADRO_RACIAL,
          offsetY: row * DIMENSAO_QUADRO_RACIAL,
          aparencia,
          direcao: colunas[col].animacao === 'fallen' ? 'baixo' : dirsLinhas[row],
          animacao: colunas[col].animacao,
          frameIndex: colunas[col].frameIndex,
          espelharX: false
        });
        if (!resQuadro.ok) {
          return {
            ok: false,
            origem: 'erro_composicao',
            motivo: resQuadro.motivo
          };
        }
        quadrosCompostos += 1;
      }
    }

    const chaveTextura = opcoes.chaveTextura || chaveCache;
    if (opcoes.registrarNoPhaser !== false) {
      this.registrarTexturaNoPhaser(chaveTextura, canvas);
    }

    const corpoCfg = resolverCorpoBaseCompartilhado(racaId, genero);
    const resultado = {
      ok: true,
      doCache: false,
      origem: 'modular',
      fonteBiblioteca: 'humanoid_side_v1',
      usouFallbackProcedural: false,
      chaveCache,
      chaveTextura,
      racaId,
      genero,
      corpoBase: corpoCfg,
      caracteristicasAtivas,
      rigId: RIG_BIBLIOTECA_RACIAL,
      frameWidth: DIMENSAO_QUADRO_RACIAL,
      frameHeight: DIMENSAO_QUADRO_RACIAL,
      framesPorDirecao: FRAMES_POR_DIRECAO_RACIAL,
      totalFrames: TOTAL_FRAMES_SHEET_RACIAL,
      quadrosCompostos,
      larguraSheet,
      alturaSheet,
      ancoraFisica: { ...corpoCfg.ancoraFisica },
      linhaPesPx: LINHA_PES_RACIAL,
      escalaRender: ESCALA_RENDER_RACIAL,
      direcoesDisponiveis: ['baixo', 'cima', 'esquerda'],
      permiteEspelhamento: true,
      animacoesCustom: gerarDefinicaoAnimacoesRaciaisCustom(),
      canvas,
      falhasFeatures: []
    };

    this.cache.definir(chaveCache, resultado);
    if (opcoes.reterNoCache) this.cache.reter(chaveCache);
    return resultado;
  }

  obterMetricas() {
    return {
      loader: this.assetLoader.obterMetricas(),
      cacheLRU: this.cache.obterMetricas()
    };
  }
}
