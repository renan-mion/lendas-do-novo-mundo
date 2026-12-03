import { CharacterRigResolver } from '../../entities/character/appearance/CharacterRigResolver.js';
import {
  CharacterLayerComposer,
  ORDEM_CAMADAS_POR_DIRECAO
} from '../../entities/character/appearance/CharacterLayerComposer.js';
import { CharacterPhysicalAnchorService } from '../../entities/character/CharacterPhysicalAnchorService.js';
import { CharacterSheetLRUCache } from './CharacterSheetLRUCache.js';
import {
  SegmentedClothingRuntimeComposer,
  colarBufferRGBA
} from './SegmentedClothingRuntimeComposer.js';
import {
  normalizarFormatoCorpoCompativel,
  normalizarGeneroPersonagem
} from '../../entities/character/appearance/CharacterAppearanceContract.js';

const PERFIL_DIMENSOES_VESTUARIO_96 = Object.freeze({
  masculino: Object.freeze({
    esguio:   { variante: 'base',         torsoW: 20, pelvisW: 19, sleeveW: 8,  legW: 9,  sideW: 13, sideShift: 0 },
    padrao:   { variante: 'base',         torsoW: 24, pelvisW: 23, sleeveW: 9,  legW: 10, sideW: 15, sideShift: 0 },
    agil:     { variante: 'base',         torsoW: 30, pelvisW: 24, sleeveW: 11, legW: 12, sideW: 18, sideShift: 0 },
    robusto:  { variante: 'base',         torsoW: 33, pelvisW: 33, sleeveW: 12, legW: 13, sideW: 25, sideShift: 1 },
    alongado: { variante: 'giant_male',   torsoW: 40, pelvisW: 38, sleeveW: 14, legW: 15, sideW: 26, sideShift: 0 }
  }),
  feminino: Object.freeze({
    esguio:   { variante: 'base',         torsoW: 19, pelvisW: 21, sleeveW: 8,  legW: 9,  sideW: 16, sideShift: 0 },
    padrao:   { variante: 'base',         torsoW: 22, pelvisW: 25, sleeveW: 9,  legW: 10, sideW: 19, sideShift: 0 },
    agil:     { variante: 'base',         torsoW: 25, pelvisW: 27, sleeveW: 10, legW: 11, sideW: 20, sideShift: 0 },
    robusto:  { variante: 'base',         torsoW: 30, pelvisW: 34, sleeveW: 11, legW: 13, sideW: 26, sideShift: 1 },
    alongado: { variante: 'giant_female', torsoW: 37, pelvisW: 42, sleeveW: 13, legW: 15, sideW: 31, sideShift: 1 }
  })
});

/**
 * Adaptador experimental e isolado (Etapa 24.10.2) que integra:
 * - `CharacterRigResolver` (resolução real de âncoras por rig, gênero, formato, direção e quadro)
 * - `CharacterLayerComposer` (ordem oficial `ORDEM_CAMADAS_POR_DIRECAO`)
 * - `CharacterPhysicalAnchorService` (prova de que a posição física/colisão 1x1 permanece imutável)
 * - `SegmentedClothingRuntimeComposer` (segmentos PNG RGBA reais de `clothing_prototypes_v2/`)
 * - `CharacterSheetLRUCache` (reaproveita o cache LRU do `ModularCharacterSheetBaker`, respeitando o teto de 24 MB).
 *
 * Não substitui o `ModularCharacterSheetBaker` nem promove protótipos a `disponivelParaJogo`.
 */
export class ExperimentalSegmentedClothingAdapter {
  constructor(opcoes = {}) {
    this.baker = opcoes.baker || null;
    this.rigResolver = opcoes.rigResolver || this.baker?.rigResolver || new CharacterRigResolver();
    this.layerComposer = opcoes.layerComposer || this.baker?.appearanceManager?.layerComposer || new CharacterLayerComposer();
    this.anchorService =
      opcoes.anchorService ||
      new CharacterPhysicalAnchorService({ rigResolver: this.rigResolver, tamanhoTile: opcoes.tamanhoTile || 32 });
    this.clothingComposer =
      opcoes.clothingComposer || new SegmentedClothingRuntimeComposer({ rigResolver: this.rigResolver });

    // Reutiliza o cache LRU do Baker quando fornecido (respeitando rigorosamente maxBytes = 24 MB!)
    this.cache =
      opcoes.cache ||
      this.baker?.cache ||
      new CharacterSheetLRUCache({ maxEntradas: 32, maxBytes: 24 * 1024 * 1024 });

    this.chavesCriadas = new Set();
    this.telemetria = {
      composicoesExecutadas: 0,
      cacheHits: 0,
      cacheMisses: 0,
      totalOperacoesDesenho: 0
    };
  }

  resolverPerfilVestuario(genero, formatoCorpo, direcao = 'baixo') {
    const g = normalizarGeneroPersonagem(genero, 'masculino');
    const f = normalizarFormatoCorpoCompativel(formatoCorpo, 'padrao');
    const base =
      PERFIL_DIMENSOES_VESTUARIO_96[g]?.[f] ||
      PERFIL_DIMENSOES_VESTUARIO_96.masculino.padrao;
    const ehPerfil = direcao === 'esquerda' || direcao === 'direita';
    const sinal = direcao === 'direita' ? 1 : direcao === 'esquerda' ? -1 : 0;

    return {
      genero: g,
      formatoCorpo: f,
      variante: base.variante,
      dimensoesCorpo: {
        torsoW: ehPerfil ? base.sideW : base.torsoW,
        pelvisW: ehPerfil ? base.sideW : base.pelvisW,
        sleeveW: base.sleeveW,
        legW: base.legW,
        sideShiftX: ehPerfil ? sinal * base.sideShift : 0
      }
    };
  }

  /**
   * Compõe um quadro completo (`body` + `bottom` + `top`) respeitando `ORDEM_CAMADAS_POR_DIRECAO[direcao]`,
   * usando EXCLUSIVAMENTE âncoras resolvidas pelo `CharacterRigResolver` e armazenando no cache LRU.
   */
  comporQuadroIntegrado({
    personagemId = 'demo_char',
    rigId = 'humanoide_hd_96',
    genero = 'masculino',
    formatoCorpo = 'padrao',
    direcao = 'baixo',
    animacao = 'idle',
    frameIndex = 0,
    tileX = 4,
    tileY = 4,
    bodyRGBA,
    segmentosCamisa,
    segmentosCalca
  }) {
    const perfil = this.resolverPerfilVestuario(genero, formatoCorpo, direcao);
    const chaveCache = CharacterSheetLRUCache.gerarChaveDeterministica(
      {
        tipo: 'exp_seg_frame',
        rigId,
        genero: perfil.genero,
        formatoCorpo: perfil.formatoCorpo,
        variante: perfil.variante,
        direcao,
        animacao,
        frameIndex
      },
      'exp_seg'
    );

    // Calcula posição física e hitbox 1x1 via CharacterPhysicalAnchorService (independente do visual!)
    const posFisica = this.anchorService.calcularPosicaoFisica(tileX, tileY);
    const hitbox = structuredClone(posFisica.areaFisica);
    const perfilFisico = this.anchorService.resolverPerfilPersonagem({
      racaId: 'humano',
      rigId,
      formatoCorpo: perfil.formatoCorpo,
      modoVisual: 'modular'
    });

    const hit = this.cache.obter(chaveCache);
    if (hit) {
      this.telemetria.cacheHits += 1;
      return {
        ...hit,
        doCache: true,
        personagemId,
        posicaoFisica: posFisica,
        hitbox,
        perfilFisico
      };
    }

    this.telemetria.cacheMisses += 1;
    const ordemCamadas = ORDEM_CAMADAS_POR_DIRECAO[direcao] || ORDEM_CAMADAS_POR_DIRECAO.baixo;
    const cw = bodyRGBA.width || 96;
    const ch = bodyRGBA.height || 96;
    const finalData = new Uint8ClampedArray(cw * ch * 4);

    // 1. Compõe camisa e calça com âncoras reais do CharacterRigResolver (ZERO ancorasOverride!)
    const roupa = this.clothingComposer.comporRoupaEmBuffer({
      rigId,
      formatoCorpo: perfil.formatoCorpo,
      genero: perfil.genero,
      direcao,
      animacao,
      frameIndex,
      dimensoesCorpo: perfil.dimensoesCorpo,
      segmentosCamisa,
      segmentosCalca
    });

    // 2. Mescla respeitando rigorosamente a ordem oficial de `ORDEM_CAMADAS_POR_DIRECAO[direcao]`
    const camadasAplicadas = [];
    for (const camada of ordemCamadas) {
      if (camada === 'body') {
        colarBufferRGBA(finalData, cw, ch, bodyRGBA, 0, 0);
        camadasAplicadas.push('body');
      } else if (camada === 'bottom') {
        colarBufferRGBA(finalData, cw, ch, { width: cw, height: ch, data: roupa.pantsData }, 0, 0);
        camadasAplicadas.push('bottom');
      } else if (camada === 'top') {
        colarBufferRGBA(finalData, cw, ch, { width: cw, height: ch, data: roupa.shirtData }, 0, 0);
        camadasAplicadas.push('top');
      }
    }

    const operacoesFrame = roupa.metricas.operacoesDesenho + 3; // +3 mesclagens (body, bottom, top)
    this.telemetria.composicoesExecutadas += 1;
    this.telemetria.totalOperacoesDesenho += operacoesFrame;

    const resultado = {
      ok: true,
      doCache: false,
      chaveCache,
      rigId,
      variante: perfil.variante,
      genero: perfil.genero,
      formatoCorpo: perfil.formatoCorpo,
      direcao,
      animacao,
      frameIndex,
      width: cw,
      height: ch,
      larguraSheet: cw,
      alturaSheet: ch,
      data: finalData,
      bodyData: bodyRGBA.data,
      clothingData: roupa.data,
      camadasAplicadas,
      ancorasResolvidas: roupa.ancorasUsadas,
      origemAncoras: roupa.metricas.origemAncoras,
      operacoesDesenho: operacoesFrame
    };

    this.cache.definir(chaveCache, resultado);
    this.chavesCriadas.add(chaveCache);

    return {
      ...resultado,
      personagemId,
      posicaoFisica: posFisica,
      hitbox,
      perfilFisico
    };
  }

  obterMetricas() {
    return {
      ...this.telemetria,
      cacheLRU: this.cache.obterMetricas()
    };
  }

  liberarRecursos() {
    let removidas = 0;
    for (const chave of this.chavesCriadas) {
      if (this.cache.remover(chave)) removidas += 1;
    }
    this.chavesCriadas.clear();
    return { entradasRemovidas: removidas };
  }
}
