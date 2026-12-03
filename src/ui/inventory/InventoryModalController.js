import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { GRUPOS_INVENTARIO } from '../../systems/inventory/InventorySystem.js';

const ABAS_INVENTARIO = Object.freeze([
  { id: GRUPOS_INVENTARIO.TODOS, rotulo: 'Todos' },
  { id: GRUPOS_INVENTARIO.CONSUMIVEIS, rotulo: 'Consumíveis' },
  { id: GRUPOS_INVENTARIO.EQUIPAMENTOS, rotulo: 'Equipamentos' },
  { id: GRUPOS_INVENTARIO.MATERIAIS, rotulo: 'Materiais' },
  { id: GRUPOS_INVENTARIO.MISSAO, rotulo: 'Missão' },
  { id: GRUPOS_INVENTARIO.ESPECIAIS, rotulo: 'Especiais' }
]);

const ICONE_CATEGORIA = Object.freeze({
  consumivel: '🍖',
  arma: '⚔️',
  armadura: '🛡️',
  acessorio: '🧭',
  material: '🪵',
  ingrediente: '🐟',
  missao: '📜',
  quest_item: '📜',
  akuma_no_mi: '🍎',
  especial: '✨'
});

/**
 * Interface dedicada e completa do Inventário do Jogador:
 * - Acessível pelo botão "🎒 Inventário" na HUD ou pelos atalhos I / B
 * - Organiza itens por categorias (Todos, Consumíveis, Equipamentos, Materiais, Missão, Especiais)
 * - Exibe slots equipados, nome, quantidade, descrição, bônus/efeitos e ações reais
 * - Integrada ao InventorySystem, EquipmentSystem, PlayerStateService e KeyboardMenuNavigator.
 */
export class InventoryModalController {
  constructor(app, bus = null) {
    this.app = app;
    this.bus = bus;
    this.categoriaAtiva = GRUPOS_INVENTARIO.TODOS;
    this.frutaAguardandoConfirmacao = null;
    this.iniciado = false;
  }

  iniciar() {
    if (this.iniciado) return;
    this.iniciado = true;

    document.getElementById('btn-abrir-inventario')?.addEventListener('click', () => this.alternar());
    document.getElementById('btn-fechar-inventario')?.addEventListener('click', () => this.fechar());

    this.bus?.on('ui:abrir_inventario', () => this.alternar());
    this.bus?.on(EVENTOS_JOGO.INVENTARIO_ATUALIZADO, () => {
      if (this.estaAberto()) this.renderizar();
    });
    this.bus?.on(EVENTOS_JOGO.JOGADOR_ESTADO_ATUALIZADO, () => {
      if (this.estaAberto()) this.renderizar();
    });
  }

  estaAberto() {
    const modal = document.getElementById('modal-inventario');
    return Boolean(modal && !modal.classList.contains('oculto'));
  }

  alternar() {
    if (this.estaAberto()) this.fechar();
    else this.abrir();
  }

  abrir(categoria = null) {
    if (categoria) this.categoriaAtiva = categoria;
    this.frutaAguardandoConfirmacao = null;
    const modal = document.getElementById('modal-inventario');
    if (!modal) return;
    modal.classList.remove('oculto');
    this.renderizar();
  }

  fechar() {
    this.frutaAguardandoConfirmacao = null;
    document.getElementById('modal-inventario')?.classList.add('oculto');
    this.app.menuNavigator?.desativarContexto?.('modal_inventario');
  }

  formatarEfeitoOuBonus(item) {
    const partes = [];
    if (item.efeito?.hp) partes.push(`+${item.efeito.hp} HP`);
    if (item.efeito?.energia) partes.push(`+${item.efeito.energia} Energia`);
    if (item.efeito?.suprimentos) partes.push(`+${item.efeito.suprimentos}% Suprimentos`);
    if (item.bonus) {
      for (const [k, v] of Object.entries(item.bonus)) {
        partes.push(`+${v} ${k.toUpperCase()}`);
      }
    }
    return partes.join(' • ');
  }

  renderizar() {
    const modal = document.getElementById('modal-inventario');
    const abasEl = document.getElementById('inventario-abas-categorias');
    const equipadosEl = document.getElementById('inventario-slots-equipados');
    const listaEl = document.getElementById('inventario-lista-itens');
    const resumoEl = document.getElementById('inventario-resumo-status');
    const feedbackEl = document.getElementById('inventario-feedback');
    if (!modal || !listaEl || !this.app.playerService) return;

    const jogador = this.app.playerService.obterEstado();
    const invSystem = this.app.inventorySystem;

    if (resumoEl) {
      resumoEl.textContent = `HP: ${jogador.hpAtual}/${jogador.hpMax} • EN: ${jogador.energiaAtual}/${jogador.energiaMax} • Berries: ฿ ${(jogador.berries || 0).toLocaleString('pt-BR')} • Suprimentos: ${jogador.suprimentos}%`;
    }

    if (abasEl) {
      abasEl.innerHTML = ABAS_INVENTARIO.map((aba) => {
        const qtd = invSystem
          ? invSystem.listarPorCategoria(jogador, aba.id).length
          : (jogador.inventario || []).length;
        const ativa = this.categoriaAtiva === aba.id;
        return `<button type="button" class="btn-aba-campanha ${ativa ? 'ativa' : ''}" data-inv-cat="${aba.id}">${aba.rotulo} (${qtd})</button>`;
      }).join('');

      abasEl.querySelectorAll('[data-inv-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.categoriaAtiva = btn.dataset.invCat;
          this.renderizar();
        });
      });
    }

    if (equipadosEl) {
      const eq = jogador.equipamentos || {};
      equipadosEl.innerHTML = ['arma', 'armadura', 'acessorio']
        .map((slot) => {
          const item = eq[slot];
          return `
            <div class="slot-equipado-card">
              <small style="color:#94a3b8; text-transform:uppercase;">${slot}</small>
              <strong>${item ? item.nome : 'Vazio'}</strong>
              ${item ? `<button type="button" class="btn-mini" data-inv-unequip="${slot}">Desequipar</button>` : ''}
            </div>`;
        })
        .join('');

      equipadosEl.querySelectorAll('[data-inv-unequip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = this.app.equipmentSystem?.desequipar(jogador, btn.dataset.invUnequip);
          this.app.playerService.notificarAtualizacao();
          if (feedbackEl && res?.mensagem) {
            feedbackEl.style.color = '#38bdf8';
            feedbackEl.textContent = res.mensagem;
          }
          this.renderizar();
        });
      });
    }

    const itens = invSystem
      ? invSystem.listarPorCategoria(jogador, this.categoriaAtiva)
      : (jogador.inventario || []).filter((i) => (i.quantidade ?? 0) > 0);

    if (itens.length === 0) {
      listaEl.innerHTML = `<div class="bloco-sub" style="text-align:center; color:#94a3b8;">Nenhum item encontrado nesta categoria.</div>`;
    } else {
      listaEl.innerHTML = itens
        .map((item) => {
          const icone = ICONE_CATEGORIA[item.categoria] || '📦';
          const detalhe = this.formatarEfeitoOuBonus(item);
          let botoesHtml = '';

          if (item.categoria === 'akuma_no_mi') {
            const confirmando = this.frutaAguardandoConfirmacao === item.frutaId;
            botoesHtml = confirmando
              ? `<button type="button" class="btn-mini" style="border-color:#ef4444; color:#ef4444;" data-inv-confirm-fruit="${item.frutaId}">Confirmar Consumo</button>
                 <button type="button" class="btn-mini" data-inv-cancel-fruit="1">Cancelar</button>`
              : `<button type="button" class="btn-mini" data-inv-consume-fruit="${item.frutaId}">🍎 Consumir</button>`;
          } else if (item.categoria === 'consumivel') {
            botoesHtml = `<button type="button" class="btn-interagir" data-inv-use="${item.id}">Usar</button>`;
          } else if (item.slot) {
            botoesHtml = `<button type="button" class="btn-mini" data-inv-equip="${item.id}">Equipar</button>`;
          }

          return `
            <div class="bloco-sub card-item-inventario">
              <div class="linha-item-lista" style="border:none;">
                <div>
                  <strong>${icone} ${item.nome}</strong>
                  <span class="badge-qtd-item">x${item.quantidade}</span>
                  <small style="color:#94a3b8;"> • ${String(item.categoria || 'item').toUpperCase()}</small>
                </div>
                <div style="display:flex; gap:0.3rem;">${botoesHtml}</div>
              </div>
              ${item.descricao ? `<small style="color:#cbd5e1; display:block;">${item.descricao}</small>` : ''}
              ${detalhe ? `<small style="color:#4ade80; display:block; margin-top:0.15rem;">Efeito: ${detalhe}</small>` : ''}
            </div>`;
        })
        .join('');

      listaEl.querySelectorAll('[data-inv-use]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = this.app.inventorySystem?.usarConsumivel(jogador, btn.dataset.invUse);
          this.app.playerService.notificarAtualizacao();
          if (feedbackEl && res) {
            feedbackEl.style.color = res.ok ? '#4ade80' : '#f87171';
            feedbackEl.textContent = res.mensagem;
          }
          if (res?.ok) {
            this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: `🎒 ${res.mensagem}` });
          }
          this.renderizar();
        });
      });

      listaEl.querySelectorAll('[data-inv-equip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = this.app.equipmentSystem?.equipar(jogador, btn.dataset.invEquip);
          this.app.playerService.notificarAtualizacao();
          if (feedbackEl && res) {
            feedbackEl.style.color = res.ok ? '#38bdf8' : '#f87171';
            feedbackEl.textContent = res.mensagem;
          }
          this.renderizar();
        });
      });

      listaEl.querySelectorAll('[data-inv-consume-fruit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.frutaAguardandoConfirmacao = btn.dataset.invConsumeFruit;
          this.renderizar();
        });
      });

      listaEl.querySelectorAll('[data-inv-cancel-fruit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.frutaAguardandoConfirmacao = null;
          this.renderizar();
        });
      });

      listaEl.querySelectorAll('[data-inv-confirm-fruit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const frutaId = btn.dataset.invConfirmFruit;
          this.frutaAguardandoConfirmacao = null;
          const res = this.app.devilFruitManager?.consumirFruta(jogador, frutaId);
          this.app.playerService.notificarAtualizacao();
          if (feedbackEl && res) {
            feedbackEl.style.color = res.ok ? '#c084fc' : '#f87171';
            feedbackEl.textContent = res.ok ? `🍎 Você consumiu ${res.fruta?.nome}!` : res.motivo;
          }
          this.renderizar();
        });
      });
    }

    this.app.menuNavigator?.ativarContexto?.({
      id: 'modal_inventario',
      container: modal,
      seletorItens: 'button:not([disabled])',
      permiteCancelar: true,
      onCancelar: () => this.fechar()
    });
  }
}
