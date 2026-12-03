import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PlatformManager, PLATAFORMAS } from '../src/core/PlatformManager.js';
import { StateManager } from '../src/core/StateManager.js';
import { SaveManager } from '../src/persistence/SaveManager.js';
import { InputManager, COMANDOS_ENTRADA } from '../src/input/InputManager.js';
import { ResponsiveLayoutManager } from '../src/ui/responsive/ResponsiveLayoutManager.js';
import { EventBus } from '../src/core/EventBus.js';
import pkg from '../package.json';
import capConfig from '../capacitor.config.js';

function criarMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

describe('Arquitetura Multiplataforma — Web, Windows (Electron) e Android (Capacitor)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    delete document.body.dataset.platform;
    delete document.body.dataset.orientation;
    document.body.className = '';
  });

  it('1. PlatformManager detecta automaticamente Web, Windows (Electron) e Android (Capacitor)', () => {
    const pmWeb = new PlatformManager({ windowObj: {}, navigatorObj: { userAgent: 'Mozilla/5.0' } });
    expect(pmWeb.getPlatform()).toBe(PLATAFORMAS.WEB);
    expect(pmWeb.isWeb()).toBe(true);

    const pmDesktop = new PlatformManager({
      windowObj: { desktopBridge: { ehDesktop: true, plataformaSO: 'win32' } },
      navigatorObj: { userAgent: 'Electron/33.2.0' }
    });
    expect(pmDesktop.getPlatform()).toBe(PLATAFORMAS.DESKTOP);
    expect(pmDesktop.isDesktop()).toBe(true);
    expect(pmDesktop.getEnvironmentInfo().offlinePronto).toBe(true);

    const pmMobile = new PlatformManager({
      windowObj: { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } },
      navigatorObj: { userAgent: 'Linux; Android 14' }
    });
    expect(pmMobile.getPlatform()).toBe(PLATAFORMAS.MOBILE);
    expect(pmMobile.isMobile()).toBe(true);
    expect(pmMobile.getEnvironmentInfo().suportaTouch).toBe(true);
  });

  it('2. SaveManager: múltiplos slots, autosave, backup, detecção de corrupção e portabilidade cross-platform', async () => {
    const bus = new EventBus();
    const localMockWin = criarMemoryStorage();
    const pmWin = new PlatformManager({
      plataformaForcada: PLATAFORMAS.DESKTOP,
      localStorage: localMockWin
    });
    const saveWin = new SaveManager({ bus, platformManager: pmWin });

    // Salva partida no Slot 1 (Windows)
    await saveWin.salvarSlot('slot_1', {
      cenaAtual: 'ExplorationScene',
      jogador: { nome: 'Monkey D. Rael', nivel: 4, berries: 9800 }
    });

    // Salva versão atualizada no Slot 1 (gera backup automático da versão anterior)
    await saveWin.salvarSlot('slot_1', {
      cenaAtual: 'NavigationScene',
      jogador: { nome: 'Monkey D. Rael', nivel: 5, berries: 15000 }
    });

    // Simula corrupção no arquivo principal do Slot 1
    localMockWin.setItem('lendas_novo_mundo_slot_slot_1', '{json_corrompido_invalido');
    const recuperado = await saveWin.carregarSlot('slot_1');
    expect(recuperado.ok).toBe(true);
    expect(recuperado.recuperadoDeBackup).toBe(true);
    expect(recuperado.dados.jogador.nivel).toBe(4);

    // Exporta partida do Windows e importa no Android
    const exportado = await saveWin.exportarPartida('slot_1');
    expect(exportado.ok).toBe(true);
    expect(exportado.conteudoJson).toContain('"plataformaOrigem": "desktop"');

    const localMockAndroid = criarMemoryStorage();
    const pmAndroid = new PlatformManager({
      plataformaForcada: PLATAFORMAS.MOBILE,
      localStorage: localMockAndroid
    });
    const saveAndroid = new SaveManager({ bus, platformManager: pmAndroid });

    const importado = await saveAndroid.importarPartida(exportado.conteudoJson, 'slot_2');
    expect(importado.ok).toBe(true);
    expect(importado.plataformaOrigem).toBe('desktop');

    const carregadoAndroid = await saveAndroid.carregarSlot('slot_2');
    expect(carregadoAndroid.ok).toBe(true);
    expect(carregadoAndroid.dados.jogador.nome).toBe('Monkey D. Rael');
    expect(carregadoAndroid.dados.jogador.berries).toBe(9800);

    // Autosave independente
    await saveAndroid.salvarAutomatico({
      cenaAtual: 'ExplorationScene',
      jogador: { nome: 'Autosave Pirata', nivel: 2 }
    });
    const autoLoad = await saveAndroid.carregarSlot('autosave');
    expect(autoLoad.ok).toBe(true);
    expect(autoLoad.dados.jogador.nome).toBe('Autosave Pirata');
  });

  it('3. InputManager abstrai Teclado (WASD/Setas/Atalhos), Mouse e Joystick Virtual Touch', () => {
    const bus = new EventBus();
    const pmMobile = new PlatformManager({ plataformaForcada: PLATAFORMAS.MOBILE });
    const input = new InputManager({ bus, platformManager: pmMobile });
    input.iniciar();

    const comandos = [];
    input.onComando(COMANDOS_ENTRADA.MOVER, (e) => comandos.push(e));
    input.onComando(COMANDOS_ENTRADA.INTERAGIR, (e) => comandos.push(e));
    input.onComando(COMANDOS_ENTRADA.ATACAR, (e) => comandos.push(e));

    // Joystick virtual touch visível no mobile
    expect(input.touch.visivel).toBe(true);
    input.touch.iniciarJoystick(100, 100);
    input.touch.moverJoystick(140, 100); // Direita
    expect(input.obterDirecaoMovimento()).toBe('direita');
    input.touch.soltarJoystick();
    expect(input.obterDirecaoMovimento()).toBeNull();

    // Teclado desktop/web
    input.keyboard.handleKeyDown({ code: 'KeyW', repeat: false });
    expect(input.obterDirecaoMovimento()).toBe('cima');
    input.keyboard.handleKeyUp({ code: 'KeyW' });
    expect(input.obterDirecaoMovimento()).toBeNull();

    input.keyboard.handleKeyDown({ code: 'KeyE', repeat: false });
    input.keyboard.handleKeyDown({ code: 'KeyF', repeat: false });
    expect(comandos.some((c) => c.comando === 'interagir')).toBe(true);
    expect(comandos.some((c) => c.comando === 'atacar')).toBe(true);

    input.destruir();
  });

  it('4. Responsividade, ciclo de vida (pausa/retomada) e botão Voltar do Android', () => {
    const bus = new EventBus();
    const stateMgr = new StateManager(bus);
    const pmMobile = new PlatformManager({ plataformaForcada: PLATAFORMAS.MOBILE });
    const responsive = new ResponsiveLayoutManager(pmMobile, bus);
    responsive.iniciar();

    expect(document.body.dataset.platform).toBe('mobile');
    expect(document.body.classList.contains('layout-mobile-compacto')).toBe(true);

    // Ciclo de vida: suspensão e retomada
    expect(stateMgr.pausar('app_em_segundo_plano')).toBe(true);
    expect(stateMgr.obterEstado().pausado).toBe(true);
    expect(stateMgr.retomar()).toBe(true);
    expect(stateMgr.obterEstado().pausado).toBe(false);

    // Botão voltar do Android
    const backSpy = vi.fn(() => true);
    pmMobile.adapter.registrarBotaoVoltar(backSpy);
    expect(pmMobile.adapter.dispararBotaoVoltar()).toBe(true);
    expect(backSpy).toHaveBeenCalledTimes(1);

    responsive.destruir();
  });

  it('5. Configurações de empacotamento Electron (Windows) e Capacitor (Android) íntegras', () => {
    expect(existsSync(resolve(process.cwd(), 'electron/main.js'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'electron/preload.js'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'electron-builder.yml'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'capacitor.config.js'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'public/icons/icon-512.png'))).toBe(true);

    const electronMain = readFileSync(resolve(process.cwd(), 'electron/main.js'), 'utf-8');
    expect(electronMain).toContain('contextIsolation: true');
    expect(electronMain).toContain('nodeIntegration: false');

    expect(capConfig.appId).toBe('com.lendasdonovomundo.rpg');
    expect(capConfig.appName).toBe('Lendas do Novo Mundo');
    expect(capConfig.webDir).toBe('dist');

    expect(pkg.scripts.dev).toBeDefined();
    expect(pkg.scripts.build).toBeDefined();
    expect(pkg.scripts.preview).toBeDefined();
    expect(pkg.scripts.desktop).toBeDefined();
    expect(pkg.scripts['desktop:build']).toBeDefined();
    expect(pkg.scripts['mobile:sync']).toBeDefined();
    expect(pkg.scripts['mobile:android']).toBeDefined();
    expect(pkg.scripts['mobile:build']).toBeDefined();
  });
});
