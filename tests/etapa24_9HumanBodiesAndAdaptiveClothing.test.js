import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

import humanBasesManifest from '../src/data/character/human_bases_manifest.json';
import relatorioCorpos from '../docs/assets_audit/relatorio_extracao_corpos_etapa24_9.json';
import relatorioPrototipo from '../docs/assets_audit/relatorio_prototipo_roupas_adaptaveis_etapa24_9.json';
import partsManifest from '../src/data/character/character_parts_manifest.json';
import rigAnchors from '../src/data/character/character_rig_anchors.json';
import { inspecionarBufferPNG } from '../src/devtools/ModularCharacterAssetImporter.js';
import { HumanBodyAnatomyAnalyzer } from '../src/devtools/HumanBodyAnatomyAnalyzer.js';

describe('Etapa 24.9 — Corpos Humanos Extraídos e Auditoria de Roupas Adaptáveis', () => {
  it('1. Manifesto, IDs únicos, ausência de duplicados e integridade de metadados dos 252 corpos', () => {
    expect(humanBasesManifest.etapa).toBe('24.9');
    expect(humanBasesManifest.totalModelosCorporais).toBe(10);
    expect(humanBasesManifest.totalAssets).toBe(252);
    expect(humanBasesManifest.assets).toHaveLength(252);
    expect(relatorioCorpos.quantidadeQuadrosExtraidos).toBe(252);
    expect(relatorioCorpos.arquivosDuplicados).toEqual([]);
    expect(relatorioCorpos.arquivosComProblemasTransparencia).toEqual([]);

    const analyzer = new HumanBodyAnatomyAnalyzer();
    const val = analyzer.validarIntegridadeManifesto();
    expect(val.valido).toBe(true);
    expect(val.erros).toEqual([]);
    expect(val.totalModelos).toBe(10);

    // Manifesto principal de produção permanece intacto (zero promoção prematura!)
    expect(partsManifest.pecas.every((p) => p.statusDisponibilidade === 'planejado' && p.caminho === null)).toBe(true);

    // Nenhum asset incompleto/não calibrado está marcado como disponivelParaJogo
    for (const a of humanBasesManifest.assets) {
      expect(a.compatibilidadeModular.disponivelParaJogo).toBe(false);
      expect(rigAnchors.rigs[a.rigCompativel]).toBeDefined();
    }
  });

  it('2. Todos os 252 PNGs existem no disco, abrem como RGBA válido com transparência real, dimensões coerentes e hash SHA-256 exato', () => {
    const raiz = process.cwd();
    const hashesVistos = new Set();

    for (const item of humanBasesManifest.assets) {
      const fullPath = resolve(raiz, item.caminhoFisico);
      expect(existsSync(fullPath), `Arquivo ausente: ${item.caminhoFisico}`).toBe(true);

      const buf = readFileSync(fullPath);
      const sha = createHash('sha256').update(buf).digest('hex');
      expect(sha).toBe(item.sha256);
      expect(hashesVistos.has(sha)).toBe(false);
      hashesVistos.add(sha);

      const info = inspecionarBufferPNG(buf, { inflateFn: inflateSync });
      expect(info.valido, `PNG inválido: ${item.caminhoFisico}`).toBe(true);
      expect(info.colorType).toBe(6); // RGBA 8-bit
      expect(info.possuiCanalAlfa).toBe(true);
      expect(info.largura).toBe(item.dimensoes.largura);
      expect(info.altura).toBe(item.dimensoes.altura);
      expect(info.analisePixels.possuiTransparenciaReal).toBe(true);
      expect(info.analisePixels.pixelsOpacos).toBeGreaterThan(100);

      // Validade das âncoras dentro dos limites da imagem
      for (const [nomeAnc, coord] of Object.entries(item.ancorasIdentificadas)) {
        expect(coord.x, `Âncora ${nomeAnc}.x fora em ${item.id}`).toBeGreaterThanOrEqual(0);
        expect(coord.x, `Âncora ${nomeAnc}.x fora em ${item.id}`).toBeLessThanOrEqual(info.largura);
        expect(coord.y, `Âncora ${nomeAnc}.y fora em ${item.id}`).toBeGreaterThanOrEqual(0);
        expect(coord.y, `Âncora ${nomeAnc}.y fora em ${item.id}`).toBeLessThanOrEqual(info.altura);
      }
    }

    // Folhas de inspeção existem e são PNG RGBA válidos
    for (const relImg of [relatorioCorpos.imagemInspecao, relatorioPrototipo.imagemComparacao]) {
      const pImg = resolve(raiz, relImg);
      expect(existsSync(pImg), `Folha ausente: ${relImg}`).toBe(true);
      const infoImg = inspecionarBufferPNG(readFileSync(pImg));
      expect(infoImg.valido).toBe(true);
      expect(infoImg.possuiCanalAlfa).toBe(true);
    }
  });

  it('3. Auditoria de âncoras e evidências quantitativas do protótipo de roupas adaptáveis (Estratégia D > B/C)', () => {
    const analyzer = new HumanBodyAnatomyAnalyzer();
    const lacunas = analyzer.auditarLacunasAncoras('humanoide_padrao');
    expect(lacunas.ancorasAtuaisSuficientes).toBe(false);
    expect(lacunas.ausentesNoRigAtual).toEqual(expect.arrayContaining(['pescoco', 'centroTorax', 'cintura', 'joelhos']));

    // Evidência quantitativa do protótipo:
    // Estratégia B (Malha/Bilinear) introduz blur/cores extras; Estratégia D (Híbrido) mantém 0 blur e maior cobertura!
    const res = relatorioPrototipo.resumoPorEstrategia;
    expect(res.B.todosPixelArtNitida).toBe(false);
    expect(res.B.mediaCoresBorradas).toBeGreaterThan(50);
    expect(res.D.todosPixelArtNitida).toBe(true);
    expect(res.D.mediaCoresBorradas).toBe(0);
    expect(res.D.vazamentoMedioPct).toBe(0);
    expect(res.D.coberturaMediaPct).toBeGreaterThan(res.C.coberturaMediaPct);
  });
});
