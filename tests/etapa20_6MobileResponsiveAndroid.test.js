import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import { CHAVES_CENAS } from '../src/core/SceneManager.js';
import { PlatformManager, PLATAFORMAS } from '../src/core/PlatformManager.js';
import { InputManager, COMANDOS_ENTRADA } from '../src/input/InputManager.js';
import { ResponsiveLayoutManager, PRESETS_RESOLUCAO_DEV } from '../src/ui/responsive/ResponsiveLayoutManager.js';
import { ViewportProfileResolver } from '../src/ui/responsive/ViewportProfileResolver.js';
import { CameraController } from '../src/rendering/camera/CameraController.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { GameHudController } from '../src/ui/panels/GameHudController.js';
import { criarConfigPhaser, DIMENSOES_BASE } from '../src/core/GameConfig.js';

describe('Etapa 20.6 — Otimização Responsiva da Interface e Experiência Mobile Android', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
    document.body.className = 'jogo-viewport-integrado';
    delete document.body.dataset.platform;
    delete document.body.dataset.orientation;
    delete document.body.dataset.screenCategory;
  });

  it('1. Valida todos os 7 perfis obrigatórios (Desktop 1920x1080, 1366x768; Mobile Land 2400x1080, 1920x1080, 1280x720; Mobile Port 1080x2400, 720x1280)', () => {
    const resolver = new ViewportProfileResolver();
    const pmWeb = new PlatformManager({ plataformaForcada: PLATAFORMAS.WEB });
    const bus = new EventBus();
    const layoutMgr = new ResponsiveLayoutManager(pmWeb, bus, resolver);
    layoutMgr.iniciar();

    const expectativas = [
      ['desktop_1920x1080', { compacta: false, orientacao: 'landscape', categoriaTela: 'desktop_grande' }],
      ['desktop_1366x768', { compacta: false, orientacao: 'landscape', categoriaTela: 'desktop' }],
      ['mobile_land_2400x1080', { compacta: true, orientacao: 'landscape', categoriaTela: 'mobile_landscape' }],
      ['mobile_land_1920x1080', { compacta: true, orientacao: 'landscape', categoriaTela: 'mobile_landscape' }],
      ['mobile_land_1280x720', { compacta: true, orientacao: 'landscape', categoriaTela: 'mobile_landscape' }],
      ['mobile_port_1080x2400', { compacta: true, orientacao: 'portrait', categoriaTela: 'mobile_portrait' }],
      ['mobile_port_720x1280', { compacta: true, orientacao: 'portrait', categoriaTela: 'mobile_portrait' }]
    ];

    for (const [presetId, esperado] of expectativas) {
      const perfil = layoutMgr.aplicarSimulacao(presetId);
      expect(perfil.compacta).toBe(esperado.compacta);
      expect(perfil.orientacao).toBe(esperado.orientacao);
      expect(perfil.categoriaTela).toBe(esperado.categoriaTela);

      // Alvos táteis mínimos (>= 44px) e variáveis CSS sempre preenchidas
      expect(perfil.dimensoesTouch.touchBtnPx).toBeGreaterThanOrEqual(44);
      expect(perfil.dimensoesTouch.touchBtnSecPx).toBeGreaterThanOrEqual(44);
      expect(perfil.dimensoesTouch.joystickPx).toBeGreaterThanOrEqual(88);
      expect(document.documentElement.style.getPropertyValue('--joystick-size')).toBe(
        `${perfil.dimensoesTouch.joystickPx}px`
      );
      expect(document.body.classList.contains('layout-mobile-compacto')).toBe(esperado.compacta);
      expect(document.body.classList.contains('layout-desktop')).toBe(!esperado.compacta);
    }

    // Restaurar tela real remove simulação
    layoutMgr.limparSimulacao();
    expect(layoutMgr.simulacaoAtiva).toBeNull();
    layoutMgr.destruir();
  });

  it('2. HUD do personagem compacto expansível, menu superior retrátil e Diário & Ações recolhível no mobile sem afetar Desktop', () => {
    const bus = new EventBus();
    const pmMobile = new PlatformManager({ plataformaForcada: PLATAFORMAS.MOBILE });
    const responsiveLayout = new ResponsiveLayoutManager(pmMobile, bus);
    const inputManager = new InputManager({ bus, platformManager: pmMobile });
    inputManager.iniciar();

    const playerService = new PlayerStateService(bus);
    const appMock = {
      platformManager: pmMobile,
      responsiveLayout,
      inputManager,
      playerService,
      shipService: new ShipStateService(bus),
      crewSystem: new CrewManagementSystem(bus),
      questManager: new QuestManager(bus),
      reputationSystem: new ReputationAndWorldSystem(bus),
      sceneManager: { cenaAtual: CHAVES_CENAS.EXPLORATION, irPara: vi.fn() },
      obterCenaAtiva: () => null,
      dataLoader: { cache: catalogos }
    };

    responsiveLayout.iniciar();
    const hud = new GameHudController(appMock, bus);
    hud.iniciar();

    // Simula Android Landscape 2400x1080
    responsiveLayout.aplicarSimulacao('mobile_land_2400x1080');
    expect(document.body.classList.contains('layout-mobile-landscape')).toBe(true);

    // 2a. HUD do personagem começa compacto e expande ao clicar no botão de alternância
    const cardCapitao = document.querySelector('.hud-cartao-capitao');
    const btnExpandirCapitao = document.getElementById('btn-toggle-hud-capitao');
    expect(cardCapitao.classList.contains('hud-capitao-expandido')).toBe(false);
    btnExpandirCapitao.click();
    expect(cardCapitao.classList.contains('hud-capitao-expandido')).toBe(true);
    btnExpandirCapitao.click();
    expect(cardCapitao.classList.contains('hud-capitao-expandido')).toBe(false);
    expect(document.getElementById('hud-suprimentos-mini').textContent).toContain('100%');

    // 2b. Menu superior agrupado começa recolhido e abre/fecha pelo botão ☰
    const navAcoes = document.getElementById('hud-acoes-rapidas');
    const btnMenuMobile = document.getElementById('btn-toggle-menu-hud-mobile');
    expect(navAcoes.classList.contains('menu-mobile-aberto')).toBe(false);
    btnMenuMobile.click();
    expect(navAcoes.classList.contains('menu-mobile-aberto')).toBe(true);
    btnMenuMobile.click();
    expect(navAcoes.classList.contains('menu-mobile-aberto')).toBe(false);

    // 2c. Diário & Ações começa recolhido durante exploração livre e acumula badge de notificações
    const caixaDialogo = document.getElementById('caixa-dialogo-inferior');
    expect(caixaDialogo.classList.contains('diario-mobile-recolhido')).toBe(true);
    bus.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: 'Nova descoberta!' });
    const badgeNotif = document.getElementById('badge-notif-diario');
    expect(badgeNotif.classList.contains('oculto')).toBe(false);
    expect(badgeNotif.textContent).toBe('1');

    // Abrir manualmente limpa o badge e exibe o painel
    document.getElementById('btn-toggle-diario-acoes').click();
    expect(caixaDialogo.classList.contains('diario-mobile-expandido')).toBe(true);
    expect(badgeNotif.classList.contains('oculto')).toBe(true);

    // Recolher manualmente volta ao modo limpo
    document.getElementById('btn-recolher-diario-acoes').click();
    expect(caixaDialogo.classList.contains('diario-mobile-recolhido')).toBe(true);

    // Ao abrir um diálogo/evento, expande automaticamente e oculta temporariamente controles touch
    bus.emit(EVENTOS_JOGO.DIALOGO_ABERTO, {
      dialogo: { titulo: 'Evento Teste', texto: 'Decida agora.', opcoes: [] }
    });
    expect(caixaDialogo.classList.contains('diario-mobile-expandido')).toBe(true);
    expect(inputManager.touch.modoCompacto).toBe(true);

    // Ao fechar o diálogo, recolhe automaticamente no mobile
    bus.emit(EVENTOS_JOGO.DIALOGO_FECHADO, {});
    expect(caixaDialogo.classList.contains('diario-mobile-recolhido')).toBe(true);

    // 2d. Ao alternar para Desktop 1920x1080, remove classes retráteis mobile preservando desktop intacto
    responsiveLayout.aplicarSimulacao('desktop_1920x1080');
    expect(document.body.classList.contains('layout-desktop')).toBe(true);
    expect(caixaDialogo.classList.contains('diario-mobile-recolhido')).toBe(false);
    expect(navAcoes.classList.contains('menu-mobile-aberto')).toBe(false);

    hud.mobileHud.destruir();
    hud.menuNavigator.destruir();
    inputManager.destruir();
    responsiveLayout.destruir();
  });

  it('3. Controles virtuais: joystick proporcional, ações distintas (Interagir, Atacar, Defender) e destaque contextual', () => {
    const bus = new EventBus();
    const pmMobile = new PlatformManager({ plataformaForcada: PLATAFORMAS.MOBILE });
    const input = new InputManager({ bus, platformManager: pmMobile });
    input.iniciar();

    const recebidos = [];
    input.onComando(COMANDOS_ENTRADA.INTERAGIR, (e) => recebidos.push(e.comando));
    input.onComando(COMANDOS_ENTRADA.ATACAR, (e) => recebidos.push(e.comando));
    input.onComando(COMANDOS_ENTRADA.DEFENDER, (e) => recebidos.push(e.comando));

    const btnInteragir = document.querySelector('[data-touch-cmd="interagir"]');
    const btnAtacar = document.querySelector('[data-touch-cmd="atacar"]');
    const btnDefender = document.querySelector('[data-touch-cmd="defender"]');
    expect(btnInteragir).not.toBeNull();
    expect(btnAtacar).not.toBeNull();
    expect(btnDefender).not.toBeNull();

    // Destaque contextual do botão de interação ao aproximar de uma porta
    input.touch.atualizarAlvoInteracao({ tipo: 'entrada', icone: '🚪' });
    expect(btnInteragir.classList.contains('touch-alvo-disponivel')).toBe(true);
    expect(btnInteragir.querySelector('.touch-legenda').textContent).toBe('Entrar');

    input.touch.atualizarAlvoInteracao(null);
    expect(btnInteragir.classList.contains('touch-alvo-disponivel')).toBe(false);

    // Disparo real dos 3 botões de ação
    btnInteragir.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    btnAtacar.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    btnDefender.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(recebidos).toEqual(['interagir', 'atacar', 'defender']);

    input.destruir();
  });

  it('4. Otimização de área de jogo, zoom adaptativo da câmera e integração Android Capacitor', () => {
    const cfgPhaser = criarConfigPhaser('phaser-container', [], { dprMax: 1.5 });
    expect(cfgPhaser.width).toBe(DIMENSOES_BASE.largura);
    expect(cfgPhaser.height).toBe(DIMENSOES_BASE.altura);
    expect(cfgPhaser.pixelArt).toBe(true);

    // CameraController adapta zoom suavemente para Mobile Landscape vs Portrait vs Desktop
    const camMock = {
      width: 800,
      height: 360,
      setZoom: vi.fn(),
      setRoundPixels: vi.fn(),
      setBounds: vi.fn(),
      centerOn: vi.fn(),
      startFollow: vi.fn()
    };
    const mapa = { largura: 120, altura: 120, tamanhoTile: 32, ehInterior: false };
    const camCtrl = new CameraController(camMock, mapa, { zoom: 1.5 });
    const sprite = { x: 1920, y: 1920 };
    camCtrl.configurar(sprite);

    const resolver = new ViewportProfileResolver();
    const perfilLand = resolver.resolver(PRESETS_RESOLUCAO_DEV.mobile_land_2400x1080);
    camCtrl.adaptarAoViewport(perfilLand, { modo: 'exploracao' });
    expect(camMock.setZoom).toHaveBeenLastCalledWith(perfilLand.zoomExploracao);

    const perfilPort = resolver.resolver(PRESETS_RESOLUCAO_DEV.mobile_port_720x1280);
    camCtrl.adaptarAoViewport(perfilPort, { modo: 'exploracao' });
    expect(camMock.setZoom).toHaveBeenLastCalledWith(perfilPort.zoomExploracao);
    expect(camMock.centerOn).toHaveBeenLastCalledWith(sprite.x, sprite.y);

    // Verifica AndroidManifest.xml (orientação livre landscape/portrait + adjustResize) e MainActivity imersivo
    const manifest = readFileSync(resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml'), 'utf-8');
    expect(manifest).toContain('android:screenOrientation="fullUser"');
    expect(manifest).toContain('android:windowSoftInputMode="adjustResize"');

    const mainActivity = readFileSync(
      resolve(process.cwd(), 'android/app/src/main/java/com/lendasdonovomundo/rpg/MainActivity.java'),
      'utf-8'
    );
    expect(mainActivity).toContain('WindowCompat.setDecorFitsSystemWindows');
    expect(mainActivity).toContain('BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE');

    // Verifica existência do stylesheet modular dedicado
    expect(existsSync(resolve(process.cwd(), 'src/styles/responsive.css'))).toBe(true);
  });
});
