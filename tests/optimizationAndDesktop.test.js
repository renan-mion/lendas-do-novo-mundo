import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SettingsService, CONFIG_PADRAO } from '../src/systems/settings/SettingsService.js';
import { StorageService } from '../src/services/persistence/StorageService.js';
import { MapRenderer } from '../src/world/maps/MapRenderer.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import pkg from '../package.json';

describe('Otimização, Configurações e Empacotamento Desktop (Fase 8)', () => {
  let storageMock;

  beforeEach(() => {
    const map = new Map();
    storageMock = {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k)
    };
  });

  it('deve persistir configurações de volume, escala, qualidade gráfica, controles e acionar ponte de tela cheia', async () => {
    const bus = new EventBus();
    const cfgSpy = vi.fn();
    bus.on(EVENTOS_JOGO.CONFIGURACOES_ATUALIZADAS, cfgSpy);

    const desktopBridgeMock = {
      ehDesktop: true,
      alternarTelaCheia: vi.fn().mockResolvedValue(true)
    };

    const settings = new SettingsService(bus, storageMock, desktopBridgeMock);
    expect(settings.obter()).toEqual(CONFIG_PADRAO);

    settings.atualizar({
      volumeGeral: 65,
      escalaZoom: 2,
      qualidadeGrafica: 'baixa',
      esquemaControles: 'apenas_setas',
      telaCheia: true
    });

    expect(cfgSpy).toHaveBeenCalledTimes(1);
    expect(desktopBridgeMock.alternarTelaCheia).toHaveBeenCalledWith(true);
    expect(settings.obterParametrosQualidade()).toEqual({
      particulasAtivas: false,
      iluminacaoAtiva: false,
      intervaloOndasMs: 1600
    });

    const settingsRecarregado = new SettingsService(bus, storageMock, desktopBridgeMock);
    expect(settingsRecarregado.obter().volumeGeral).toBe(65);
    expect(settingsRecarregado.obter().escalaZoom).toBe(2);
  });

  it('deve sincronizar salvamento com o sistema de arquivos do Electron via desktopBridge', async () => {
    const bus = new EventBus();
    let arquivoDisco = null;
    const desktopBridgeMock = {
      ehDesktop: true,
      gravarSaveArquivo: vi.fn(async (json) => {
        arquivoDisco = json;
        return { ok: true };
      }),
      lerSaveArquivo: vi.fn(async () => ({ ok: true, conteudo: arquivoDisco })),
      removerSaveArquivo: vi.fn(async () => {
        arquivoDisco = null;
        return { ok: true };
      })
    };

    const storage = new StorageService(bus, 'save_desktop_test', storageMock, desktopBridgeMock);
    storage.salvar({
      cenaAtual: 'ExplorationScene',
      jogador: { nome: 'Monkey D. Rael', nivel: 5 }
    });

    expect(desktopBridgeMock.gravarSaveArquivo).toHaveBeenCalledTimes(1);
    expect(arquivoDisco).toContain('Monkey D. Rael');

    // Simula limpeza do localStorage e restauração a partir do arquivo em disco
    storageMock.removeItem('save_desktop_test');
    const sincronizado = await storage.sincronizarArquivoDesktop();
    expect(sincronizado).toBe(true);
    expect(storage.carregar().jogador.nivel).toBe(5);
  });

  it('deve aplicar viewport culling ocultando sprites fora da câmera para otimizar mapas grandes', () => {
    const renderer = new MapRenderer({}, {});
    const dentro = { x: 100, y: 100, visible: true, setVisible(v) { this.visible = v; } };
    const fora = { x: 850, y: 850, visible: true, setVisible(v) { this.visible = v; } };
    renderer.objetosRenderizados = [dentro, fora];

    const cameraMock = {
      worldView: { x: 0, y: 0, right: 320, bottom: 240 }
    };

    const visiveis = renderer.atualizarCullingCamera(cameraMock);
    expect(visiveis).toBe(1);
    expect(dentro.visible).toBe(true);
    expect(fora.visible).toBe(false);
  });

  it('deve possuir configuração válida de build web e executável Windows (Electron)', () => {
    expect(pkg.version).toBe('1.0.0');
    expect(pkg.main).toBe('electron/main.js');
    expect(pkg.scripts['desktop:build']).toContain('electron-builder');
    expect(pkg.build.win.target).toEqual(expect.arrayContaining(['nsis', 'portable']));
  });
});
