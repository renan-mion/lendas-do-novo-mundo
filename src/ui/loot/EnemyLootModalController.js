import { DECISOES_FINALIZACAO } from '../../systems/combat/EnemyFinisherManager.js';

/**
 * Controla a janela de saque exibida ao interagir com [E] com um inimigo
 * derrotado ou inconsciente (Zzz...) no mapa.
 * Suporta operação 100% por teclado sem mouse:
 * - [1]..[9]: coletar cada item/Berries individualmente
 * - [F] ou [R]: Pegar Tudo imediatamente
 * - [↑/↓] + [Enter]: navegação alternativa
 * - [Esc]: fechar janela
 */
export class EnemyLootModalController {
  constructor(app, bus = null) {
    this.app = app;
    this.bus = bus;
    this.corpoAtualRef = null;
    this.acoesPorIndice = [];
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.tecladoVinculado = false;
  }

  iniciar() {
    document.getElementById('btn-fechar-saque')?.addEventListener('click', () => this.fechar());
    this.bus?.on('ui:abrir_saque_inimigo', ({ mapaId, uid }) => {
      this.abrir(mapaId, uid);
    });
  }

  estaAberto() {
    const modal = document.getElementById('modal-saque-inimigo');
    return Boolean(this.corpoAtualRef && modal && !modal.classList.contains('oculto'));
  }

  vincularTeclado() {
    if (this.tecladoVinculado || typeof window === 'undefined') return;
    window.addEventListener('keydown', this.onKeyDownBound, true);
    this.tecladoVinculado = true;
  }

  desvincularTeclado() {
    if (!this.tecladoVinculado || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.onKeyDownBound, true);
    this.tecladoVinculado = false;
  }

  handleKeyDown(evento) {
    if (!this.estaAberto() || !evento?.code) return;
    const tag = evento.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    const code = evento.code;

    // [F] ou [R] -> Pegar Tudo (ou fechar se já esvaziado)
    if (code === 'KeyF' || code === 'KeyR') {
      evento.preventDefault?.();
      evento.stopPropagation?.();
      const { mapaId, uid } = this.corpoAtualRef;
      if (this.acoesPorIndice.length === 0) {
        this.fechar();
        return;
      }
      this.app.enemyLootManager?.saquearTudo(mapaId, uid);
      this.renderizar();
      return;
    }

    // [1]..[9] ou Numpad 1..9 -> Pegar item individual correspondente
    const matchDigito = code.match(/^(?:Digit|Numpad)([1-9])$/);
    if (matchDigito) {
      const idx = Number(matchDigito[1]) - 1;
      const acao = this.acoesPorIndice[idx];
      if (acao) {
        evento.preventDefault?.();
        evento.stopPropagation?.();
        acao();
        this.renderizar();
      }
    }
  }

  abrir(mapaId, uid) {
    const modal = document.getElementById('modal-saque-inimigo');
    if (!modal || !this.app.enemyLootManager) return;
    this.corpoAtualRef = { mapaId, uid };
    modal.classList.remove('oculto');
    this.vincularTeclado();
    this.renderizar();
  }

  fechar() {
    this.corpoAtualRef = null;
    this.acoesPorIndice = [];
    this.desvincularTeclado();
    document.getElementById('modal-saque-inimigo')?.classList.add('oculto');
    this.app.menuNavigator?.desativarContexto?.('modal_saque');
  }

  renderizar() {
    const modal = document.getElementById('modal-saque-inimigo');
    const tituloEl = document.getElementById('saque-titulo-inimigo');
    const statusEl = document.getElementById('saque-status-inimigo');
    const listaEl = document.getElementById('lista-itens-saque');
    if (!modal || !listaEl || !this.corpoAtualRef || !this.app.enemyLootManager) return;

    const { mapaId, uid } = this.corpoAtualRef;
    const corpo = this.app.enemyLootManager.obterCorpoPorUid(mapaId, uid);
    if (!corpo) {
      this.fechar();
      return;
    }

    const ehInconsciente = corpo.estadoFinal === DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE;
    if (tituloEl) {
      tituloEl.textContent = `🎒 Saque — ${corpo.nome}`;
    }
    if (statusEl) {
      statusEl.textContent = ehInconsciente
        ? 'Estado: Inconsciente (Zzz...) — sem letalidade'
        : 'Estado: Derrotado (Corpo imóvel)';
    }

    this.acoesPorIndice = [];

    if (corpo.saqueado || ((corpo.berries || 0) <= 0 && (corpo.itens || []).length === 0)) {
      listaEl.innerHTML = `
        <div class="bloco-sub" style="text-align:center; color:#94a3b8;">
          Este inimigo já foi saqueado. Não há mais itens nem Berries disponíveis.
        </div>
        <p style="font-size:0.72rem; color:#94a3b8; text-align:center; margin-top:0.4rem;">
          Pressione <strong>[F]</strong> ou <strong>[Esc]</strong> para fechar.
        </p>
      `;
    } else {
      const linhas = [];

      if ((corpo.berries || 0) > 0) {
        const tecla = this.acoesPorIndice.length + 1;
        this.acoesPorIndice.push(() => this.app.enemyLootManager.coletarBerries(mapaId, uid));
        linhas.push(`
          <div class="linha-item-lista">
            <span>💰 <strong>฿ ${corpo.berries.toLocaleString('pt-BR')} Berries</strong></span>
            <button type="button" class="btn-mini" id="btn-saque-berries" data-saque-tecla="${tecla}">[${tecla}] Pegar</button>
          </div>
        `);
      }

      for (const item of corpo.itens || []) {
        const tecla = this.acoesPorIndice.length + 1;
        const itemId = item.id;
        this.acoesPorIndice.push(() => this.app.enemyLootManager.coletarItem(mapaId, uid, itemId));
        const rotuloTecla = tecla <= 9 ? `[${tecla}] ` : '';
        linhas.push(`
          <div class="linha-item-lista">
            <span>📦 <strong>${item.nome}</strong> <small style="color:#94a3b8;">(${item.categoria})</small></span>
            <button type="button" class="btn-mini" data-saque-item="${item.id}" data-saque-tecla="${tecla}">${rotuloTecla}Pegar</button>
          </div>
        `);
      }

      listaEl.innerHTML = `
        <div class="bloco-sub">${linhas.join('')}</div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; margin-top:0.5rem; flex-wrap:wrap;">
          <small style="color:#94a3b8;">Atalhos: <strong>[1–9]</strong> item • <strong>[F]</strong> pegar tudo • <strong>[Esc]</strong> fechar</small>
          <button type="button" class="btn-interagir" id="btn-saque-pegar-tudo">✅ [F] Pegar Tudo</button>
        </div>
      `;

      document.getElementById('btn-saque-berries')?.addEventListener('click', () => {
        this.app.enemyLootManager.coletarBerries(mapaId, uid);
        this.renderizar();
      });

      listaEl.querySelectorAll('[data-saque-item]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.app.enemyLootManager.coletarItem(mapaId, uid, btn.dataset.saqueItem);
          this.renderizar();
        });
      });

      document.getElementById('btn-saque-pegar-tudo')?.addEventListener('click', () => {
        this.app.enemyLootManager.saquearTudo(mapaId, uid);
        this.renderizar();
      });
    }

    this.app.menuNavigator?.ativarContexto?.({
      id: 'modal_saque',
      container: modal,
      seletorItens: 'button:not([disabled])',
      permiteCancelar: true,
      onCancelar: () => this.fechar()
    });
  }
}
