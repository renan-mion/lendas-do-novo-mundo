import { WebAdapter } from '../platforms/web/WebAdapter.js';
import { DesktopAdapter } from '../platforms/desktop/DesktopAdapter.js';
import { MobileAdapter } from '../platforms/mobile/MobileAdapter.js';
import { CapacitorPluginBridge } from '../platforms/mobile/CapacitorPluginBridge.js';

export const PLATAFORMAS = Object.freeze({
  WEB: 'web',
  DESKTOP: 'desktop',
  MOBILE: 'mobile'
});

/**
 * Gerenciador centralizado de plataforma.
 * Identifica automaticamente o ambiente (Web, Windows/Electron ou Android/Capacitor)
 * verificando explicitamente bridges e plugins nativos oficiais.
 */
export class PlatformManager {
  constructor(opcoes = {}) {
    this.capacitorBridge = opcoes.capacitorBridge || new CapacitorPluginBridge(opcoes);
    this.plataformaAtual = opcoes.plataformaForcada || this.detectarPlataforma(opcoes);
    this.adapter = opcoes.adapter || this.criarAdaptadorPara(this.plataformaAtual, opcoes);
  }

  detectarPlataforma(opcoes = {}) {
    const win = opcoes.windowObj || globalThis.window;
    const nav = opcoes.navigatorObj || globalThis.navigator;

    if (win?.desktopBridge?.ehDesktop || nav?.userAgent?.includes('Electron')) {
      return PLATAFORMAS.DESKTOP;
    }

    if (
      this.capacitorBridge.isNativePlatform() ||
      win?.Capacitor?.isNativePlatform?.() ||
      win?.Capacitor?.getPlatform?.() === 'android' ||
      nav?.userAgent?.includes('Capacitor')
    ) {
      return PLATAFORMAS.MOBILE;
    }

    return PLATAFORMAS.WEB;
  }

  criarAdaptadorPara(plataforma, opcoes = {}) {
    if (plataforma === PLATAFORMAS.DESKTOP) {
      return new DesktopAdapter(opcoes);
    }
    if (plataforma === PLATAFORMAS.MOBILE) {
      return new MobileAdapter({ ...opcoes, pluginBridge: this.capacitorBridge });
    }
    return new WebAdapter(opcoes);
  }

  getPlatform() {
    return this.plataformaAtual;
  }

  isWeb() {
    return this.plataformaAtual === PLATAFORMAS.WEB;
  }

  isDesktop() {
    return this.plataformaAtual === PLATAFORMAS.DESKTOP;
  }

  isMobile() {
    return this.plataformaAtual === PLATAFORMAS.MOBILE;
  }

  getAdapter() {
    return this.adapter;
  }

  getStorage() {
    return this.adapter.storage;
  }

  getEnvironmentInfo() {
    return this.adapter.obterInfoAmbiente();
  }

  getScreenConfig() {
    return this.adapter.obterConfiguracoesTela();
  }

  async setFullscreen(ativo) {
    return this.adapter.alternarTelaCheia(ativo);
  }

  bindLifecycle(handlers) {
    return this.adapter.registrarCicloDeVida(handlers);
  }
}

export const platformManager = new PlatformManager();
