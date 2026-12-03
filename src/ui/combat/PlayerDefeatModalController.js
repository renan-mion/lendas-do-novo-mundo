/**
 * Controla a tela obrigatória de Morte / Game Over quando o HP do personagem chega a 0:
 * - Integra as Universal Features do D&DF Expanded Handbook:
 *   • "Não Abandonarei Meus Sonhos" (1d20, 12+ levanta com 1 HP e retoma o combate!)
 *   • "Ponto de Sonho" (converte uma falha de morte em sucesso, levantando com 1 HP!)
 * - Caso a sobrevivência falhe ou não seja usada, oferece as 3 decisões clássicas:
 *   1. Carregar Último Save (quando houver save disponível)
 *   2. Retornar à Vila com penalidade de Berries e recuperação parcial
 *   3. Voltar ao Menu Principal (para iniciar Novo Jogo ou carregar outro save)
 */
export class PlayerDefeatModalController {
  constructor(app, bus = null) {
    this.app = app;
    this.bus = bus;
    this.sessaoAtual = null;
    this.iniciado = false;
  }

  iniciar() {
    if (this.iniciado) return;
    this.iniciado = true;

    this.bus?.on('combate:jogador_derrotado', (payload) => {
      this.abrir(payload);
    });
  }

  async existeSaveDisponivel() {
    if (this.app.saveManager?.existeAlgumSave) {
      if (await this.app.saveManager.existeAlgumSave()) return true;
    }
    if (this.app.storage?.existeSave) {
      return Boolean(this.app.storage.existeSave());
    }
    return false;
  }

  async abrir(payload) {
    this.sessaoAtual = payload;
    const modal = document.getElementById('modal-derrota-jogador');
    const resumoEl = document.getElementById('derrota-resumo-texto');
    const acoesEl = document.getElementById('derrota-acoes');

    if (!modal || !acoesEl) {
      payload.resolverDerrota?.('ressurgir_vila');
      return;
    }

    const temSave = await this.existeSaveDisponivel();
    const podeNaoDesisto =
      Boolean(payload.podeTentarNaoDesisto) && typeof payload.tentarNaoAbandonarSonhos === 'function';
    const pontosSonho = payload.pontosSonho || 0;
    const podeSonhoDireto =
      !podeNaoDesisto &&
      pontosSonho > 0 &&
      typeof payload.usarPontoSonhoParaSobreviver === 'function';

    if (resumoEl) {
      resumoEl.textContent = `${payload.nomeJogador || 'Seu personagem'} atingiu 0 HP após o ataque de ${payload.derrotadoPor || 'inimigos hostis'} e caiu inconsciente no campo de batalha.`;
    }

    const botoesSobrevivenciaHtml = `
      ${
        podeNaoDesisto
          ? `<button type="button" id="btn-derrota-nao-desisto" class="btn-interagir">
              🔥 Não Abandonarei Meus Sonhos! (Rolar 1d20 — 12+ levanta com 1 HP)
            </button>`
          : ''
      }
      <button type="button" id="btn-derrota-ponto-sonho" class="btn-interagir ${podeSonhoDireto ? '' : 'oculto'}" ${podeSonhoDireto ? '' : 'disabled'}>
        🌟 Gastar 1 Ponto de Sonho (${pontosSonho} disp. — Levantar com 1 HP)
      </button>
    `;

    acoesEl.innerHTML = `
      ${botoesSobrevivenciaHtml}
      <button type="button" id="btn-derrota-carregar-save" class="btn-interagir ${temSave ? '' : 'btn-opcao-desabilitada'}" ${temSave ? '' : 'disabled'}>
        📂 Carregar Último Save${temSave ? '' : ' (Indisponível)'}
      </button>
      <button type="button" id="btn-derrota-ressurgir-vila" class="btn-opcao">
        🏥 Ser Resgatado na Vila (-20% Berries, retorna com 50% HP)
      </button>
      <button type="button" id="btn-derrota-menu-principal" class="btn-fechar">
        🏴‍☠️ Voltar ao Menu Principal
      </button>
    `;

    const btnNaoDesisto = document.getElementById('btn-derrota-nao-desisto');
    const btnSonho = document.getElementById('btn-derrota-ponto-sonho');

    btnNaoDesisto?.addEventListener('click', () => {
      const res = this.sessaoAtual?.tentarNaoAbandonarSonhos?.();
      if (!res) return;

      if (res.sucesso) {
        this.fechar();
        return;
      }

      btnNaoDesisto.disabled = true;
      btnNaoDesisto.classList.add('btn-opcao-desabilitada');
      btnNaoDesisto.textContent = `💔 Rolou ${res.rolagem}/20 (precisava 12+)`;

      if (resumoEl && res.log) {
        resumoEl.textContent = res.log;
      }

      if (
        res.podeConverterComSonho &&
        btnSonho &&
        typeof this.sessaoAtual?.usarPontoSonhoParaSobreviver === 'function'
      ) {
        btnSonho.classList.remove('oculto');
        btnSonho.disabled = false;
      }
    });

    btnSonho?.addEventListener('click', () => {
      const res = this.sessaoAtual?.usarPontoSonhoParaSobreviver?.();
      if (res?.sucesso) {
        this.fechar();
      }
    });

    document.getElementById('btn-derrota-carregar-save')?.addEventListener('click', async () => {
      if (!temSave) return;
      const resolver = this.sessaoAtual?.resolverDerrota;
      this.fechar();
      resolver?.('carregar_save');
      await this.app.hudController?.carregarCampanhaSalva?.();
    });

    document.getElementById('btn-derrota-ressurgir-vila')?.addEventListener('click', () => {
      const resolver = this.sessaoAtual?.resolverDerrota;
      this.fechar();
      resolver?.('ressurgir_vila');
    });

    document.getElementById('btn-derrota-menu-principal')?.addEventListener('click', () => {
      const resolver = this.sessaoAtual?.resolverDerrota;
      this.fechar();
      resolver?.('menu_principal');
      this.app.hudController?.mainMenu?.abrir?.();
    });

    modal.classList.remove('oculto');
    this.app.menuNavigator?.ativarContexto?.({
      id: 'modal_derrota',
      container: modal,
      seletorItens: 'button:not([disabled]):not(.oculto)',
      permiteCancelar: false
    });
  }

  fechar() {
    this.sessaoAtual = null;
    document.getElementById('modal-derrota-jogador')?.classList.add('oculto');
    this.app.menuNavigator?.desativarContexto?.('modal_derrota');
  }
}
