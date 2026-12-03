import { WebStorage } from './WebStorage.js';

/**
 * Adaptador de execução para Navegadores (Web).
 */
export class WebAdapter {
  constructor(opcoes = {}) {
    this.id = 'web';
    this.nome = 'Navegador Web';
    this.storage = opcoes.storage || new WebStorage(opcoes);
  }

  obterInfoAmbiente() {
    const hasTouch =
      typeof navigator !== 'undefined' &&
      ((navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in globalThis);
    return {
      plataforma: 'web',
      suportaTouch: Boolean(hasTouch),
      suportaTeclado: true,
      suportaMouse: true,
      offlinePronto: typeof navigator !== 'undefined' ? Boolean(navigator.onLine) : true,
      devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    };
  }

  obterConfiguracoesTela() {
    const w = typeof window !== 'undefined' ? window.innerWidth || 960 : 960;
    const h = typeof window !== 'undefined' ? window.innerHeight || 540 : 540;
    return {
      largura: w,
      altura: h,
      orientacao: w >= h ? 'landscape' : 'portrait',
      safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
      escalaDprMax: 2
    };
  }

  async alternarTelaCheia(ativo) {
    if (typeof document === 'undefined') return false;
    try {
      if (ativo && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else if (!ativo && document.fullscreenElement) {
        await document.exitFullscreen?.();
      }
      return true;
    } catch {
      return false;
    }
  }

  registrarCicloDeVida({ onPausar, onRetomar }) {
    if (typeof document === 'undefined') return () => {};
    const handler = () => {
      if (document.hidden) onPausar?.('aba_oculta');
      else onRetomar?.();
    };
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }
}
