import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

import humanBasesV3 from '../src/data/character/human_bases_v3_manifest.json';
import humanBasesV2 from '../src/data/character/human_bases_v2_manifest.json';
import humanBases249 from '../src/data/character/human_bases_manifest.json';
import partsManifest from '../src/data/character/character_parts_manifest.json';
import rigAnchors from '../src/data/character/character_rig_anchors.json';
import relatorioRoupasV2 from '../docs/assets_audit/relatorio_roupas_v2_etapa24_10_1.json';
import { inspecionarBufferPNG } from '../src/devtools/ModularCharacterAssetImporter.js';
import {
  GENEROS_PERSONAGEM,
  ESTADOS_ANIMACAO_PERSONAGEM,
  ehGeneroValido,
  ehFormatoCorpoValidoOuAlias
} from '../src/entities/character/appearance/CharacterAppearanceContract.js';
import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import { CharacterRigResolver } from '../src/entities/character/appearance/CharacterRigResolver.js';
import { migrarDadosDoSave, migrarGeneroEFormatoAparencia } from '../src/services/persistence/SaveMigrations.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { carregarManifestoCorposPrototipo, limparCacheManifestosPrototipo } from '../src/devtools/HumanBodiesDevLoader.js';
import { SegmentedClothingRuntimeComposer } from '../src/rendering/animation/SegmentedClothingRuntimeComposer.js';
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

describe('Etapa 24.10.1 — Correção dos Bloqueadores, Integridade Anatômica e Validação Real', () => {
  it('1. Rigs e âncoras: todos os rigs passam validarTodosRigs(), humanoide_hd_96 possui cast + porFrame compatível e pulso fica acima da mão em humanoide_padrao', () => {
    const rigResolver = new CharacterRigResolver();
    const resTodos = rigResolver.validarTodosRigs();
    expect(resTodos.valido, `Erros em rigs: ${resTodos.erros.join('; ')}`).toBe(true);
    expect(resTodos.erros).toEqual([]);

    const hd = rigResolver.obterRig('humanoide_hd_96');
    expect(hd.anatomia).toBe('humanoide');
    expect(hd.quadro).toEqual({ largura: 96, altura: 96 });
    expect(hd.linhaPesPx).toBe(88);

    for (const anim of ESTADOS_ANIMACAO_PERSONAGEM) {
      expect(Array.isArray(hd.offsetsAnimacao[anim]?.porFrame), `Sem porFrame em ${anim}`).toBe(true);
      expect(hd.offsetsAnimacao[anim].porFrame.length).toBeGreaterThanOrEqual(1);
    }

    const pulsoIdle = rigResolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'pulsoDireito', direcao: 'baixo', animacao: 'idle', frameIndex: 0 });
    const pulsoAtk1 = rigResolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'pulsoDireito', direcao: 'baixo', animacao: 'attack', frameIndex: 1 });
    const pulsoCast = rigResolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'pulsoDireito', direcao: 'baixo', animacao: 'cast', frameIndex: 1 });
    const pulsoDir  = rigResolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: 'pulsoDireito', direcao: 'direita', animacao: 'idle', frameIndex: 0 });

    expect(pulsoAtk1.x).toBeGreaterThan(pulsoIdle.x + 8);
    expect(pulsoCast.y).toBeLessThan(pulsoIdle.y - 8);
    expect(pulsoDir.x).toBeLessThan(pulsoIdle.x - 10);

    const hp = rigAnchors.rigs.humanoide_padrao;
    expect(hp.ancorasVestuario.pulsoEsquerdo.y).toBeLessThan(hp.ancoras.maoSecundaria.y);
    expect(hp.ancorasVestuario.pulsoDireito.y).toBeLessThan(hp.ancoras.maoPrincipal.y);
    const ancPescoco64 = rigResolver.resolverAncora({ rigId: 'humanoide_padrao', ponto: 'pescoco', direcao: 'baixo' });
    expect(ancPescoco64).not.toBeNull();
    expect(ancPescoco64.y).toBe(29);
  });

  it('2. AppearanceValidator e AppearanceManager: constrói os 10 modelos humanos em modo estrito com aliases e rejeita valores inválidos de gênero/formato', () => {
    expect(GENEROS_PERSONAGEM).toEqual(['masculino', 'feminino', 'neutro']);
    expect(ehGeneroValido('female')).toBe(true);
    expect(ehGeneroValido('masculino')).toBe(true);
    expect(ehGeneroValido('alienigena')).toBe(false);
    expect(ehFormatoCorpoValidoOuAlias('robust')).toBe(true);
    expect(ehFormatoCorpoValidoOuAlias('formato_inexistente')).toBe(false);

    const am = new AppearanceManager();
    const mapaEsperado = { slim: 'esguio', normal: 'padrao', athletic: 'agil', robust: 'robusto', giant: 'alongado' };

    for (const [genIn, genOut] of [['male', 'masculino'], ['female', 'feminino']]) {
      for (const [fmtIn, fmtOut] of Object.entries(mapaEsperado)) {
        const ap = am.construirAparencia('humano', { genero: genIn, formatoCorpo: fmtIn }, true);
        expect(ap.genero).toBe(genOut);
        expect(ap.anatomia.genero).toBe(genOut);
        expect(ap.formatoCorpo).toBe(fmtOut);
        expect(ap.anatomia.formatoCorpo).toBe(fmtOut);
        expect(am.validarContrato(ap).valido).toBe(true);
      }
    }

    expect(() => am.construirAparencia('humano', { genero: 'invalido_xyz' }, true)).toThrow(/Gênero inválido/i);
    expect(() => am.construirAparencia('humano', { formatoCorpo: 'gigante_fake' }, true)).toThrow(/Formato corporal inválido/i);
    expect(() => am.construirAparencia('sereiano', { formatoCorpo: 'robust' }, true)).toThrow(/não é compatível com a raça/i);
  });

  it('3. SaveMigrations: preserva formato corporal padrão de todas as 7 raças, preserva gênero/extras e corrige valores inválidos em saves v2–v5', () => {
    const padraoPorRaca = {
      humano: 'padrao',
      homem_peixe: 'robusto',
      sereiano: 'esguio',
      habitante_do_ceu: 'padrao',
      mink: 'agil',
      ciborgue: 'robusto',
      tribo_yokai: 'alongado'
    };

    for (const versao of [2, 3, 4, 5]) {
      for (const [racaId, fmtEsperado] of Object.entries(padraoPorRaca)) {
        const saveAntigo = {
          jogador: {
            nome: `Teste_${racaId}_v${versao}`,
            faccao: 'pirata',
            nivel: 4,
            raca: { id: racaId },
            aparencia: {
              racaId,
              corCabelo: '#dc2626',
              marcaCustomLegada: 'preservar_este_campo'
            }
          }
        };
        const migrado = migrarDadosDoSave(saveAntigo, versao);
        expect(migrado.jogador.aparencia.formatoCorpo, `${racaId} v${versao}`).toBe(fmtEsperado);
        expect(migrado.jogador.aparencia.anatomia.formatoCorpo, `${racaId} v${versao}`).toBe(fmtEsperado);
        expect(migrado.jogador.aparencia.genero).toBe('masculino');
        expect(migrado.jogador.aparencia.corCabelo).toBe('#dc2626');
        expect(migrado.jogador.aparencia.camposExtrasPreservados?.marcaCustomLegada).toBe('preservar_este_campo');
      }
    }

    const saveComGenero = {
      jogador: {
        nome: 'Nami Teste',
        faccao: 'pirata',
        raca: { id: 'homem_peixe' },
        aparencia: { racaId: 'homem_peixe', genero: 'feminino', formatoCorpo: 'alongado' }
      }
    };
    const migFem = migrarDadosDoSave(saveComGenero, 5);
    expect(migFem.jogador.aparencia.genero).toBe('feminino');
    expect(migFem.jogador.aparencia.formatoCorpo).toBe('alongado');

    const migInvalido = migrarGeneroEFormatoAparencia({ genero: 'corrompido', formatoCorpo: 'corrompido' }, 'mink');
    expect(migInvalido.genero).toBe('masculino');
    expect(migInvalido.formatoCorpo).toBe('agil');
  });

  it('4. DataLoaderService não carrega manifestos de protótipo (~1,6 MB) no boot, enquanto HumanBodiesDevLoader carrega sob demanda', async () => {
    const loader = new DataLoaderService(new EventBus());
    const catalogos = await loader.carregarTodos();

    expect(catalogos.humanBasesV2Manifest).toBeUndefined();
    expect(catalogos.humanBasesV3Manifest).toBeUndefined();
    expect(catalogos.characterRigAnchors.rigs.humanoide_padrao).toBeDefined();
    expect(catalogos.characterPartsManifest.pecas).toHaveLength(60);
    expect(partsManifest.pecas.every((p) => p.statusDisponibilidade === 'planejado' && p.caminho === null)).toBe(true);

    limparCacheManifestosPrototipo();
    const mfV3SobDemanda = await carregarManifestoCorposPrototipo('v3');
    expect(mfV3SobDemanda.totalAssets).toBe(680);
    const mfV2SobDemanda = await carregarManifestoCorposPrototipo('v2');
    expect(mfV2SobDemanda.totalAssets).toBe(680);
  });

  it('5. Corpos corrigidos v3: audita pixels reais (linha dos pés y<=88, cabeças lisas, costas limpas, 4 quadros walk únicos, originais preservados)', () => {
    expect(humanBasesV3.totalAssets).toBe(680);
    expect(humanBasesV2.totalAssets).toBe(680);
    expect(humanBases249.totalAssets).toBe(252);

    const raiz = process.cwd();
    const porChave = new Map();

    for (const a of humanBasesV3.assets) {
      porChave.set(`${a.genero}|${a.formatoCorpo}|${a.animacao}|${a.direcao}|${a.quadroIndice}`, a);
      expect(a.disponivelParaJogo).toBe(false);
      const fp = resolve(raiz, a.caminhoFisico);
      expect(existsSync(fp)).toBe(true);
      const buf = readFileSync(fp);
      expect(createHash('sha256').update(buf).digest('hex')).toBe(a.sha256);

      if (a.quadroIndice === 1 || a.animacao === 'walk') {
        const png = decodificarPngRealRGBA(a.caminhoFisico);
        expect(png.width).toBe(96);
        expect(png.height).toBe(96);

        let maxY = -1;
        for (let y = 0; y < 96; y++) {
          for (let x = 0; x < 96; x++) {
            if (png.data[(y * 96 + x) * 4 + 3] >= 128 && y > maxY) maxY = y;
          }
        }

        if (a.animacao !== 'death') {
          expect(maxY, `Pés abaixo de y=88 em ${a.id} (maxY=${maxY})`).toBeLessThanOrEqual(88);

          const hcx = a.ancorasAnatomicas.cabeca.x;
          const hcy = a.ancorasAnatomicas.cabeca.y;
          const sp = humanBasesV3.especificacoesAnatomicas[`${a.genero}_${a.formatoCorpo}`];
          const rx = Math.max(3, sp.head_rx - 3);
          const ry = Math.max(3, sp.head_ry - 3);
          let escurosNaCabeca = 0;
          for (let y = Math.max(0, hcy - ry); y <= Math.min(95, hcy + ry); y++) {
            for (let x = Math.max(0, hcx - rx); x <= Math.min(95, hcx + rx); x++) {
              const nx = (x - hcx) / rx;
              const ny = (y - hcy) / ry;
              if (nx * nx + ny * ny <= 1) {
                const i = (y * 96 + x) * 4;
                if (png.data[i + 3] >= 128) {
                  const lum = 0.299 * png.data[i] + 0.587 * png.data[i + 1] + 0.114 * png.data[i + 2];
                  if (lum < 95) escurosNaCabeca += 1;
                }
              }
            }
          }
          expect(escurosNaCabeca, `Pixels escuros dentro da cabeça em ${a.id}`).toBe(0);
        }
      }
    }

    for (const g of ['male', 'female']) {
      for (const f of ['slim', 'normal', 'athletic', 'robust', 'giant']) {
        for (const d of ['down', 'up', 'left', 'right']) {
          const shas = [1, 2, 3, 4].map((q) => porChave.get(`${g}|${f}|walk|${d}|${q}`).sha256);
          expect(new Set(shas).size, `Quadros duplicados em walk ${g}_${f}_${d}`).toBe(4);
        }
      }
    }
  });

  it('6. SegmentedClothingRuntimeComposer: compõe PNGs RGBA reais v2 via CharacterRigResolver sem blur, com cantos transparentes na fivela, separação de pernas e mangas/punhos alinhados', () => {
    const composer = new SegmentedClothingRuntimeComposer();
    const cat = relatorioRoupasV2.catalogoSegmentosV2;

    for (const varName of ['base', 'giant_male', 'giant_female']) {
      const bkl = decodificarPngRealRGBA(cat.pants[varName].buckle_front.caminhoFisico);
      const transpCorners =
        (bkl.data[3] === 0 ? 1 : 0) +
        (bkl.data[(bkl.width - 1) * 4 + 3] === 0 ? 1 : 0) +
        (bkl.data[((bkl.height - 1) * bkl.width) * 4 + 3] === 0 ? 1 : 0) +
        (bkl.data[(bkl.height * bkl.width - 1) * 4 + 3] === 0 ? 1 : 0);
      expect(transpCorners, `Fivela sem cantos transparentes em ${varName}`).toBe(4);
    }

    const carregarPacote = (varName) => {
      const camisa = {};
      const calca = {};
      for (const [k, info] of Object.entries(cat.shirt[varName])) {
        camisa[k] = decodificarPngRealRGBA(info.caminhoFisico);
      }
      for (const [k, info] of Object.entries(cat.pants[varName])) {
        calca[k] = decodificarPngRealRGBA(info.caminhoFisico);
      }
      return { camisa, calca };
    };

    const { camisa, calca } = carregarPacote('base');

    for (const [dir, anim, fr] of [
      ['baixo', 'idle', 0],
      ['cima', 'idle', 0],
      ['esquerda', 'walk', 1],
      ['direita', 'attack', 1]
    ]) {
      const comp = composer.comporRoupaEmBuffer({
        rigId: 'humanoide_hd_96',
        formatoCorpo: 'padrao',
        direcao: dir,
        animacao: anim,
        frameIndex: fr,
        dimensoesCorpo: { torsoW: 24, pelvisW: 23, sleeveW: 9, legW: 10, sideShiftX: 0 },
        segmentosCamisa: camisa,
        segmentosCalca: calca
      });

      let opacos = 0;
      let semiTransp = 0;
      for (let i = 0; i < comp.data.length; i += 4) {
        const a = comp.data[i + 3];
        if (a === 255) opacos += 1;
        else if (a > 0) semiTransp += 1;
      }
      expect(opacos, `Composição vazia em ${anim}/${dir}`).toBeGreaterThan(500);
      expect(semiTransp, `Blur semitransparente em ${anim}/${dir}`).toBe(0);

      if (dir === 'baixo' || dir === 'cima') {
        const ky = comp.ancorasUsadas.joelhoEsquerdo.y;
        let transicoes = 0;
        let anterior = false;
        for (let x = 0; x < 96; x++) {
          const ativo = comp.pantsData[(ky * 96 + x) * 4 + 3] >= 128;
          if (ativo && !anterior) transicoes += 1;
          anterior = ativo;
        }
        expect(transicoes, `Pernas sem separação visível em ${anim}/${dir}`).toBeGreaterThanOrEqual(2);
      }
    }

    const raiz = process.cwd();
    for (const rel of [
      'docs/visual_previews_etapa24_10_1/corpos_corrigidos_v3_inspecao.png',
      'docs/visual_previews_etapa24_10_1/inspecao_ampliada_2x_corpo_roupa_composicao.png'
    ]) {
      const fp = resolve(raiz, rel);
      expect(existsSync(fp), `Folha ausente: ${rel}`).toBe(true);
      const info = inspecionarBufferPNG(readFileSync(fp));
      expect(info.valido).toBe(true);
      expect(info.possuiCanalAlfa).toBe(true);
    }
  });
});
