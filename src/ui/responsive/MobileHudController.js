import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { CHAVES_CENAS } from '../../core/SceneManager.js';

/**
 * Controla o comportamento retrátil e inteligente da interface em dispositivos mobile
 * (landscape e portrait) sem interferir na organização fixa do desktop:
 * - HUD do personagem compacto com expansão sob demanda
 * - Menu superior agrupado em botão retrátil + atalhos rápidos essenciais
 * - Painel Diário & Ações recolhido durante exploração livre e expandido automaticamente
 *   em diálogos, eventos obrigatórios e combates
 * - Prevenção de gestos involuntários (pinch zoom / scroll acidental) em telas táteis.
 */
export class MobileHudController {
  constructor(app, bus) {
    this.app = app;
    this.bus = bus;
    this.iniciado = false;
    this.menuRapidoAberto = false;
    this.hudCapitaoExpandido = false;
    this.diarioAberto = false;
    this.diarioForcadoPorEvento = false;
    this.notificacoesPendentes = 0;
    this.removersDom = [];
    this.unsubsBus = [];
  }

  estaEmModoMobile() {
    return Boolean(
      typeof document !== 'undefined' &&
        document.body?.classList?.contains('layout-mobile-compacto')
    );
  }

  iniciar() {
    if (this.iniciado || typeof document === 'undefined') return;
    this.iniciado = true;

    const on = (el, ev, fn, opts) => {
      if (!el?.addEventListener) return;
      el.addEventListener(ev, fn, opts);
      this.removersDom.push(() => el.removeEventListener(ev, fn, opts));
    };

    // 1. Expandir / recolher detalhes do cartão do personagem no mobile
    const btnToggleCapitao = document.getElementById('btn-toggle-hud-capitao');
    on(btnToggleCapitao, 'click', (e) => {
      e.stopPropagation();
      this.definirHudCapitaoExpandido(!this.hudCapitaoExpandido);
    });

    // 2. Menu superior agrupado retrátil + atalhos rápidos mobile
    const btnToggleMenu = document.getElementById('btn-toggle-menu-hud-mobile');
    on(btnToggleMenu, 'click', (e) => {
      e.stopPropagation();
      this.definirMenuRapidoAberto(!this.menuRapidoAberto);
    });

    on(document.getElementById('btn-mobile-atalho-inventario'), 'click', () => {
      this.definirMenuRapidoAberto(false);
      document.getElementById('btn-abrir-inventario')?.click();
    });

    on(document.getElementById('btn-mobile-atalho-campanha'), 'click', () => {
      this.definirMenuRapidoAberto(false);
      document.getElementById('btn-toggle-painel-campanha')?.click();
    });

    // Fecha o menu popover mobile automaticamente ao acionar qualquer botão interno
    const navAcoes = document.getElementById('hud-acoes-rapidas');
    on(navAcoes, 'click', (e) => {
      if (this.estaEmModoMobile() && e.target?.closest?.('button')) {
        this.definirMenuRapidoAberto(false);
      }
    });

    // 3. Diário & Ações retrátil no mobile
    on(document.getElementById('btn-toggle-diario-acoes'), 'click', () => {
      this.definirDiarioAberto(!this.diarioAberto);
    });

    on(document.getElementById('btn-recolher-diario-acoes'), 'click', () => {
      if (this.diarioForcadoPorEvento) return;
      this.definirDiarioAberto(false);
    });

    // Fecha popovers ao tocar fora no palco
    on(document, 'pointerdown', (e) => {
      if (!this.estaEmModoMobile()) return;
      if (
        this.menuRapidoAberto &&
        !e.target?.closest?.('#hud-acoes-rapidas') &&
        !e.target?.closest?.('#hud-mobile-barra-atalhos')
      ) {
        this.definirMenuRapidoAberto(false);
      }
      if (
        this.hudCapitaoExpandido &&
        !e.target?.closest?.('.hud-cartao-capitao')
      ) {
        this.definirHudCapitaoExpandido(false);
      }
    });

    // 4. Prevenção de zoom involuntário por gestos em mobile (Web / WebView Android)
    on(
      document,
      'gesturestart',
      (e) => {
        if (this.estaEmModoMobile()) e.preventDefault?.();
      },
      { passive: false }
    );

    // 5. Assinaturas no EventBus
    if (this.bus) {
      this.unsubsBus = [
        this.bus.on('ui:layout_atualizado', (perfil) => {
          this.sincronizarEstadoComLayout(perfil);
        }),
        this.bus.on(EVENTOS_JOGO.DIALOGO_ABERTO, () => {
          this.diarioForcadoPorEvento = true;
          this.definirMenuRapidoAberto(false);
          this.definirHudCapitaoExpandido(false);
          this.definirDiarioAberto(true);
        }),
        this.bus.on(EVENTOS_JOGO.DIALOGO_FECHADO, () => {
          const expCena = this.app?.obterCenaAtiva?.(CHAVES_CENAS.EXPLORATION);
          const emCombate = Boolean(
            expCena?.worldCombat?.estaAtivo?.() ||
              this.app?.sceneManager?.cenaAtual === CHAVES_CENAS.COMBAT
          );
          if (!emCombate) {
            this.diarioForcadoPorEvento = false;
            if (this.estaEmModoMobile()) {
              this.definirDiarioAberto(false);
            }
          }
        }),
        this.bus.on('combate:mundo_iniciado', () => {
          this.diarioForcadoPorEvento = true;
          this.definirMenuRapidoAberto(false);
          this.definirDiarioAberto(true);
        }),
        this.bus.on('combate:mundo_encerrado', () => {
          this.diarioForcadoPorEvento = false;
          if (this.estaEmModoMobile()) {
            this.definirDiarioAberto(false);
          }
        }),
        this.bus.on(EVENTOS_JOGO.CENA_ALTERADA, ({ atual }) => {
          if (atual === CHAVES_CENAS.COMBAT) {
            this.diarioForcadoPorEvento = true;
            this.definirDiarioAberto(true);
          } else {
            this.diarioForcadoPorEvento = false;
            if (this.estaEmModoMobile()) {
              this.definirDiarioAberto(false);
            }
          }
          this.atualizarContextoTouch();
        }),
        this.bus.on(EVENTOS_JOGO.LOG_REGISTRADO, () => {
          if (this.estaEmModoMobile() && !this.diarioAberto) {
            this.notificacoesPendentes = Math.min(99, this.notificacoesPendentes + 1);
            this.atualizarBadgeNotificacoes();
          }
        }),
        this.bus.on(EVENTOS_JOGO.INTERACAO_DISPONIVEL, ({ alvo }) => {
          this.app?.inputManager?.touch?.atualizarAlvoInteracao?.(alvo);
        })
      ];
    }

    this.sincronizarEstadoComLayout(this.app?.responsiveLayout?.obterPerfilAtual?.());
  }

  definirHudCapitaoExpandido(expandido) {
    this.hudCapitaoExpandido = Boolean(expandido);
    const card = document.querySelector('.hud-cartao-capitao');
    const btn = document.getElementById('btn-toggle-hud-capitao');
    card?.classList.toggle('hud-capitao-expandido', this.hudCapitaoExpandido);
    if (btn) {
      btn.setAttribute('aria-expanded', String(this.hudCapitaoExpandido));
      btn.textContent = this.hudCapitaoExpandido ? '▴' : '▾';
    }
  }

  definirMenuRapidoAberto(aberto) {
    this.menuRapidoAberto = Boolean(aberto);
    const nav = document.getElementById('hud-acoes-rapidas');
    const btn = document.getElementById('btn-toggle-menu-hud-mobile');
    nav?.classList.toggle('menu-mobile-aberto', this.menuRapidoAberto);
    if (btn) {
      btn.setAttribute('aria-expanded', String(this.menuRapidoAberto));
      btn.classList.toggle('ativa', this.menuRapidoAberto);
    }
  }

  definirDiarioAberto(aberto) {
    this.diarioAberto = Boolean(aberto);
    const caixa = document.getElementById('caixa-dialogo-inferior');
    const btnToggle = document.getElementById('btn-toggle-diario-acoes');
    const btnRecolher = document.getElementById('btn-recolher-diario-acoes');

    caixa?.classList.toggle('diario-mobile-recolhido', !this.diarioAberto);
    caixa?.classList.toggle('diario-mobile-expandido', this.diarioAberto);

    if (this.diarioAberto) {
      this.notificacoesPendentes = 0;
      this.atualizarBadgeNotificacoes();
    }
    if (btnToggle) {
      btnToggle.setAttribute('aria-expanded', String(this.diarioAberto));
    }
    if (btnRecolher) {
      btnRecolher.classList.toggle('oculto', this.diarioForcadoPorEvento);
    }
    this.atualizarContextoTouch();
  }

  atualizarBadgeNotificacoes() {
    const badge = document.getElementById('badge-notif-diario');
    if (!badge) return;
    badge.textContent = String(this.notificacoesPendentes);
    badge.classList.toggle('oculto', this.notificacoesPendentes <= 0);
  }

  atualizarContextoTouch() {
    const touch = this.app?.inputManager?.touch;
    if (!touch) return;
    const perfil = this.app?.responsiveLayout?.obterPerfilAtual?.();
    const cena = this.app?.sceneManager?.cenaAtual;
    const emExploracaoOuNav =
      cena === CHAVES_CENAS.EXPLORATION || cena === CHAVES_CENAS.NAVIGATION;
    const deveMostrar = Boolean(perfil?.exibirControlesTouch && emExploracaoOuNav);
    touch.atualizarVisibilidade(deveMostrar);
    touch.definirModoCompacto?.(this.diarioForcadoPorEvento || this.diarioAberto);
  }

  sincronizarEstadoComLayout(perfil) {
    if (!perfil) return;
    if (!perfil.compacta) {
      // No desktop, garante tudo visível e sem popovers móveis travados
      this.definirMenuRapidoAberto(false);
      this.definirHudCapitaoExpandido(false);
      const caixa = document.getElementById('caixa-dialogo-inferior');
      caixa?.classList.remove('diario-mobile-recolhido');
      caixa?.classList.remove('diario-mobile-expandido');
      this.app?.inputManager?.touch?.atualizarVisibilidade(Boolean(perfil.exibirControlesTouch && perfil.plataforma === 'mobile'));
      return;
    }

    // No mobile: inicia recolhido durante exploração livre, ou expandido se houver evento/combate
    this.definirDiarioAberto(this.diarioForcadoPorEvento);
    this.atualizarContextoTouch();
  }

  destruir() {
    while (this.removersDom.length > 0) {
      this.removersDom.pop()();
    }
    while (this.unsubsBus.length > 0) {
      this.unsubsBus.pop()();
    }
    this.iniciado = false;
  }
}
