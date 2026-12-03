import { MobileStorage } from './MobileStorage.js';
import { CapacitorPluginBridge } from './CapacitorPluginBridge.js';

/**
 * Adaptador de execução para Android via Capacitor.
 * Integra oficialmente @capacitor/app, @capacitor/status-bar, @capacitor/splash-screen,
 * @capacitor/filesystem e @capacitor/preferences.
 */
export class MobileAdapter {
  constructor(opcoes = {}) {
    this.id = 'mobile';
    this.nome = 'Android (Capacitor)';
    this.pluginBridge = opcoes.pluginBridge || new CapacitorPluginBridge(opcoes);
    this.storage = opcoes.storage || new MobileStorage({ pluginBridge: this.pluginBridge, localStorage: opcoes.localStorage });
    this.ouvintesBackButton = new Set();
  }

  obterInfoAmbiente() {
    const statusPlugins = this.pluginBridge.obterStatusPlugins();
    return {
      plataforma: 'mobile',
      plataformaNativa: statusPlugins.platform || 'android',
      pluginsDisponiveis: statusPlugins,
      suportaTouch: true,
      suportaTeclado: false,
      suportaMouse: false,
      offlinePronto: true,
      devicePixelRatio: Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    };
  }

  obterConfiguracoesTela() {
    const w = typeof window !== 'undefined' ? window.innerWidth || 800 : 800;
    const h = typeof window !== 'undefined' ? window.innerHeight || 400 : 400;
    return {
      largura: w,
      altura: h,
      orientacao: w >= h ? 'landscape' : 'portrait',
      safeArea: { top: 24, right: 16, bottom: 16, left: 16 },
      escalaDprMax: 1.5
    };
  }

  async alternarTelaCheia(ativo) {
    return this.pluginBridge.setStatusBarVisible(!ativo);
  }

  async ocultarSplashInicial() {
    return this.pluginBridge.hideSplashScreen();
  }

  registrarBotaoVoltar(callback) {
    if (typeof callback !== 'function') return () => {};
    this.ouvintesBackButton.add(callback);
    return () => this.ouvintesBackButton.delete(callback);
  }

  dispararBotaoVoltar() {
    let consumido = false;
    for (const cb of [...this.ouvintesBackButton]) {
      if (cb() === true) {
        consumido = true;
      }
    }
    return consumido;
  }

  registrarCicloDeVida({ onPausar, onRetomar }) {
    const removerNativo = this.pluginBridge.addAppListeners({
      onAppStateChange: ({ isActive }) => {
        if (!isActive) onPausar?.('app_em_segundo_plano');
        else onRetomar?.();
      },
      onBackButton: () => {
        this.dispararBotaoVoltar();
      }
    });

    let removerDoc = () => {};
    if (typeof document !== 'undefined') {
      const onVis = () => {
        if (document.hidden) onPausar?.('app_oculto');
        else onRetomar?.();
      };
      document.addEventListener('visibilitychange', onVis);
      removerDoc = () => document.removeEventListener('visibilitychange', onVis);
    }

    return () => {
      removerNativo();
      removerDoc();
    };
  }
}
