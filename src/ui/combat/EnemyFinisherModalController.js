import { DECISOES_FINALIZACAO } from '../../systems/combat/EnemyFinisherManager.js';

/**
 * Controla a tela obrigatória de decisão pós-vitória sobre inimigos derrotados:
 * - Cada inimigo possui seleção individual claramente destacada
 * - Opção global "Aplicar a todos" atualiza e destaca todas as seleções individuais e o botão global
 * - Confirmação aplica exatamente as decisões visualmente selecionadas
 * - Obrigatória no modo normal (sem Fechar / sem Escape), navegável por teclado e mouse.
 */
export class EnemyFinisherModalController {
  constructor(app, bus = null) {
    this.app = app;
    this.bus = bus;
    this.sessaoAtual = null;
    this.decisoesSelecionadas = {};
  }

  iniciar() {
    this.bus?.on('combate:finalizacao_solicitada', (payload) => {
      this.abrir(payload);
    });
  }

  abrir(payload) {
    this.sessaoAtual = payload;
    this.decisoesSelecionadas = {};
    for (const ini of payload.inimigosDerrotados || []) {
      this.decisoesSelecionadas[ini.id] = DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE;
    }

    const modal = document.getElementById('modal-finalizacao-combate');
    if (!modal) {
      payload.confirmarDecisoes?.(this.decisoesSelecionadas);
      return;
    }

    modal.classList.remove('oculto');
    this.renderizar();
  }

  fechar() {
    this.sessaoAtual = null;
    document.getElementById('modal-finalizacao-combate')?.classList.add('oculto');
    this.app.menuNavigator?.desativarContexto?.('modal_finalizacao');
  }

  obterDecisaoGlobalUnanime(inimigos) {
    if (!inimigos || inimigos.length === 0) return null;
    const primeira = this.decisoesSelecionadas[inimigos[0].id];
    if (!primeira) return null;
    return inimigos.every((ini) => this.decisoesSelecionadas[ini.id] === primeira)
      ? primeira
      : null;
  }

  renderizar() {
    const listaEl = document.getElementById('lista-finalizacao-inimigos');
    const modal = document.getElementById('modal-finalizacao-combate');
    if (!listaEl || !this.sessaoAtual) return;

    const inimigos = this.sessaoAtual.inimigosDerrotados || [];
    const opcoesMeta = [
      { id: DECISOES_FINALIZACAO.MATAR, rotulo: '💀 Matar', classeTema: 'btn-finisher-matar' },
      { id: DECISOES_FINALIZACAO.DEIXAR_FUGIR, rotulo: '🏃 Deixar Fugir', classeTema: 'btn-finisher-fugir' },
      { id: DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE, rotulo: '💤 Deixar Inconsciente', classeTema: 'btn-finisher-inconsciente' }
    ];

    const unanime = this.obterDecisaoGlobalUnanime(inimigos);

    const barraLoteHtml =
      inimigos.length > 1
        ? `<div class="bloco-sub barra-lote-finisher" style="display:flex; gap:0.35rem; flex-wrap:wrap; align-items:center;">
             <strong style="font-size:0.78rem;">Aplicar a todos:</strong>
             ${opcoesMeta
               .map((op) => {
                 const ativa = unanime === op.id;
                 return `<button type="button"
                   class="btn-mini btn-finisher-opcao ${op.classeTema} ${ativa ? 'ativa btn-finisher-selecionada' : ''}"
                   aria-pressed="${ativa ? 'true' : 'false'}"
                   data-selecionada="${ativa ? 'true' : 'false'}"
                   data-finisher-todos="${op.id}">${op.rotulo}</button>`;
               })
               .join('')}
           </div>`
        : '';

    const linhasHtml = inimigos
      .map((ini) => {
        const atual = this.decisoesSelecionadas[ini.id];
        const botoes = opcoesMeta
          .map((op) => {
            const selecionada = atual === op.id;
            return `<button type="button"
              class="btn-mini btn-finisher-opcao ${op.classeTema} ${selecionada ? 'ativa btn-finisher-selecionada' : ''}"
              aria-pressed="${selecionada ? 'true' : 'false'}"
              data-selecionada="${selecionada ? 'true' : 'false'}"
              data-finisher-ini="${ini.id}"
              data-finisher-val="${op.id}">${selecionada ? '✔ ' : ''}${op.rotulo}</button>`;
          })
          .join('');
        return `
          <div class="linha-item-lista linha-finisher-inimigo" style="padding:0.45rem 0; border-bottom:1px solid #334155;">
            <span><strong>${ini.nome}</strong></span>
            <div style="display:flex; gap:0.3rem; flex-wrap:wrap;">${botoes}</div>
          </div>`;
      })
      .join('');

    listaEl.innerHTML = `
      ${barraLoteHtml}
      <div class="bloco-sub">${linhasHtml}</div>
      <div style="display:flex; justify-content:flex-end; margin-top:0.65rem;">
        <button type="button" id="btn-confirmar-finalizacao" class="btn-interagir">✅ Confirmar Destino dos Inimigos</button>
      </div>
    `;

    listaEl.querySelectorAll('[data-finisher-todos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.finisherTodos;
        for (const ini of inimigos) {
          this.decisoesSelecionadas[ini.id] = val;
        }
        this.renderizar();
      });
    });

    listaEl.querySelectorAll('[data-finisher-ini]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.decisoesSelecionadas[btn.dataset.finisherIni] = btn.dataset.finisherVal;
        this.renderizar();
      });
    });

    document.getElementById('btn-confirmar-finalizacao')?.addEventListener('click', async () => {
      const cb = this.sessaoAtual?.confirmarDecisoes;
      const decisoes = { ...this.decisoesSelecionadas };
      this.fechar();
      if (cb) await cb(decisoes);
    });

    if (modal) {
      this.app.menuNavigator?.ativarContexto?.({
        id: 'modal_finalizacao',
        container: modal,
        seletorItens: 'button:not([disabled])',
        permiteCancelar: false
      });
    }
  }
}
