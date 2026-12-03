import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

import racialManifest from '../src/data/character/racial_library_v1_manifest.json';
import relatorio24103 from '../docs/assets_audit/relatorio_biblioteca_racial_v1_etapa24_10_3.json';
import partsManifest from '../src/data/character/character_parts_manifest.json';
import racesAppearance from '../src/data/character/races/races_appearance.json';
import humanBases249 from '../src/data/character/human_bases_manifest.json';
import humanBasesV2 from '../src/data/character/human_bases_v2_manifest.json';
import humanBasesV3 from '../src/data/character/human_bases_v3_manifest.json';
import { CharacterRigResolver } from '../src/entities/character/appearance/CharacterRigResolver.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { carregarManifestoCorposPrototipo } from '../src/devtools/HumanBodiesDevLoader.js';
import { inspecionarBufferPNG } from '../src/devtools/ModularCharacterAssetImporter.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Etapa 24.10.3 — Biblioteca Simplificada de Corpos e Características Raciais (5 Raças)', () => {
  it('1. Manifesto, estrutura das 5 raças no porte humano padrão, exclusões respeitadas e arquivos antigos preservados', () => {
    expect(racialManifest.etapa).toBe('24.10.3');
    expect(racialManifest.totalAssets).toBe(213);
    expect(racialManifest.assets).toHaveLength(213);
    expect(racialManifest.racasContempladas).toEqual(['humano', 'homem_peixe', 'habitante_do_ceu', 'mink', 'ciborgue']);
    expect(racialManifest.racasExcluidasPreservadas).toEqual(['sereiano', 'tribo_yokai']);
    expect(racialManifest.duplicadosSha256).toEqual([]);
    expect(relatorio24103.arquivosComHaze).toEqual([]);

    expect(racialManifest.resumoPorRaca).toEqual({
      humano: 136,
      homem_peixe: 16,
      habitante_do_ceu: 16,
      mink: 21,
      ciborgue: 24
    });

    // Nenhum asset gerado para Sereiano ou Tribo Yokai; definições originais dessas raças preservadas!
    expect(racialManifest.assets.some((a) => a.raca === 'sereiano' || a.raca === 'tribo_yokai')).toBe(false);
    expect(racesAppearance.racas.sereiano).toBeDefined();
    expect(racesAppearance.racas.tribo_yokai).toBeDefined();

    // Mink possui exclusivamente variação felina
    const minkAssets = racialManifest.assets.filter((a) => a.raca === 'mink');
    expect(minkAssets.every((a) => a.subtipoMink === 'felino')).toBe(true);

    // Originais e manifesto principal de produção preservados intactos
    expect(humanBases249.totalAssets).toBe(252);
    expect(humanBasesV2.totalAssets).toBe(680);
    expect(humanBasesV3.totalAssets).toBe(680);
    expect(partsManifest.pecas.every((p) => p.statusDisponibilidade === 'planejado' && p.caminho === null)).toBe(true);
  });

  it('2. Todos os 213 PNGs RGBA existem no disco, têm SHA-256 exato, transparência real sem haze, pés em y<=88 nos corpos humanos e âncoras válidas no rig humanoide_hd_96', () => {
    const raiz = process.cwd();
    const rigResolver = new CharacterRigResolver();
    expect(rigResolver.validarTodosRigs().valido).toBe(true);

    const ids = new Set();
    const hashes = new Set();

    for (const a of racialManifest.assets) {
      expect(ids.has(a.id)).toBe(false);
      ids.add(a.id);
      expect(a.disponivelParaJogo).toBe(false);
      expect(a.rigCompativel).toBe('humanoide_hd_96');
      expect(
        rigResolver.resolverAncora({ rigId: 'humanoide_hd_96', ponto: a.ancoras.pontoAncora }),
        `Âncora inválida ${a.ancoras.pontoAncora} em ${a.id}`
      ).not.toBeNull();

      const fp = resolve(raiz, a.caminhoFisico);
      expect(existsSync(fp), `Arquivo ausente: ${a.caminhoFisico}`).toBe(true);
      const buf = readFileSync(fp);
      const sha = createHash('sha256').update(buf).digest('hex');
      expect(sha).toBe(a.sha256);
      expect(hashes.has(sha)).toBe(false);
      hashes.add(sha);

      const info = inspecionarBufferPNG(buf, { inflateFn: inflateSync });
      expect(info.valido, `PNG inválido: ${a.caminhoFisico}`).toBe(true);
      expect(info.colorType).toBe(6);
      expect(info.possuiCanalAlfa).toBe(true);
      expect(info.largura).toBe(a.dimensoes.largura);
      expect(info.altura).toBe(a.dimensoes.altura);
      expect(info.analisePixels.possuiTransparenciaReal).toBe(true);
      expect(info.analisePixels.pixelsOpacos).toBeGreaterThan(0);

      if (a.raca === 'humano') {
        expect(a.dimensoes).toEqual({ largura: 96, altura: 96 });
        expect(a.areaOcupada.y + a.areaOcupada.altura - 1).toBeLessThanOrEqual(88);
      }
    }

    // Folhas de inspeção 2x existem e são PNG RGBA válidos
    for (const rel of relatorio24103.folhasInspecao) {
      const fp = resolve(raiz, rel);
      expect(existsSync(fp), `Folha ausente: ${rel}`).toBe(true);
      const info = inspecionarBufferPNG(readFileSync(fp));
      expect(info.valido).toBe(true);
      expect(info.possuiCanalAlfa).toBe(true);
    }
  });

  it('3. Boot do DataLoaderService permanece limpo e HumanBodiesDevLoader carrega racial_v1 sob demanda', async () => {
    const dl = new DataLoaderService(new EventBus());
    const catalogos = await dl.carregarTodos();
    expect(catalogos.racialLibraryV1Manifest).toBeUndefined();

    const mfSobDemanda = await carregarManifestoCorposPrototipo('racial_v1');
    expect(mfSobDemanda.totalAssets).toBe(213);
    expect(mfSobDemanda.etapa).toBe('24.10.3');
  });
});
