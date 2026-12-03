import { CHAVES_CENAS } from '../../core/SceneManager.js';

/**
 * Controla a Tela Título / Menu Principal com identidade visual de cartaz de procurado
 * e documentos náuticos antigos.
 * Gerencia Fechar/Voltar ao Jogo (quando há partida ativa), Novo Jogo, Continuar,
 * Configurações e Créditos sem duplicar listeners ao abrir/fechar repetidamente.
 */
export class MainMenuController {
  constructor(app, bus) {
    this.app = app;
    this.bus = bus;
    this.visivel = false;
    this.iniciado = false;
  }

  temPartidaAtiva() {
    const cena = this.app?.sceneManager?.cenaAtual;
    return (
      cena === CHAVES_CENAS.EXPLORATION ||
      cena === CHAVES_CENAS.NAVIGATION ||
      cena === CHAVES_CENAS.COMBAT
    );
  }

  iniciar() {
    if (this.iniciado) return;
    this.iniciado = true;

    document.getElementById('btn-menu-fechar')?.addEventListener('click', () => {
      if (!this.temPartidaAtiva()) return;
      this.fechar();
    });

    document.getElementById('btn-menu-novo-jogo')?.addEventListener('click', () => {
      this.fechar();
      this.app.hudController?.creationScreen?.abrir?.();
    });

    document.getElementById('btn-menu-continuar')?.addEventListener('click', async () => {
      const btn = document.getElementById('btn-menu-continuar');
      if (btn?.disabled) return;
      this.fechar();
      await this.app.hudController?.carregarCampanhaSalva?.();
    });

    document.getElementById('btn-menu-configuracoes')?.addEventListener('click', () => {
      this.app.hudController?.settingsModal?.abrir?.();
    });

    document.getElementById('btn-menu-creditos')?.addEventListener('click', () => {
      document.getElementById('modal-creditos')?.classList.remove('oculto');
    });

    document.getElementById('btn-fechar-creditos')?.addEventListener('click', () => {
      document.getElementById('modal-creditos')?.classList.add('oculto');
    });

    document.getElementById('btn-abrir-menu-principal')?.addEventListener('click', () => {
      this.abrir();
    });
  }

  async atualizarEstadoContinuar() {
    const btnContinuar = document.getElementById('btn-menu-continuar');
    if (!btnContinuar) return;

    let existe = false;
    if (this.app.saveManager?.existeAlgumSave) {
      existe = await this.app.saveManager.existeAlgumSave();
    }
    if (!existe && this.app.storage?.existeSave) {
      existe = Boolean(this.app.storage.existeSave());
    }

    btnContinuar.disabled = !existe;
    btnContinuar.setAttribute('aria-disabled', String(!existe));
  }

  atualizarBotaoFechar() {
    const btnFechar = document.getElementById('btn-menu-fechar');
    if (!btnFechar) return;
    const ativa = this.temPartidaAtiva();
    btnFechar.classList.toggle('oculto', !ativa);
    btnFechar.disabled = !ativa;
  }

  async abrir() {
    this.visivel = true;
    await this.atualizarEstadoContinuar();
    this.atualizarBotaoFechar();

    const overlay = document.getElementById('tela-menu-inicial');
    if (overlay) {
      overlay.classList.remove('oculto');
      overlay.classList.add('menu-visivel');
      const podeFechar = this.temPartidaAtiva();
      this.app.menuNavigator?.ativarContexto({
        id: 'menu_inicial',
        container: overlay,
        seletorItens: '.btn-cartaz-pirata:not([disabled]):not(.oculto), #btn-menu-fechar:not([disabled]):not(.oculto)',
        permiteCancelar: podeFechar,
        onCancelar: podeFechar ? () => this.fechar() : null
      });
    }
  }

  fechar() {
    this.visivel = false;
    const overlay = document.getElementById('tela-menu-inicial');
    if (overlay) {
      overlay.classList.remove('menu-visivel');
      overlay.classList.add('oculto');
      this.app.menuNavigator?.desativarContexto('menu_inicial');
    }
  }
}
