import { describe, it, expect, beforeEach, vi } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assetManifest from '../src/data/assets/asset_manifest.json';
import { AssetPathResolver } from '../src/rendering/assets/AssetPathResolver.js';
import { AssetRegistry } from '../src/rendering/assets/AssetRegistry.js';
import { AssetManifestValidator } from '../src/rendering/assets/AssetManifestValidator.js';
import { AssetManager } from '../src/rendering/assets/AssetManager.js';
import { AssetGalleryController } from '../src/ui/dev/AssetGalleryController.js';

const SETE_PNGS_CORRIGIDOS = [
  'house_blue_roof_01',
  'wall_stone_block_01',
  'shop_awning_01',
  'grass_plain_01',
  'bush_leafy_large_01',
  'boat_rowboat_01',
  'dock_wood_01'
];

const QUATRO_REVISAO_RESTANTE = [
  'palm_tree_01',
  'rock_with_bush_01',
  'wall_stone_block_01',
  'hay_bale_01'
];

function listarArquivosPublicAssets(dirBase) {
  const encontrados = [];
  function caminhar(atual) {
    for (const nome of readdirSync(atual)) {
      if (nome === '.gitkeep' || nome === 'README.md') continue;
      const full = join(atual, nome);
      if (statSync(full).isDirectory()) {
        caminhar(full);
      } else {
        encontrados.push(relative(resolve(process.cwd(), 'public'), full).replace(/\\/g, '/'));
      }
    }
  }
  caminhar(dirBase);
  return encontrados;
}

function lerHeaderPng(caminhoAbsoluto) {
  const buf = readFileSync(caminhoAbsoluto);
  const assinaturaValida =
    buf.length >= 26 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47;
  return {
    assinaturaValida,
    largura: buf.readUInt32BE(16),
    altura: buf.readUInt32BE(20),
    colorType: buf[25],
    possuiAlpha: buf[25] === 6 || buf[25] === 4 || buf.includes(Buffer.from('tRNS')),
    sha256: createHash('sha256').update(buf).digest('hex')
  };
}

describe('Etapa 22.3 — Auditoria Visual, Correção dos Assets e Validação Reproduzível', () => {
  const pathResolver = new AssetPathResolver();
  const validator = new AssetManifestValidator(pathResolver);
  const registry = new AssetRegistry(pathResolver);
  registry.carregarManifesto(assetManifest);
  const biblioteca = registry.listarPorBiblioteca('lendas-assets-v1');

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Validação reproduzível completa: 0 arquivos não registrados, 0 definitivos ausentes, 0 duplicações e 0 caminhos inválidos', () => {
    const relatorio = validator.auditarIntegridadeCompleta(registry, {
      existeArquivoFn: (caminhoFisico) => existsSync(resolve(process.cwd(), caminhoFisico)),
      listarArquivosPublicFn: () => listarArquivosPublicAssets(resolve(process.cwd(), 'public/assets'))
    });

    expect(relatorio.integro).toBe(true);
    expect(relatorio.totalRegistrados).toBe(153);
    expect(relatorio.caminhosDuplicados).toEqual([]);
    expect(relatorio.caminhosInconsistentes).toEqual([]);
    expect(relatorio.extensoesIncorretas).toEqual([]);
    expect(relatorio.dimensoesInvalidas).toEqual([]);
    expect(relatorio.arquivosDefinitivosAusentes).toEqual([]);
    expect(relatorio.arquivosNaoRegistrados).toEqual([]);
    // Os 32 registros anteriores da Etapa 22.1 continuam preservados como pendentes/placeholder
    expect(relatorio.arquivosPendentesAusentes).toHaveLength(32);
  });

  it('2. Todos os 7 PNGs corrigidos têm dimensões atualizadas, transparência RGBA, backup original rastreável e SHA-256 conferido', () => {
    for (const id of SETE_PNGS_CORRIGIDOS) {
      const reg = registry.obter(id);
      expect(reg, `Asset ausente no manifesto: ${id}`).not.toBeNull();
      expect(reg.auditoria?.etapa).toBe('22.3');
      expect(['corrigido', 'corrigido_com_observacao']).toContain(reg.auditoria?.status);
      expect(reg.auditoria?.arquivoOriginalBackup).toBeTruthy();

      const caminhoAtual = resolve(process.cwd(), pathResolver.resolverCaminhoFisicoPublic(reg.caminho));
      const caminhoBackup = resolve(process.cwd(), reg.auditoria.arquivoOriginalBackup);
      expect(existsSync(caminhoAtual)).toBe(true);
      expect(existsSync(caminhoBackup)).toBe(true);

      const pngAtual = lerHeaderPng(caminhoAtual);
      const pngOrig = lerHeaderPng(caminhoBackup);

      expect(pngAtual.assinaturaValida).toBe(true);
      expect(pngAtual.possuiAlpha).toBe(true);
      expect(pngAtual.largura).toBe(reg.dimensoes.largura);
      expect(pngAtual.altura).toBe(reg.dimensoes.altura);
      expect(pngAtual.sha256).toBe(reg.auditoria.sha256Corrigido);
      expect(pngOrig.sha256).toBe(reg.auditoria.sha256Original);
      expect(pngAtual.sha256).not.toBe(pngOrig.sha256);
    }

    // Dimensões esperadas pós-correção de enquadramento e remoção de halo/água
    expect(registry.obter('house_blue_roof_01').dimensoes).toMatchObject({ largura: 307, altura: 308 });
    expect(registry.obter('wall_stone_block_01').dimensoes).toMatchObject({ largura: 144, altura: 95 });
    expect(registry.obter('shop_awning_01').dimensoes).toMatchObject({ largura: 181, altura: 256 });
    expect(registry.obter('boat_rowboat_01').dimensoes).toMatchObject({ largura: 198, altura: 106 });
    expect(registry.obter('dock_wood_01').dimensoes).toMatchObject({ largura: 262, altura: 141 });
  });

  it('3. Integridade de metadados, colisões multi-tile, escalaGridBase32 e ausência de duplicatas binárias entre os 121 PNGs', () => {
    const hashes = new Set();
    for (const reg of biblioteca) {
      const caminhoAtual = resolve(process.cwd(), pathResolver.resolverCaminhoFisicoPublic(reg.caminho));
      const png = lerHeaderPng(caminhoAtual);
      expect(png.assinaturaValida).toBe(true);
      expect(png.possuiAlpha).toBe(true);
      expect(png.largura).toBe(reg.dimensoes.largura);
      expect(png.altura).toBe(reg.dimensoes.altura);
      expect(reg.escalaGridBase32).toBe(0.286);
      expect(reg.auditoria?.etapa).toBe('22.3');
      hashes.add(png.sha256);
    }
    // Zero arquivos binários duplicados entre os 121 PNGs
    expect(hashes.size).toBe(121);

    // Colisões multi-tile revisadas e coerentes
    expect(registry.obter('fence_wood_long_01').colisao).toMatchObject({ solido: true, larguraTiles: 2, alturaTiles: 1 });
    expect(registry.obter('wall_stone_long_01').colisao).toMatchObject({ solido: true, larguraTiles: 2, alturaTiles: 1 });
    expect(registry.obter('dock_wood_01').colisao).toMatchObject({ solido: false, larguraTiles: 2, alturaTiles: 1 });
    expect(registry.obter('boat_rowboat_01').colisao).toMatchObject({ solido: true, larguraTiles: 2, alturaTiles: 1 });
    expect(registry.obter('gate_wood_arch_01').colisao).toMatchObject({ solido: false, larguraTiles: 2, alturaTiles: 1 });
    expect(registry.obter('statue_stone_01').colisao).toMatchObject({ solido: true, larguraTiles: 1, alturaTiles: 1 });

    // Revisão manual restante exata (4 itens artísticos preservados sem reconstrução artificial)
    const revIds = registry.listarParaRevisaoManual('lendas-assets-v1').map((r) => r.id).sort();
    expect(revIds).toEqual([...QUATRO_REVISAO_RESTANTE].sort());
  });

  it('4. Galeria de Assets exibe todas as 6 categorias, badges de auditoria, filtro de corrigidos e detalhes no inspetor', () => {
    const devManagerMock = {
      ativo: true,
      estaPermitido: () => true,
      alternarModo: vi.fn(),
      app: {
        dataLoader: { cache: { assetManifest } },
        platformManager: { isMobile: () => false, isDesktop: () => false }
      }
    };

    const galeria = new AssetGalleryController(devManagerMock);
    galeria.iniciar();

    const container = document.getElementById('conteudo-dev-mode');
    galeria.renderizarEm(container, { modoAmplo: false });

    // 6 categorias da barra de filtro + 'todas' = 7 botões de categoria
    expect(container.querySelectorAll('[data-gal-cat]').length).toBe(7);
    expect(container.querySelectorAll('.galeria-card').length).toBe(121);

    // Filtro de corrigidos na Etapa 22.3 funciona (7 PNGs + 8 apenas metadados = 15 corrigidos totais)
    container.querySelector('[data-gal-toggle-corrigidos]')?.click();
    const qtdCorrigidos = container.querySelectorAll('.galeria-card').length;
    expect(qtdCorrigidos).toBe(15);

    // Selecionar house_blue_roof_01 exibe detalhes de auditoria e backup no inspetor
    container.querySelector('[data-gal-select="house_blue_roof_01"]')?.click();
    expect(container.textContent).toContain('307 × 308 px');
    expect(container.textContent).toContain('Antes: 308×309 px');
    expect(container.textContent).toContain('docs/assets_audit/originals/house_blue_roof_01.png');
  });

  it('5. AssetManager carrega normalmente os assets auditados e preserva resumo de auditoria no AssetRegistry', async () => {
    const texturas = new Set();
    const listeners = { loaderror: [], complete: [] };
    const fila = [];
    const sceneMock = {
      textures: { exists: (k) => texturas.has(k), addCanvas: (k) => texturas.add(k) },
      anims: { exists: () => false, create: () => {} },
      load: {
        image: vi.fn((k) => fila.push(k)),
        spritesheet: vi.fn((k) => fila.push(k)),
        on: (ev, fn) => listeners[ev]?.push(fn),
        once: (ev, fn) => listeners[ev]?.push(fn),
        off: (ev, fn) => {
          if (listeners[ev]) listeners[ev] = listeners[ev].filter((f) => f !== fn);
        },
        start: () => {
          for (const k of fila.splice(0, fila.length)) texturas.add(k);
          for (const fn of listeners.complete.splice(0, listeners.complete.length)) fn();
        }
      }
    };

    const manager = new AssetManager(sceneMock);
    manager.registrarManifesto(assetManifest);
    await manager.carregarPorIds(SETE_PNGS_CORRIGIDOS);

    for (const id of SETE_PNGS_CORRIGIDOS) {
      expect(manager.ehAssetDefinitivo(id)).toBe(true);
    }

    const resumoAud = manager.registry.obterResumoAuditoria('lendas-assets-v1');
    expect(resumoAud.total).toBe(121);
    expect(resumoAud.corrigido + resumoAud.corrigido_com_observacao).toBe(7);
  });
});
