/**
 * Sistema centralizado de navegação por teclado para menus, diálogos, eventos,
 * lojas, recrutamento, inventário, menu inicial e painéis sobrepostos.
 *
 * Controles:
 * - Setas ou WASD: mover seleção entre opções habilitadas e visíveis
 * - Enter ou E: confirmar opção selecionada
 * - Escape: voltar/fechar quando `permiteCancelar` for verdadeiro
 * - Mouse: sincroniza destaque visual ao passar o cursor sem conflito
 */
export class KeyboardMenuNavigator {
  constructor(bus = null) {
    this.bus = bus;
    this.pilha = [];
    this.vinculado = false;
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
  }

  iniciar(target = globalThis.window) {
    if (this.vinculado || !target?.addEventListener) return;
    target.addEventListener('keydown', this.onKeyDownBound, true);
    this.target = target;
    this.vinculado = true;
  }

  destruir() {
    if (this.vinculado && this.target?.removeEventListener) {
      this.target.removeEventListener('keydown', this.onKeyDownBound, true);
    }
    this.vinculado = false;
    this.limparTudo();
  }

  estaAtivo() {
    return this.obterContextoAtivo() !== null;
  }

  obterContextoAtivo() {
    for (let i = this.pilha.length - 1; i >= 0; i--) {
      const ctx = this.pilha[i];
      if (ctx.container && !ctx.container.classList?.contains('oculto')) {
        return ctx;
      }
    }
    return null;
  }

  /**
   * Registra (ou atualiza) um contexto de menu navegável no topo da pilha.
   */
  ativarContexto({
    id,
    container,
    seletorItens = 'button:not([disabled])',
    permiteCancelar = true,
    onCancelar = null,
    preservarIndice = true
  }) {
    if (!id || !container) return null;

    const existenteIdx = this.pilha.findIndex((c) => c.id === id);
    let indiceInicial = 0;
    if (existenteIdx >= 0) {
      if (preservarIndice) {
        indiceInicial = this.pilha[existenteIdx].indiceSelecionado || 0;
      }
      this.pilha.splice(existenteIdx, 1);
    }

    const contexto = {
      id,
      container,
      seletorItens,
      permiteCancelar: Boolean(permiteCancelar),
      onCancelar,
      indiceSelecionado: indiceInicial
    };

    this.pilha.push(contexto);
    this.sincronizarHoverMouse(contexto);
    this.atualizarSelecaoVisual(contexto);
    this.bus?.emit('ui:menu_navegacao_alterada', { ativo: true, contextoId: id });
    return contexto;
  }

  desativarContexto(id) {
    const idx = this.pilha.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    const [removido] = this.pilha.splice(idx, 1);
    this.limparDestaquesContainer(removido.container);

    const proximo = this.obterContextoAtivo();
    if (proximo) {
      this.atualizarSelecaoVisual(proximo);
    }
    this.bus?.emit('ui:menu_navegacao_alterada', {
      ativo: Boolean(proximo),
      contextoId: proximo?.id || null
    });
    return true;
  }

  limparTudo() {
    for (const ctx of this.pilha) {
      this.limparDestaquesContainer(ctx.container);
    }
    this.pilha = [];
    this.bus?.emit('ui:menu_navegacao_alterada', { ativo: false, contextoId: null });
  }

  obterItensNavegaveis(contexto) {
    if (!contexto?.container?.querySelectorAll) return [];
    const candidatos = [...contexto.container.querySelectorAll(contexto.seletorItens)];
    return candidatos.filter((el) => {
      if (el.disabled || el.getAttribute?.('aria-disabled') === 'true') return false;
      if (el.classList?.contains('oculto')) return false;
      if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return false;
      // Verifica se algum ancestral dentro do container está oculto
      let parent = el.parentElement;
      while (parent && parent !== contexto.container) {
        if (parent.classList?.contains('oculto') || parent.style?.display === 'none') {
          return false;
        }
        parent = parent.parentElement;
      }
      return true;
    });
  }

  limparDestaquesContainer(container) {
    if (!container?.querySelectorAll) return;
    container.querySelectorAll('.opcao-teclado-selecionada').forEach((el) => {
      el.classList.remove('opcao-teclado-selecionada');
      el.removeAttribute?.('aria-selected');
    });
  }

  sincronizarHoverMouse(contexto) {
    const itens = this.obterItensNavegaveis(contexto);
    itens.forEach((item, index) => {
      if (item.dataset?.kbHoverBound === '1') return;
      if (item.dataset) item.dataset.kbHoverBound = '1';
      item.addEventListener?.('mouseenter', () => {
        const atual = this.obterItensNavegaveis(contexto);
        const pos = atual.indexOf(item);
        if (pos >= 0) {
          contexto.indiceSelecionado = pos;
          this.atualizarSelecaoVisual(contexto);
        }
      });
    });
  }

  atualizarSelecaoVisual(contexto) {
    if (!contexto) return null;
    this.limparDestaquesContainer(contexto.container);
    const itens = this.obterItensNavegaveis(contexto);
    if (itens.length === 0) {
      contexto.indiceSelecionado = 0;
      return null;
    }

    const idx = ((contexto.indiceSelecionado % itens.length) + itens.length) % itens.length;
    contexto.indiceSelecionado = idx;
    const selecionado = itens[idx];
    selecionado.classList.add('opcao-teclado-selecionada');
    selecionado.setAttribute?.('aria-selected', 'true');
    selecionado.scrollIntoView?.({ block: 'nearest' });
    return selecionado;
  }

  moverSelecao(delta) {
    const ctx = this.obterContextoAtivo();
    if (!ctx) return null;
    const itens = this.obterItensNavegaveis(ctx);
    if (itens.length === 0) return null;

    ctx.indiceSelecionado = (ctx.indiceSelecionado + delta + itens.length) % itens.length;
    return this.atualizarSelecaoVisual(ctx);
  }

  confirmarSelecao() {
    const ctx = this.obterContextoAtivo();
    if (!ctx) return false;
    const selecionado = this.atualizarSelecaoVisual(ctx);
    if (!selecionado || selecionado.disabled) return false;
    selecionado.click();
    return true;
  }

  tentarCancelar() {
    const ctx = this.obterContextoAtivo();
    if (!ctx) return false;
    if (!ctx.permiteCancelar) {
      return false;
    }
    if (typeof ctx.onCancelar === 'function') {
      ctx.onCancelar();
      return true;
    }
    this.desativarContexto(ctx.id);
    return true;
  }

  handleKeyDown(evento) {
    const ctx = this.obterContextoAtivo();
    if (!ctx || !evento?.code) return;

    const tag = evento.target?.tagName?.toLowerCase();
    // Permite digitação normal em campos de texto/select dentro de formulários
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      if (evento.code === 'Escape' && ctx.permiteCancelar) {
        evento.preventDefault?.();
        evento.stopPropagation?.();
        this.tentarCancelar();
      }
      return;
    }

    const code = evento.code;
    if (code === 'ArrowDown' || code === 'KeyS' || code === 'ArrowRight' || code === 'KeyD') {
      evento.preventDefault?.();
      evento.stopPropagation?.();
      this.moverSelecao(1);
      return;
    }

    if (code === 'ArrowUp' || code === 'KeyW' || code === 'ArrowLeft' || code === 'KeyA') {
      evento.preventDefault?.();
      evento.stopPropagation?.();
      this.moverSelecao(-1);
      return;
    }

    if (code === 'Enter' || code === 'KeyE' || code === 'Space') {
      if (evento.repeat) return;
      evento.preventDefault?.();
      evento.stopPropagation?.();
      this.confirmarSelecao();
      return;
    }

    if (code === 'Escape') {
      evento.preventDefault?.();
      evento.stopPropagation?.();
      this.tentarCancelar();
    }
  }
}
