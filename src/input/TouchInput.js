/**
 * Adaptador de controles Touchscreen para Android e dispositivos táteis:
 * - Joystick virtual proporcional no canto inferior esquerdo respeitando safe areas
 * - Botões de ação no canto inferior direito com diferenciação visual clara (Interagir, Atacar, Defender)
 *   e atalhos secundários (Inventário, Mapa/Campanha) com espaçamento confortável para os dedos
 * - Captura explícita de ponteiro (setPointerCapture / releasePointerCapture) com multi-toque real
 * - Adaptação contextual quando há alvo de interação ou diálogo/combate aberto
 * - Limpeza completa de todos os listeners DOM para evitar duplicação.
 */
export class TouchInput {
  constructor(inputManager) {
    this.inputManager = inputManager;
    this.visivel = false;
    this.ativo = false;
    this.modoCompacto = false;
    this.pointerIdAtivo = null;
    this.origemToque = { x: 0, y: 0 };
    this.zonaMortaPx = 12;
    this.containerEl = null;
    this.baseEl = null;
    this.knobEl = null;
    this.btnInteragirEl = null;
    this.removers = [];
  }

  montarNoDom(containerId = 'controles-touch-mobile') {
    if (typeof document === 'undefined') return null;

    this.desmontarListeners();

    let container = document.getElementById(containerId);
    if (!container) {
      container = document.createElement('div');
      container.id = containerId;
      container.className = 'touch-overlay oculto';
      container.innerHTML = `
        <div class="touch-joystick-area" id="touch-joystick-base" aria-label="Joystick Virtual">
          <div class="touch-joystick-anel">
            <div class="touch-joystick-knob" id="touch-joystick-knob">⚓</div>
          </div>
        </div>
        <div class="touch-acoes-cluster" aria-label="Ações de Toque">
          <div class="touch-acoes-secundarias">
            <button type="button" class="btn-touch-acao btn-touch-secundario" data-touch-cmd="abrir_inventario" aria-label="Inventário">
              <span class="touch-icone">🎒</span>
            </button>
            <button type="button" class="btn-touch-acao btn-touch-secundario" data-touch-cmd="abrir_mapa" aria-label="Mapa e Campanha">
              <span class="touch-icone">🧭</span>
            </button>
          </div>
          <div class="touch-acoes-area">
            <button type="button" class="btn-touch-acao btn-touch-defender" data-touch-cmd="defender" aria-label="Defender">
              <span class="touch-icone">🛡️</span>
              <span class="touch-legenda">Def</span>
            </button>
            <button type="button" class="btn-touch-acao btn-touch-interagir" data-touch-cmd="interagir" aria-label="Interagir">
              <span class="touch-icone">✋</span>
              <span class="touch-legenda">Ação</span>
            </button>
            <button type="button" class="btn-touch-acao btn-touch-atacar" data-touch-cmd="atacar" aria-label="Atacar">
              <span class="touch-icone">⚔️</span>
              <span class="touch-legenda">Atq</span>
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(container);
    }

    this.containerEl = container;
    this.baseEl = container.querySelector('#touch-joystick-base');
    this.knobEl = container.querySelector('#touch-joystick-knob');
    this.btnInteragirEl = container.querySelector('[data-touch-cmd="interagir"]');

    if (this.baseEl) {
      const onPointerDown = (e) => {
        if (this.ativo && this.pointerIdAtivo !== null && e.pointerId !== this.pointerIdAtivo) {
          return;
        }
        e.preventDefault?.();
        e.stopPropagation?.();
        this.pointerIdAtivo = e.pointerId ?? 1;
        try {
          this.baseEl.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignora em ambientes sem suporte a pointer capture
        }
        const rect = this.baseEl.getBoundingClientRect();
        this.iniciarJoystick(rect.left + rect.width / 2, rect.top + rect.height / 2);
        this.moverJoystick(e.clientX, e.clientY);
      };

      const onPointerMove = (e) => {
        if (!this.ativo) return;
        if (this.pointerIdAtivo !== null && e.pointerId !== undefined && e.pointerId !== this.pointerIdAtivo) {
          return;
        }
        e.preventDefault?.();
        this.moverJoystick(e.clientX, e.clientY);
      };

      const onPointerEnd = (e) => {
        if (!this.ativo) return;
        if (this.pointerIdAtivo !== null && e?.pointerId !== undefined && e.pointerId !== this.pointerIdAtivo) {
          return;
        }
        try {
          if (e?.pointerId !== undefined && this.baseEl.hasPointerCapture?.(e.pointerId)) {
            this.baseEl.releasePointerCapture?.(e.pointerId);
          }
        } catch {
          // Ignora erro de release
        }
        this.soltarJoystick();
      };

      const onLostCapture = () => {
        if (this.ativo) this.soltarJoystick();
      };

      this.registrarListener(this.baseEl, 'pointerdown', onPointerDown);
      this.registrarListener(this.baseEl, 'pointermove', onPointerMove);
      this.registrarListener(this.baseEl, 'pointerup', onPointerEnd);
      this.registrarListener(this.baseEl, 'pointercancel', onPointerEnd);
      this.registrarListener(this.baseEl, 'lostpointercapture', onLostCapture);
    }

    if (typeof window !== 'undefined') {
      const onWindowBlur = () => {
        if (this.ativo) this.soltarJoystick();
      };
      this.registrarListener(window, 'blur', onWindowBlur);
    }

    container.querySelectorAll('[data-touch-cmd]').forEach((btn) => {
      const onBtnDown = (e) => {
        e.preventDefault?.();
        e.stopPropagation?.();
        btn.classList.add('touch-pressionado');
        const cmd = btn.dataset.touchCmd;
        this.inputManager.emitirComando(cmd, {
          origem: 'touch',
          pointerId: e.pointerId ?? null
        });
      };
      const onBtnUp = () => {
        btn.classList.remove('touch-pressionado');
      };
      this.registrarListener(btn, 'pointerdown', onBtnDown);
      this.registrarListener(btn, 'pointerup', onBtnUp);
      this.registrarListener(btn, 'pointercancel', onBtnUp);
      this.registrarListener(btn, 'pointerleave', onBtnUp);
    });

    this.atualizarVisibilidade(this.visivel);
    this.definirModoCompacto(this.modoCompacto);
    return container;
  }

  registrarListener(target, evento, handler) {
    if (!target?.addEventListener) return;
    target.addEventListener(evento, handler);
    this.removers.push(() => target.removeEventListener(evento, handler));
  }

  desmontarListeners() {
    while (this.removers.length > 0) {
      const remover = this.removers.pop();
      try {
        remover();
      } catch {
        // Ignora erro ao remover listener
      }
    }
    if (this.ativo) {
      this.soltarJoystick();
    }
  }

  atualizarVisibilidade(mostrar) {
    this.visivel = Boolean(mostrar);
    if (!this.visivel && this.ativo) {
      this.soltarJoystick();
    }
    if (this.containerEl) {
      this.containerEl.classList.toggle('oculto', !this.visivel);
    }
  }

  /**
   * Quando um diálogo, evento ou combate tático expande o painel inferior no mobile,
   * atenua/oculta temporariamente os controles virtuais para evitar sobreposição.
   */
  definirModoCompacto(ativo) {
    this.modoCompacto = Boolean(ativo);
    if (this.modoCompacto && this.ativo) {
      this.soltarJoystick();
    }
    if (this.containerEl) {
      this.containerEl.classList.toggle('touch-overlay-suspenso', this.modoCompacto);
    }
  }

  atualizarAlvoInteracao(alvo) {
    if (!this.btnInteragirEl) return;
    const iconeEl = this.btnInteragirEl.querySelector('.touch-icone');
    const legendaEl = this.btnInteragirEl.querySelector('.touch-legenda');

    if (!alvo) {
      this.btnInteragirEl.classList.remove('touch-alvo-disponivel');
      if (iconeEl) iconeEl.textContent = '✋';
      if (legendaEl) legendaEl.textContent = 'Ação';
      return;
    }

    this.btnInteragirEl.classList.add('touch-alvo-disponivel');
    if (iconeEl) iconeEl.textContent = alvo.icone || '✋';
    if (legendaEl) {
      legendaEl.textContent =
        alvo.tipo === 'entrada'
          ? 'Entrar'
          : alvo.tipo === 'saida_interior'
          ? 'Sair'
          : alvo.tipo === 'corpo_saque'
          ? 'Saquear'
          : 'Falar';
    }
  }

  iniciarJoystick(cx, cy) {
    this.ativo = true;
    this.origemToque = { x: cx, y: cy };
  }

  moverJoystick(x, y) {
    const dx = x - this.origemToque.x;
    const dy = y - this.origemToque.y;
    const dist = Math.hypot(dx, dy);

    if (this.knobEl) {
      const largBase = this.baseEl?.clientWidth || 100;
      const maxRaio = Math.max(22, Math.round(largBase * 0.27));
      const fator = dist > maxRaio ? maxRaio / dist : 1;
      this.knobEl.style.transform = `translate(${Math.round(dx * fator)}px, ${Math.round(dy * fator)}px)`;
    }

    if (dist < this.zonaMortaPx) {
      this.inputManager.definirDirecaoMovimento(null, 'touch');
      return;
    }

    const direcao =
      Math.abs(dx) > Math.abs(dy)
        ? dx > 0
          ? 'direita'
          : 'esquerda'
        : dy > 0
        ? 'baixo'
        : 'cima';

    this.inputManager.definirDirecaoMovimento(direcao, 'touch');
  }

  soltarJoystick() {
    this.ativo = false;
    this.pointerIdAtivo = null;
    if (this.knobEl) {
      this.knobEl.style.transform = 'translate(0px, 0px)';
    }
    this.inputManager.definirDirecaoMovimento(null, 'touch');
  }

  destruir() {
    this.desmontarListeners();
    if (this.containerEl?.parentNode) {
      this.containerEl.parentNode.removeChild(this.containerEl);
    }
    this.containerEl = null;
    this.baseEl = null;
    this.knobEl = null;
    this.btnInteragirEl = null;
  }
}
