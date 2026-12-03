/**
 * Controla a interface do Estaleiro / Loja de Embarcações:
 * - Exibe todos os barcos disponíveis com representação visual, specs e preço
 * - Informa claramente falta de Berries ou propriedade prévia
 * - Exige confirmação explícita antes de gastar Berries
 * - Integrada ao KeyboardMenuNavigator para uso completo por teclado e mouse.
 */
export class ShipShopModalController {
  constructor(app, bus = null) {
    this.app = app;
    this.bus = bus;
    this.modeloEmConfirmacao = null;
  }

  iniciar() {
    document.getElementById('btn-fechar-estaleiro')?.addEventListener('click', () => this.fechar());
    this.bus?.on('ui:abrir_estaleiro', () => this.abrir());
  }

  abrir() {
    this.modeloEmConfirmacao = null;
    const modal = document.getElementById('modal-estaleiro-navios');
    if (!modal) return;
    modal.classList.remove('oculto');
    this.renderizar();
  }

  fechar() {
    this.modeloEmConfirmacao = null;
    document.getElementById('modal-estaleiro-navios')?.classList.add('oculto');
    this.app.menuNavigator?.desativarContexto?.('modal_estaleiro');
  }

  renderizar() {
    const listaEl = document.getElementById('lista-navios-estaleiro');
    const berriesEl = document.getElementById('estaleiro-berries-atual');
    const feedbackEl = document.getElementById('estaleiro-feedback');
    const modal = document.getElementById('modal-estaleiro-navios');
    if (!listaEl || !this.app.shipShopService) return;

    const jogador = this.app.playerService.obterEstado();
    if (berriesEl) {
      berriesEl.textContent = `Seus Berries: ฿ ${(jogador.berries || 0).toLocaleString('pt-BR')}`;
    }

    const ofertas = this.app.shipShopService.listarOfertas(jogador);
    if (ofertas.length === 0) {
      listaEl.innerHTML = '<p style="color:#f87171;">Nenhuma embarcação encontrada no catálogo do Estaleiro.</p>';
      return;
    }
    const possuidos = ofertas.filter((o) => o.jaPossui);
    const resumoFrotaHtml = possuidos.length > 0
      ? `<div class="bloco-sub" style="border-color:#22c55e; margin-bottom:0.5rem;">
           <strong>⚓ Suas Embarcações (${possuidos.length}):</strong>
           <small style="color:#cbd5e1;"> ${possuidos.map((p) => (p.ehAtivo ? `${p.nome} (Ativa)` : p.nome)).join(' • ')}</small>
         </div>`
      : '';
    listaEl.innerHTML = resumoFrotaHtml + ofertas
      .map((of) => {
        const corCasco = of.aparencia?.corCasco || '#78350f';
        const corVela = of.aparencia?.corVela || '#f8fafc';
        const confirmando = this.modeloEmConfirmacao === of.id;

        let acoesHtml = '';
        if (of.ehAtivo) {
          acoesHtml = `<span class="badge-possuido">⚓ Embarcação Ativa</span>`;
        } else if (of.jaPossui) {
          acoesHtml = `<button type="button" class="btn-mini" data-equipar-navio="${of.id}">Usar Embarcação</button>`;
        } else if (confirmando) {
          acoesHtml = `
            <div style="display:flex; gap:0.35rem; flex-wrap:wrap; align-items:center;">
              <span style="font-size:0.76rem; color:#fde047;">Confirmar compra por ฿ ${of.preco.toLocaleString('pt-BR')}?</span>
              <button type="button" class="btn-interagir" data-confirmar-navio="${of.id}">✅ Confirmar Compra</button>
              <button type="button" class="btn-fechar" data-cancelar-confirm-navio="1">Cancelar</button>
            </div>`;
        } else {
          acoesHtml = `
            <button type="button" class="btn-interagir ${of.podeComprar ? '' : 'btn-opcao-desabilitada'}"
              data-selecionar-navio="${of.id}" ${of.podeComprar ? '' : 'disabled'}>
              ${of.podeComprar ? `Comprar — ฿ ${of.preco.toLocaleString('pt-BR')}` : of.motivoIndisponivel}
            </button>`;
        }

        return `
          <div class="bloco-sub card-navio-estaleiro">
            <div style="display:flex; gap:0.75rem; align-items:center;">
              <div class="miniatura-navio" style="background:${corCasco}; border-top:10px solid ${corVela};" aria-hidden="true">⛵</div>
              <div style="flex:1;">
                <strong>${of.nome}</strong> <small style="color:#facc15;">(${of.tipo.toUpperCase()})</small>
                <p style="margin:0.15rem 0; font-size:0.78rem; color:#cbd5e1;">${of.descricao}</p>
                <small style="color:#94a3b8;">
                  Casco: ${of.resistencia} • Velocidade: ${of.velocidade} • Armadura: ${of.armaduraCasco} • Tripulação: ${of.capacidadeTripulacao} • Carga: ${of.capacidadeCarga}t • Suprimentos: ${of.capacidadeSuprimentos}
                </small>
              </div>
            </div>
            <div style="margin-top:0.45rem; display:flex; justify-content:flex-end;">
              ${acoesHtml}
            </div>
          </div>`;
      })
      .join('');

    listaEl.querySelectorAll('[data-selecionar-navio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modeloEmConfirmacao = btn.dataset.selecionarNavio;
        this.renderizar();
      });
    });

    listaEl.querySelectorAll('[data-cancelar-confirm-navio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modeloEmConfirmacao = null;
        this.renderizar();
      });
    });

    listaEl.querySelectorAll('[data-confirmar-navio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.app.shipShopService.comprarNavio(btn.dataset.confirmarNavio);
        this.modeloEmConfirmacao = null;
        if (feedbackEl) {
          feedbackEl.style.color = res.ok ? '#4ade80' : '#f87171';
          feedbackEl.textContent = res.ok ? res.mensagem : res.motivo;
        }
        this.renderizar();
      });
    });

    listaEl.querySelectorAll('[data-equipar-navio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.app.shipShopService.equiparNavioAdquirido(btn.dataset.equiparNavio);
        if (feedbackEl) {
          feedbackEl.style.color = res.ok ? '#38bdf8' : '#f87171';
          feedbackEl.textContent = res.ok ? res.mensagem : res.motivo;
        }
        this.renderizar();
      });
    });

    if (modal) {
      this.app.menuNavigator?.ativarContexto?.({
        id: 'modal_estaleiro',
        container: modal,
        seletorItens: 'button:not([disabled])',
        permiteCancelar: true,
        onCancelar: () => this.fechar()
      });
    }
  }
}
