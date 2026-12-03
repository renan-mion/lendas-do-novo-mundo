import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import manifestZoro from '../src/data/character/zoro_wano_extracted_manifest.json';
import relatorioZoro from '../docs/assets_audit/relatorio_extracao_etapa24_6_zoro.json';
import { inspecionarBufferPNG } from '../src/devtools/ModularCharacterAssetImporter.js';

describe('Etapa 24.6 — Integridade dos Assets Extraídos (Roronoa Zoro — Wano)', () => {
  it('1. Manifesto e relatório possuem contagens consistentes, IDs únicos e zero nomes genéricos', () => {
    expect(['24.6', '24.7']).toContain(manifestZoro.etapa);
    expect(manifestZoro.totalAssets).toBe(113);
    expect(manifestZoro.assets).toHaveLength(113);
    expect(relatorioZoro.quantidadeExtraida).toBe(113);
    expect(relatorioZoro.quantidadeAprovada).toBe(95);
    expect(relatorioZoro.quantidadePendenteRevisao).toBe(18);
    expect(relatorioZoro.quantidadeRejeitada).toBe(0);
    expect(relatorioZoro.arquivosDuplicados).toEqual([]);
    expect(relatorioZoro.arquivosComProblemasTransparencia).toEqual([]);
    expect(relatorioZoro.arquivosComDimensoesInconsistentesAnimacoes).toEqual([]);

    const ids = new Set();
    for (const item of manifestZoro.assets) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      expect(item.caminhoFisico).toMatch(/^public\/assets\/sprites\/characters\/zoro_wano\/.+\.png$/);
      expect(item.caminhoFisico).not.toMatch(/image\d+|sprite_final|asset_new/i);
      expect(['aprovado', 'corrigivel_sem_alteracao_artistica', 'revisao_manual', 'rejeitado']).toContain(item.estadoValidacao);
    }
  });

  it('2. Todos os 113 PNGs e a folha de inspeção existem no disco, abrem como PNG RGBA válido com transparência real e dimensões exatas', () => {
    const raiz = process.cwd();
    const inspPath = resolve(raiz, relatorioZoro.imagemInspecao);
    expect(existsSync(inspPath)).toBe(true);
    const inspInfo = inspecionarBufferPNG(readFileSync(inspPath));
    expect(inspInfo.valido).toBe(true);
    expect(inspInfo.possuiCanalAlfa).toBe(true);

    for (const item of manifestZoro.assets) {
      const fullPath = resolve(raiz, item.caminhoFisico);
      expect(existsSync(fullPath), `Arquivo ausente: ${item.caminhoFisico}`).toBe(true);
      const info = inspecionarBufferPNG(readFileSync(fullPath), { inflateFn: inflateSync });
      expect(info.valido, `PNG inválido: ${item.caminhoFisico}`).toBe(true);
      expect(info.colorType).toBe(6); // RGBA 8-bit
      expect(info.possuiCanalAlfa).toBe(true);
      expect(info.largura).toBe(item.dimensoes.largura);
      expect(info.altura).toBe(item.dimensoes.altura);
      expect(info.analisePixels.possuiTransparenciaReal).toBe(true);
      expect(info.analisePixels.pixelsOpacos).toBeGreaterThan(0);
    }
  });

  it('3. Animações preservam dimensões uniformes (144x144) e nenhuma peça foi marcada pronta para integração automática sem calibração', () => {
    const anims = manifestZoro.assets.filter((a) => a.categoria.startsWith('animation_'));
    expect(anims).toHaveLength(33);
    for (const a of anims) {
      expect(a.dimensoes).toEqual({ largura: 144, altura: 144 });
      expect(a.ancora.origemY).toBeCloseTo(138 / 144, 3);
    }

    // Nenhuma peça modular é promovida automaticamente sem calibração 64x64
    for (const item of manifestZoro.assets) {
      expect(item.compatibilidade.prontoParaIntegracaoAutomatica).toBe(false);
    }
  });
});
