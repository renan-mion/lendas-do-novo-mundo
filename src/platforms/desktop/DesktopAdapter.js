import { DesktopStorage } from './DesktopStorage.js';

/**
 * Adaptador de execução para Windows Desktop via Electron.
 * Comunica-se exclusivamente por meio da ponte controlada (`window.desktopBridge`).
 */
export class DesktopAdapter {
  constructor(opcoes = {}) {
    this.id = 'desktop';
    this.nome = 'Windows Desktop (Electron)';
    this.bridge = opcoes.bridge || globalThis.window?.desktopBridge || null;
    this.storage = opcoes.storage || new DesktopStorage({ bridge: this.bridge, localStorage: opcoes.localStorage });
  }

  obterInfoAmbiente() {
    return {
      plataforma: 'desktop',
      sistemaOperacional: this.bridge?.plataformaSO || 'win32',
      suportaTouch: false,
      suportaTeclado: true,
      suportaMouse: true,
      offlinePronto: true,
      devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    };
  }

  obterConfiguracoesTela() {
    const w = typeof window !== 'undefined' ? window.innerWidth || 1280 : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight || 720 : 720;
    return {
      largura: w,
      altura: h,
      orientacao: 'landscape',
      safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
      escalaDprMax: 2
    };
  }

  async alternarTelaCheia(ativo) {
    if (this.bridge?.alternarTelaCheia) {
      return Boolean(await this.bridge.alternarTelaCheia(ativo));
    }
    return false;
  }

  async definirResolucaoJanela(largura, altura) {
    if (this.bridge?.definirResolucaoJanela) {
      return Boolean(await this.bridge.definirResolucaoJanela(largura, altura));
    }
    return false;
  }

  async exportarSaveArquivo(nomeArquivo, conteudoJson) {
    if (this.bridge?.exportarSaveDialogo) {
      return this.bridge.exportarSaveDialogo(nomeArquivo, conteudoJson);
    }
    return { ok: false, motivo: 'Ponte de exportação indisponível.' };
  }

  async importarSaveArquivo() {
    if (this.bridge?.importarSaveDialogo) {
      return this.bridge.importarSaveDialogo();
    }
    return { ok: false, motivo: 'Ponte de importação indisponível.' };
  }

  registrarCicloDeVida({ onPausar, onRetomar }) {
    if (typeof window === 'undefined') return () => {};
    const onBlur = () => onPausar?.('janela_inativa');
    const onFocus = () => onRetomar?.();
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }
}
