import { EVENTOS_JOGO } from '../../core/EventBus.js';

export const CHAVE_CONFIG_USUARIO = 'lendas_novo_mundo_settings_v1';

export const CONFIG_PADRAO = Object.freeze({
  volumeGeral: 80,
  volumeMusica: 70,
  volumeEfeitos: 85,
  telaCheia: false,
  escalaZoom: 1.5,
  qualidadeGrafica: 'alta', // 'baixa' | 'media' | 'alta'
  esquemaControles: 'wasd_setas' // 'wasd_setas' | 'apenas_setas'
});

/**
 * Gerencia configurações persistentes de áudio, vídeo, escala,
 * qualidade gráfica e controles compatíveis com Web e Desktop (Electron).
 */
export class SettingsService {
  constructor(bus = null, storageImpl = null, desktopBridge = null, platformManager = null) {
    this.bus = bus;
    this.storage = storageImpl || globalThis.localStorage;
    this.desktopBridge = desktopBridge || globalThis.window?.desktopBridge || null;
    this.platformManager = platformManager || null;
    this.config = this.carregar();
  }

  carregar() {
    try {
      const bruto = this.storage?.getItem(CHAVE_CONFIG_USUARIO);
      if (!bruto) return { ...CONFIG_PADRAO };
      return { ...CONFIG_PADRAO, ...JSON.parse(bruto) };
    } catch {
      return { ...CONFIG_PADRAO };
    }
  }

  obter() {
    return { ...this.config };
  }

  atualizar(parcial) {
    this.config = {
      ...this.config,
      ...parcial
    };

    try {
      this.storage?.setItem(CHAVE_CONFIG_USUARIO, JSON.stringify(this.config));
    } catch {
      // Ignora erro de quota
    }

    if (typeof parcial.telaCheia === 'boolean') {
      this.aplicarTelaCheia(parcial.telaCheia);
    }

    this.bus?.emit(EVENTOS_JOGO.CONFIGURACOES_ATUALIZADAS, this.obter());
    return this.obter();
  }

  async aplicarTelaCheia(ativo) {
    if (this.platformManager?.setFullscreen) {
      await this.platformManager.setFullscreen(ativo);
      return;
    }
    if (this.desktopBridge?.alternarTelaCheia) {
      await this.desktopBridge.alternarTelaCheia(ativo);
      return;
    }

    if (typeof document !== 'undefined') {
      if (ativo && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.().catch(() => {});
      } else if (!ativo && document.fullscreenElement) {
        await document.exitFullscreen?.().catch(() => {});
      }
    }
  }

  obterParametrosQualidade() {
    if (this.config.qualidadeGrafica === 'baixa') {
      return { particulasAtivas: false, iluminacaoAtiva: false, intervaloOndasMs: 1600 };
    }
    if (this.config.qualidadeGrafica === 'media') {
      return { particulasAtivas: true, iluminacaoAtiva: false, intervaloOndasMs: 1000 };
    }
    return { particulasAtivas: true, iluminacaoAtiva: true, intervaloOndasMs: 650 };
  }
}
