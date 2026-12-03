import { ViewportProfileResolver, PRESETS_RESOLUCAO_DEV } from './ViewportProfileResolver.js';

export { PRESETS_RESOLUCAO_DEV };

/**
 * Gerencia adaptação responsiva da interface para Web, Windows Desktop e Android Mobile:
 * - Considera resolução real, proporção, orientação (landscape/portrait), safe areas e visualViewport (teclado virtual)
 * - Aplica variáveis CSS e classes estruturais sem duplicar listeners e com debounce eficiente
 * - Permite simular resoluções/orientações durante o desenvolvimento sem recarregar a página
 */
export class ResponsiveLayoutManager {
  constructor(platformManager, bus = null, resolver = new ViewportProfileResolver()) {
    this.platformManager = platformManager;
    this.bus = bus;
    this.resolver = resolver;
    this.vinculado = false;
    this.simulacaoAtiva = null;
    this.ultimoPerfil = null;
    this.ultimaAssinatura = null;
    this.alturaBaseViewport = null;
    this.resizeTimer = null;
    this.removers = [];
  }

  iniciar() {
    if (typeof window !== 'undefined') {
      this.alturaBaseViewport = window.innerHeight || 540;
    }

    this.aplicarLayout({ forcar: true });

    if (this.vinculado || typeof window === 'undefined') return;

    const agendarAtualizacao = () => {
      if (this.resizeTimer) clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        this.resizeTimer = null;
        this.aplicarLayout();
      }, 60);
    };

    const registrar = (target, evento, handler) => {
      if (!target?.addEventListener) return;
      target.addEventListener(evento, handler);
      this.removers.push(() => target.removeEventListener(evento, handler));
    };

    registrar(window, 'resize', agendarAtualizacao);
    registrar(window, 'orientationchange', () => {
      // Aguarda o navegador concluir a troca de orientação antes de recalcular
      if (this.resizeTimer) clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        this.resizeTimer = null;
        this.alturaBaseViewport = window.innerHeight || this.alturaBaseViewport;
        this.aplicarLayout({ forcar: true });
      }, 120);
    });

    if (window.visualViewport) {
      registrar(window.visualViewport, 'resize', agendarAtualizacao);
    }

    if (typeof document !== 'undefined') {
      registrar(document, 'fullscreenchange', agendarAtualizacao);
      registrar(document, 'webkitfullscreenchange', agendarAtualizacao);
    }

    this.vinculado = true;
  }

  detectarTecladoVirtual() {
    if (typeof window === 'undefined' || !window.visualViewport) return false;
    const vvH = window.visualViewport.height || window.innerHeight;
    const refH = Math.max(window.innerHeight || 0, this.alturaBaseViewport || 0);
    if (refH <= 0) return false;
    const tagAtiva = typeof document !== 'undefined' ? document.activeElement?.tagName?.toLowerCase() : '';
    const campoTextoFocado = tagAtiva === 'input' || tagAtiva === 'textarea';
    return campoTextoFocado && vvH < refH * 0.78;
  }

  estaEmTelaCheia() {
    if (typeof document === 'undefined') return false;
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  calcularPerfilTela() {
    if (this.simulacaoAtiva) {
      return this.resolver.resolver({
        ...this.simulacaoAtiva,
        simulado: true
      });
    }

    const plat = this.platformManager?.getPlatform?.() || 'web';
    const tela = this.platformManager?.getScreenConfig?.() || {
      largura: 960,
      altura: 540,
      orientacao: 'landscape',
      escalaDprMax: 2
    };
    const envInfo = this.platformManager?.getEnvironmentInfo?.() || { suportaTouch: false };

    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const largura =
      typeof window !== 'undefined'
        ? Math.round(vv?.width || window.innerWidth || tela.largura)
        : tela.largura;
    const altura =
      typeof window !== 'undefined'
        ? Math.round(vv?.height || window.innerHeight || tela.altura)
        : tela.altura;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

    return this.resolver.resolver({
      largura,
      altura,
      dpr,
      escalaDprMax: tela.escalaDprMax || 2,
      plataforma: plat,
      temToque: Boolean(envInfo.suportaTouch || plat === 'mobile'),
      tecladoVirtualAberto: this.detectarTecladoVirtual(),
      emTelaCheia: this.estaEmTelaCheia(),
      simulado: false
    });
  }

  aplicarSimulacao(presetIdOuConfig) {
    if (!presetIdOuConfig) {
      return this.limparSimulacao();
    }
    const cfg =
      typeof presetIdOuConfig === 'string'
        ? PRESETS_RESOLUCAO_DEV[presetIdOuConfig]
        : presetIdOuConfig;
    if (!cfg) return null;

    this.simulacaoAtiva = {
      largura: cfg.largura,
      altura: cfg.altura,
      dpr: cfg.dpr || 2,
      escalaDprMax: cfg.plataforma === 'mobile' ? 1.5 : 2,
      plataforma: cfg.plataforma || (cfg.largura <= 900 ? 'mobile' : 'desktop'),
      temToque: Boolean(cfg.temToque ?? cfg.plataforma === 'mobile'),
      presetId: cfg.id || 'custom'
    };
    return this.aplicarLayout({ forcar: true });
  }

  limparSimulacao() {
    this.simulacaoAtiva = null;
    return this.aplicarLayout({ forcar: true });
  }

  obterPerfilAtual() {
    return this.ultimoPerfil || this.calcularPerfilTela();
  }

  aplicarLayout(opcoes = {}) {
    const perfil = this.calcularPerfilTela();
    const assinatura = [
      perfil.plataforma,
      perfil.largura,
      perfil.altura,
      perfil.orientacao,
      perfil.categoriaTela,
      perfil.compacta,
      perfil.tecladoVirtualAberto,
      perfil.emTelaCheia,
      perfil.presetId || ''
    ].join('|');

    if (!opcoes.forcar && this.ultimaAssinatura === assinatura) {
      return perfil;
    }

    this.ultimaAssinatura = assinatura;
    this.ultimoPerfil = perfil;

    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      if (root?.style) {
        for (const [chave, valor] of Object.entries(perfil.variaveisCss || {})) {
          root.style.setProperty(chave, valor);
        }
      }

      if (document.body) {
        document.body.dataset.platform = perfil.plataforma;
        document.body.dataset.orientation = perfil.orientacao;
        document.body.dataset.screenCategory = perfil.categoriaTela;
        document.body.classList.toggle('layout-mobile-compacto', perfil.compacta);
        document.body.classList.toggle('layout-mobile-landscape', perfil.categoriaTela === 'mobile_landscape');
        document.body.classList.toggle('layout-mobile-portrait', perfil.categoriaTela === 'mobile_portrait');
        document.body.classList.toggle('layout-desktop', !perfil.compacta);
        document.body.classList.toggle('teclado-virtual-ativo', perfil.tecladoVirtualAberto);
        document.body.classList.toggle('modo-tela-cheia', perfil.emTelaCheia);
      }
    }

    this.bus?.emit('ui:layout_atualizado', perfil);
    return perfil;
  }

  destruir() {
    if (this.resizeTimer) {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }
    while (this.removers.length > 0) {
      const remover = this.removers.pop();
      try {
        remover();
      } catch {
        // Ignora erro ao remover listener
      }
    }
    this.vinculado = false;
  }
}
