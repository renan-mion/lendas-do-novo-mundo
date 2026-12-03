import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';

import humanBasesV3 from '../src/data/character/human_bases_v3_manifest.json';
import partsManifest from '../src/data/character/character_parts_manifest.json';
import relatorioRoupasV2 from '../docs/assets_audit/relatorio_roupas_v2_etapa24_10_1.json';
import { CharacterRigResolver, normalizarAnimacaoRig } from '../src/entities/character/appearance/CharacterRigResolver.js';
import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import { ModularCharacterSheetBaker } from '../src/rendering/animation/ModularCharacterSheetBaker.js';
import { ExperimentalSegmentedClothingAdapter } from '../src/rendering/animation/ExperimentalSegmentedClothingAdapter.js';
import { CharacterPhysicalAnchorService } from '../src/entities/character/CharacterPhysicalAnchorService.js';
import { migrarDadosDoSave, prepararJogadorParaSalvar } from '../src/services/persistence/SaveMigrations.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { carregarManifestoCorposPrototipo } from '../src/devtools/HumanBodiesDevLoader.js';
import { inspecionarBufferPNG } from '../src/devtools/ModularCharacterAssetImporter.js';
import { EventBus } from '../src/core/EventBus.js';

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

describe('Etapa 24.10.2 — Validação de Integração, Saves E2E e Aprovação dos Assets', () => {
  // ==========================================================================
  // FASE 1: RIG RESOLVER (damage/dano -> hurt, esquerda vs direita, 0 regressão 64x64)
  // ==========================================================================
  it('1. CharacterRigResolver: normaliza hurt/damage/dano, resolve offsets direcionais de esquerda/direita em humanoide_hd_96 e mantém humanoide_padrao intacto', () => {
    const resolver = new CharacterRigResolver();
    expect(resolver.validarTodosRigs().valido).toBe(true);

    expect(normalizarAnimacaoRig('damage')).toBe('hurt');
    expect(normalizarAnimacaoRig('dano')).toBe('hurt');
    expect(normalizarAnimacaoRig('parado')).toBe('idle');
    expect(normalizarAnimacaoRig('ataque')).toBe('attack');

    // `damage`, `dano` e `hurt` resolvem exatamente a mesma coordenada!
    const h1 = resolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'cabeca', direcao: 'baixo', animacao: 'hurt', frameIndex: 0 });
    const h2 = resolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'cabeca', direcao: 'baixo', animacao: 'damage', frameIndex: 0 });
    const h3 = resolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'cabeca', direcao: 'baixo', animacao: 'dano', frameIndex: 0 });
    expect(h2.x).toBe(h1.x);
    expect(h2.y).toBe(h1.y);
    expect(h3.x).toBe(h1.x);
    expect(h3.y).toBe(h1.y);

    // Em ataque na `esquerda`, pulsoDireito estende para -X (nunca para +X!)
    const idleL = resolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'pulsoDireito', direcao: 'esquerda', animacao: 'idle', frameIndex: 0 });
    const atkL  = resolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'pulsoDireito', direcao: 'esquerda', animacao: 'attack', frameIndex: 1 });
    const idleR = resolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'pulsoDireito', direcao: 'direita', animacao: 'idle', frameIndex: 0 });
    const atkR  = resolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'pulsoDireito', direcao: 'direita', animacao: 'attack', frameIndex: 1 });
    expect(atkL.x).toBeLessThan(idleL.x - 10);
    expect(atkR.x).toBeGreaterThan(idleR.x + 10);

    // Rig antigo `humanoide_padrao` permanece 100% inalterado em suas coordenadas base
    const hpCab = resolver.resolverAncora({ rigId: 'humanoide_padrao', ponto: 'cabeca', direcao: 'baixo', animacao: 'idle', frameIndex: 0 });
    expect(hpCab.x).toBe(32);
    expect(hpCab.y).toBe(24);
  });

  // ==========================================================================
  // FASE 2: FLUXO COMPLETO DE SAVES (v2-v5, 7 raças, M/F, null-fallback, equipamentos, extras)
  // ==========================================================================
  it('2. Fluxo completo Save -> SaveMigrations -> AppearanceManager -> AppearanceValidator -> Contract -> restauração preserva personagens femininos, raças, equipamentos e extras', () => {
    const am = new AppearanceManager();

    // 2a. Regressão crítica: personagem feminino com `anatomia.genero: null` e `genero: 'feminino'` NUNCA vira masculino!
    const saveFemParcial = {
      jogador: {
        nome: 'Robin Teste',
        faccao: 'pirata',
        nivel: 6,
        raca: { id: 'humano' },
        equipamentos: { arma: 'espada_cutelo', armadura: 'sobretudo_capitao', acessorio: null },
        aparencia: {
          racaId: 'humano',
          genero: 'feminino',
          formatoCorpo: 'athletic',
          corCabelo: '#0f172a',
          anatomia: { racaId: 'humano', genero: null, formatoCorpo: '' },
          campoPersonalizadoLegado: 'intacto_24_10_2'
        }
      }
    };

    const migradoFem = migrarDadosDoSave(saveFemParcial, 4);
    expect(migradoFem.jogador.aparencia.genero).toBe('feminino');
    expect(migradoFem.jogador.aparencia.anatomia.genero).toBe('feminino');
    expect(migradoFem.jogador.aparencia.formatoCorpo).toBe('agil');
    expect(migradoFem.jogador.equipamentos.arma).toBe('espada_cutelo');
    expect(migradoFem.jogador.aparencia.camposExtrasPreservados?.campoPersonalizadoLegado).toBe('intacto_24_10_2');

    // Ciclo completo de salvar -> restaurar -> validar estritamente!
    const preparado = prepararJogadorParaSalvar(migradoFem.jogador);
    const restaurado = am.restaurar(preparado.aparencia, 'humano');
    expect(am.validator.validar('humano', restaurado).valido).toBe(true);
    expect(am.validarContrato(restaurado).valido).toBe(true);
    expect(restaurado.genero).toBe('feminino');
    expect(restaurado.formatoCorpo).toBe('agil');

    // 2b. Todas as 7 raças x v2, v3, v4, v5 preservam seus formatos raciais padrão quando omitidos
    const esperadoRacas = {
      humano: 'padrao',
      homem_peixe: 'robusto',
      sereiano: 'esguio',
      habitante_do_ceu: 'padrao',
      mink: 'agil',
      ciborgue: 'robusto',
      tribo_yokai: 'alongado'
    };

    for (const v of [2, 3, 4, 5]) {
      for (const [racaId, fmtPadrao] of Object.entries(esperadoRacas)) {
        const res = migrarDadosDoSave(
          {
            jogador: {
              nome: `Pers_${racaId}_v${v}`,
              faccao: 'pirata',
              raca: { id: racaId },
              aparencia: { racaId, genero: 'female', corCabelo: '#dc2626' }
            }
          },
          v
        );
        expect(res.jogador.aparencia.formatoCorpo).toBe(fmtPadrao);
        expect(res.jogador.aparencia.genero).toBe('feminino');
        expect(am.validator.validar(racaId, res.jogador.aparencia).valido).toBe(true);
      }
    }

    // 2c. Aparência inválida em modo estrito é rejeitada, mas em restauração de save corrompido cai em fallback seguro
    expect(am.validator.validar('humano', { genero: 'invalido', formatoCorpo: 'padrao' }).valido).toBe(false);
    const saveCorrompido = migrarDadosDoSave(
      { jogador: { nome: 'Corrompido', faccao: 'pirata', raca: { id: 'tribo_yokai' }, aparencia: { genero: '???', formatoCorpo: '???' } } },
      2
    );
    expect(saveCorrompido.jogador.aparencia.genero).toBe('masculino');
    expect(saveCorrompido.jogador.aparencia.formatoCorpo).toBe('alongado');
  });

  // ==========================================================================
  // FASE 3 & 7: INTEGRAÇÃO CONTROLADA (4 MODELOS x 4 DIR x IDLE/WALK/ATTACK) + DESEMPENHO LRU
  // ==========================================================================
  it('3. Integração controlada (ExperimentalSegmentedClothingAdapter + Baker LRU + RigResolver + PhysicalAnchorService): 4 modelos x 4 direções x idle/walk/attack sem saltos nem deslocamento físico', async () => {
    const baker = new ModularCharacterSheetBaker();
    const anchorService = new CharacterPhysicalAnchorService({ rigResolver: baker.rigResolver, tamanhoTile: 32 });
    const adapter = new ExperimentalSegmentedClothingAdapter({ baker, anchorService });

    const cat = relatorioRoupasV2.catalogoSegmentosV2;
    const bodyIndex = new Map();
    for (const e of humanBasesV3.assets) {
      bodyIndex.set(`${e.genero}|${e.formatoCorpo}|${e.animacao}|${e.direcao}|${e.quadroIndice}`, e);
    }

    // Pré-carrega sob demanda apenas os pacotes de segmentos necessários para a demo (reutilizando texturas!)
    const pacotes = {};
    for (const varName of ['base', 'giant_male', 'giant_female']) {
      pacotes[varName] = { camisa: {}, calca: {} };
      for (const [k, info] of Object.entries(cat.shirt[varName])) {
        pacotes[varName].camisa[k] = decodificarPngRealRGBA(info.caminhoFisico);
      }
      for (const [k, info] of Object.entries(cat.pants[varName])) {
        pacotes[varName].calca[k] = decodificarPngRealRGBA(info.caminhoFisico);
      }
    }

    const posFisicaEsperada = anchorService.calcularPosicaoFisica(5, 7);
    const hitboxEsperada = structuredClone(posFisicaEsperada.areaFisica);

    const modelosControlados = [
      ['male', 'normal', 'masculino', 'padrao', 'base'],
      ['female', 'normal', 'feminino', 'padrao', 'base'],
      ['male', 'giant', 'masculino', 'alongado', 'giant_male'],
      ['female', 'giant', 'feminino', 'alongado', 'giant_female']
    ];
    const dirMapa = [
      ['down', 'baixo'],
      ['up', 'cima'],
      ['left', 'esquerda'],
      ['right', 'direita']
    ];

    for (const [gEn, fEn, gPt, fSys, varName] of modelosControlados) {
      for (const [an, fi] of [['idle', 0], ['walk', 1], ['attack', 1]]) {
        for (const [dEn, dPt] of dirMapa) {
          const bodyEntry = bodyIndex.get(`${gEn}|${fEn}|${an}|${dEn}|${fi + 1}`);
          const bodyRGBA = decodificarPngRealRGBA(bodyEntry.caminhoFisico);

          const res = adapter.comporQuadroIntegrado({
            personagemId: `char_${gEn}_${fEn}`,
            rigId: 'humanoide_hd_96',
            genero: gPt,
            formatoCorpo: fSys,
            direcao: dPt,
            animacao: an,
            frameIndex: fi,
            tileX: 5,
            tileY: 7,
            bodyRGBA,
            segmentosCamisa: pacotes[varName].camisa,
            segmentosCalca: pacotes[varName].calca
          });

          expect(res.ok).toBe(true);
          expect(res.origemAncoras).toBe('CharacterRigResolver');
          expect(res.camadasAplicadas).toEqual(['body', 'bottom', 'top']);
          // Posição física e hitbox 1x1 NUNCA mudam ao alternar modelo/direção/animação!
          expect(res.posicaoFisica).toEqual(posFisicaEsperada);
          expect(res.hitbox).toEqual(hitboxEsperada);

          // Verifica pixels nítidos (zero blur semitransparente) e ausência de saltos nos pés (y <= 88)
          let maxY = -1;
          let semiBlur = 0;
          for (let y = 0; y < 96; y++) {
            for (let x = 0; x < 96; x++) {
              const a = res.data[(y * 96 + x) * 4 + 3];
              if (a === 255 && y > maxY) maxY = y;
              else if (a > 0 && a < 255) semiBlur += 1;
            }
          }
          expect(semiBlur).toBe(0);
          expect(maxY).toBeLessThanOrEqual(88);
        }
      }
    }

    // As 48 combinações respeitaram o teto de 32 entradas do cache LRU (evicção automática ativa)!
    expect(adapter.cache.obterMetricas().totalEntradas).toBe(32);

    // Repetir uma composição recente (ainda presente no cache LRU de 32 entradas) aciona HIT sem recompor!
    const fGiantEntry = bodyIndex.get('female|giant|attack|right|2');
    const bodyFG = decodificarPngRealRGBA(fGiantEntry.caminhoFisico);
    const hitCheck = adapter.comporQuadroIntegrado({
      personagemId: 'char_female_giant',
      rigId: 'humanoide_hd_96',
      genero: 'feminino',
      formatoCorpo: 'alongado',
      direcao: 'direita',
      animacao: 'attack',
      frameIndex: 1,
      tileX: 5,
      tileY: 7,
      bodyRGBA: bodyFG,
      segmentosCamisa: pacotes.giant_female.camisa,
      segmentosCalca: pacotes.giant_female.calca
    });
    expect(hitCheck.doCache).toBe(true);

    // Verifica orçamento Android (<= 24 MB) e liberação completa de recursos!
    const metricas = adapter.obterMetricas();
    expect(metricas.cacheLRU.maxBytes).toBe(24 * 1024 * 1024);
    expect(metricas.cacheLRU.bytesUsados).toBeLessThanOrEqual(24 * 1024 * 1024);
    expect(metricas.cacheHits).toBeGreaterThanOrEqual(1);

    const limpo = adapter.liberarRecursos();
    expect(limpo.entradasRemovidas).toBeGreaterThan(0);
    expect(adapter.cache.obterMetricas().totalEntradas).toBe(0);

    // Boot limpo + carregamento sob demanda + manifesto de produção protegido
    const dl = new DataLoaderService(new EventBus());
    const catBoot = await dl.carregarTodos();
    expect(catBoot.humanBasesV2Manifest).toBeUndefined();
    expect(catBoot.humanBasesV3Manifest).toBeUndefined();
    expect(partsManifest.pecas.every((p) => p.statusDisponibilidade === 'planejado' && p.caminho === null)).toBe(true);
    expect((await carregarManifestoCorposPrototipo('v3')).totalAssets).toBe(680);

    // Folhas de inspeção da Etapa 24.10.2 existem e abrem como PNG RGBA válido
    for (const rel of [
      'docs/visual_previews_etapa24_10_2/inspecao_corpos_v3_10_modelos_4dir_6anims.png',
      'docs/visual_previews_etapa24_10_2/inspecao_roupas_v2_integracao_controlada.png',
      'docs/visual_previews_etapa24_10_2/inspecao_roupas_v2_detalhes_e_9slice_stress.png'
    ]) {
      const fp = resolve(process.cwd(), rel);
      expect(existsSync(fp), `Folha ausente: ${rel}`).toBe(true);
      const info = inspecionarBufferPNG(readFileSync(fp));
      expect(info.valido).toBe(true);
      expect(info.possuiCanalAlfa).toBe(true);
    }
  });
});
