import { PRESETS_RESOLUCAO_DEV } from '../responsive/ViewportProfileResolver.js';
import { AssetGalleryController } from './AssetGalleryController.js';

/**
 * Interface do Painel de Desenvolvedor:
 * - Ativação via atalho F9 ou botão Dev
 * - Badge visual "MODO DESENVOLVEDOR ATIVO"
 * - Abas organizadas: Personagem (Haki & Akuma no Mi), Progressão, Teletransporte e Combate/Debug
 * - Possibilidade de fechar o painel sem desativar o modo de teste e restaurar estado original.
 */
export class DevModePanelController {
  constructor(devManager, bus = null) {
    this.devManager = devManager;
    this.bus = bus;
    this.abaAtiva = 'poderes';
    this.assetGallery = new AssetGalleryController(devManager, bus);
  }

  iniciar() {
    if (!this.devManager.estaPermitido()) {
      document.getElementById('btn-abrir-dev-mode')?.classList.add('oculto');
      return;
    }

    document.getElementById('btn-abrir-dev-mode')?.addEventListener('click', () => {
      if (!this.devManager.ativo) {
        this.devManager.alternarModo(true);
      }
      this.abrirPainel();
    });

    document.getElementById('btn-fechar-dev-painel')?.addEventListener('click', () => {
      this.fecharPainel();
    });

    document.getElementById('btn-desativar-dev-mode')?.addEventListener('click', () => {
      this.devManager.alternarModo(false);
      this.fecharPainel();
    });

    document.getElementById('btn-restaurar-estado-dev')?.addEventListener('click', () => {
      this.devManager.restaurarEstadoAnteriorJogador();
      this.renderizarConteudo();
    });

    document.querySelectorAll('.btn-aba-dev').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.abaAtiva = btn.dataset.devAba;
        this.renderizarConteudo();
      });
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => {
        const atalho = this.devManager.config?.atalhoTeclado || 'F9';
        if (e.code === atalho) {
          e.preventDefault();
          const ativo = this.devManager.alternarModo();
          if (ativo) this.abrirPainel();
          else this.fecharPainel();
        }
      });
    }

    this.assetGallery.iniciar();

    this.bus?.on('dev:modo_alterado', ({ ativo }) => {
      const badge = document.getElementById('badge-dev-mode-ativo');
      badge?.classList.toggle('oculto', !ativo);
      if (!ativo) this.assetGallery.fecharModalAmplo();
    });
  }

  abrirPainel() {
    const modal = document.getElementById('painel-modo-desenvolvedor');
    modal?.classList.remove('oculto');
    this.renderizarConteudo();
  }

  fecharPainel() {
    document.getElementById('painel-modo-desenvolvedor')?.classList.add('oculto');
  }

  renderizarConteudo() {
    const container = document.getElementById('conteudo-dev-mode');
    if (!container) return;

    document.querySelectorAll('.btn-aba-dev').forEach((b) => {
      b.classList.toggle('ativa', b.dataset.devAba === this.abaAtiva);
    });

    if (this.abaAtiva === 'poderes') this.renderizarAbaPoderes(container);
    if (this.abaAtiva === 'progressao') this.renderizarAbaProgressao(container);
    if (this.abaAtiva === 'teleporte') this.renderizarAbaTeleporte(container);
    if (this.abaAtiva === 'combate_debug') this.renderizarAbaCombateDebug(container);
    if (this.abaAtiva === 'galeria_assets') this.assetGallery.renderizarEm(container, { modoAmplo: false });
  }

  renderizarAbaPoderes(container) {
    const jogador = this.devManager.app?.playerService?.obterEstado?.();
    const tiposHaki = this.devManager.listarTiposHaki();
    const frutas = this.devManager.listarAkumaNoMi();

    const hakiRows = tiposHaki
      .map((t) => {
        const atual = (jogador?.haki || []).find((h) => h.id === t.id);
        const ativo = Boolean(atual);
        const dom = atual?.nivelDominio || 1;
        return `
          <div class="linha-item-lista">
            <span><strong>${t.nomeCurto || t.nome}</strong> ${ativo ? `(Domínio Nv.${dom})` : '(Inativo)'}</span>
            <div style="display:flex; gap:0.25rem;">
              <select data-dev-haki-lvl="${t.id}" class="select-mini-dev">
                ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${dom === n ? 'selected' : ''}>Nv.${n}</option>`).join('')}
              </select>
              <button type="button" class="btn-mini" data-dev-haki-toggle="${t.id}" data-ativo="${ativo ? '1' : '0'}">
                ${ativo ? 'Desativar' : 'Ativar'}
              </button>
            </div>
          </div>`;
      })
      .join('');

    const frutaAtualId = jogador?.akumaNoMi?.id || '';
    const domFrutaAtual = jogador?.akumaNoMi?.dominio?.nivelAtual || 1;
    const opcoesFrutas = frutas
      .map(
        (f) =>
          `<option value="${f.id}" ${frutaAtualId === f.id ? 'selected' : ''}>${f.nome} [${f.categoria}]</option>`
      )
      .join('');

    container.innerHTML = `
      <div class="bloco-sub">
        <strong>⚡ Controle de Haki</strong>
        ${hakiRows}
      </div>
      <div class="bloco-sub">
        <strong>🍎 Controle de Akuma no Mi</strong>
        <div class="grid-2-compacto" style="margin-top:0.35rem;">
          <select id="dev-select-fruta">
            <option value="">-- Nenhuma Akuma no Mi --</option>
            ${opcoesFrutas}
          </select>
          <select id="dev-select-fruta-dominio">
            ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${domFrutaAtual === n ? 'selected' : ''}>Domínio Nv.${n}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex; gap:0.4rem; margin-top:0.45rem;">
          <button type="button" class="btn-interagir" id="btn-dev-aplicar-fruta">Conceder / Trocar Fruta</button>
          <button type="button" class="btn-fechar" id="btn-dev-remover-fruta">Remover Fruta</button>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-dev-haki-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hakiId = btn.dataset.devHakiToggle;
        const jaAtivo = btn.dataset.ativo === '1';
        const lvlSel = container.querySelector(`[data-dev-haki-lvl="${hakiId}"]`);
        const lvl = Number(lvlSel?.value || 1);
        this.devManager.definirHaki(hakiId, !jaAtivo, lvl);
        this.renderizarConteudo();
      });
    });

    container.querySelectorAll('[data-dev-haki-lvl]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const hakiId = sel.dataset.devHakiLvl;
        this.devManager.definirHaki(hakiId, true, Number(sel.value));
        this.renderizarConteudo();
      });
    });

    document.getElementById('btn-dev-aplicar-fruta')?.addEventListener('click', () => {
      const fId = document.getElementById('dev-select-fruta')?.value || '';
      const dom = Number(document.getElementById('dev-select-fruta-dominio')?.value || 1);
      this.devManager.concederOuTrocarAkumaNoMi(fId, dom);
      this.renderizarConteudo();
    });

    document.getElementById('btn-dev-remover-fruta')?.addEventListener('click', () => {
      this.devManager.removerAkumaNoMi();
      this.renderizarConteudo();
    });
  }

  renderizarAbaProgressao(container) {
    const j = this.devManager.app?.playerService?.obterEstado?.();
    const itensCatalogo = this.devManager.app?.inventorySystem?.catalogo || [];

    container.innerHTML = `
      <div class="bloco-sub">
        <strong>📈 Nível, Experiência e Recursos</strong>
        <div class="grid-2-compacto">
          <label class="campo-coluna">Nível Atual
            <input type="number" id="dev-input-nivel" min="1" max="80" value="${j?.nivel || 1}" />
          </label>
          <label class="campo-coluna">Adicionar Berries
            <input type="number" id="dev-input-berries" value="10000" />
          </label>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-top:0.45rem;">
          <button type="button" class="btn-mini" id="btn-dev-aplicar-nivel">Definir Nível</button>
          <button type="button" class="btn-mini" id="btn-dev-add-xp">+500 XP</button>
          <button type="button" class="btn-mini" id="btn-dev-add-berries">+Berries</button>
          <button type="button" class="btn-mini" id="btn-dev-recuperar-tudo">Restaurar HP/EN/Suprimentos</button>
          <button type="button" class="btn-mini" id="btn-dev-desbloquear-habs">Desbloquear Habilidades</button>
        </div>
      </div>
      <div class="bloco-sub">
        <strong>🎒 Conceder Item do Catálogo</strong>
        <div style="display:flex; gap:0.35rem; margin-top:0.3rem;">
          <select id="dev-select-item" style="flex:1;">
            ${itensCatalogo.map((it) => `<option value="${it.id}">${it.nome} (${it.categoria})</option>`).join('')}
          </select>
          <button type="button" class="btn-mini" id="btn-dev-add-item">Adicionar</button>
        </div>
      </div>
    `;

    document.getElementById('btn-dev-aplicar-nivel')?.addEventListener('click', () => {
      const nv = Number(document.getElementById('dev-input-nivel')?.value || 1);
      this.devManager.aplicarProgressaoDev({ nivel: nv });
      this.renderizarConteudo();
    });
    document.getElementById('btn-dev-add-xp')?.addEventListener('click', () => {
      this.devManager.aplicarProgressaoDev({ xpDelta: 500 });
      this.renderizarConteudo();
    });
    document.getElementById('btn-dev-add-berries')?.addEventListener('click', () => {
      const val = Number(document.getElementById('dev-input-berries')?.value || 0);
      this.devManager.aplicarProgressaoDev({ berriesDelta: val });
      this.renderizarConteudo();
    });
    document.getElementById('btn-dev-recuperar-tudo')?.addEventListener('click', () => {
      this.devManager.aplicarProgressaoDev({ recuperarTudo: true });
      this.renderizarConteudo();
    });
    document.getElementById('btn-dev-desbloquear-habs')?.addEventListener('click', () => {
      this.devManager.aplicarProgressaoDev({ desbloquearTodasHabilidades: true });
      this.renderizarConteudo();
    });
    document.getElementById('btn-dev-add-item')?.addEventListener('click', () => {
      const itemId = document.getElementById('dev-select-item')?.value;
      if (itemId) this.devManager.aplicarProgressaoDev({ itemId });
    });
  }

  renderizarAbaTeleporte(container) {
    const destinos = this.devManager.listarDestinosTeletransporte();
    const j = this.devManager.app?.playerService?.obterEstado?.();

    container.innerHTML = `
      <div class="bloco-sub">
        <strong>🧭 Teletransporte Direto (Mapas, Regiões, Interiores e POIs)</strong>
        <div style="display:flex; gap:0.35rem; margin-top:0.35rem;">
          <select id="dev-select-destino" style="flex:1;">
            ${destinos.map((d) => `<option value="${d.id}">${d.rotulo}</option>`).join('')}
          </select>
          <button type="button" class="btn-interagir" id="btn-dev-ir-destino">Ir</button>
        </div>
        <div style="display:flex; gap:0.35rem; align-items:center; margin-top:0.45rem;">
          <input type="number" id="dev-coord-x" value="${j?.posicaoIlha?.x ?? 60}" style="width:70px;" />
          <input type="number" id="dev-coord-y" value="${j?.posicaoIlha?.y ?? 60}" style="width:70px;" />
          <button type="button" class="btn-mini" id="btn-dev-ir-coord">Mover (X, Y)</button>
          <button type="button" class="btn-mini" id="btn-dev-voltar-pos">↩️ Posição Anterior</button>
        </div>
        <p id="dev-tp-feedback" style="margin-top:0.35rem; font-size:0.75rem; color:#fde047;"></p>
      </div>
    `;

    const setFeedback = (msg, erro = false) => {
      const el = document.getElementById('dev-tp-feedback');
      if (!el) return;
      el.style.color = erro ? '#f87171' : '#4ade80';
      el.textContent = msg;
    };

    document.getElementById('btn-dev-ir-destino')?.addEventListener('click', () => {
      const idSel = document.getElementById('dev-select-destino')?.value;
      const dest = destinos.find((d) => d.id === idSel);
      if (dest) {
        const res = this.devManager.teletransportar(dest.payload);
        if (!res.ok) {
          setFeedback(res.motivo, true);
          return;
        }
        this.fecharPainel();
      }
    });

    document.getElementById('btn-dev-ir-coord')?.addEventListener('click', () => {
      const x = Number(document.getElementById('dev-coord-x')?.value);
      const y = Number(document.getElementById('dev-coord-y')?.value);
      const res = this.devManager.teletransportar({ destinoTipo: 'coordenadas', x, y });
      if (!res.ok) {
        setFeedback(`⚠️ ${res.motivo}`, true);
      } else {
        setFeedback(`✅ Teletransportado para (${res.x}, ${res.y}) — ${res.infoTerreno?.nomeTerreno || 'Terra'}.`, false);
      }
    });

    document.getElementById('btn-dev-voltar-pos')?.addEventListener('click', () => {
      this.devManager.retornarPosicaoAnterior();
    });
  }

  renderizarAbaCombateDebug(container) {
    const encAtivo = !this.devManager.app?.worldEventManager?.encontrosDesabilitadosDev;
    const ov = this.devManager.overlaysDebug;

    container.innerHTML = `
      <div class="bloco-sub">
        <strong>⚔️ Emboscadas & Combate de Teste</strong>
        <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-top:0.35rem;">
          <button type="button" class="btn-mini" id="btn-dev-toggle-enc">${encAtivo ? 'Desativar Emboscadas' : 'Ativar Emboscadas'}</button>
          <button type="button" class="btn-mini" id="btn-dev-forcar-emboscada">Forçar Emboscada Agora</button>
          <select id="dev-select-inimigo">
            <option value="patrulha_marinha">Patrulha da Marinha</option>
            <option value="bando_pirata">Bando Pirata</option>
            <option value="abordagem_naval">Abordagem Naval</option>
          </select>
          <button type="button" class="btn-mini" id="btn-dev-iniciar-combate">Iniciar Combate</button>
          <button type="button" class="btn-mini" id="btn-dev-vencer-combate">Vencer Combate Ativo</button>
        </div>
      </div>
      <div class="bloco-sub">
        <strong>🔍 Inspeção Técnica do Mapa</strong>
        <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-top:0.35rem;">
          <button type="button" class="btn-mini" data-dev-ov="coordenadas">Coordenadas: ${ov.coordenadas ? 'ON' : 'OFF'}</button>
          <button type="button" class="btn-mini" data-dev-ov="colisoes">Colisões: ${ov.colisoes ? 'ON' : 'OFF'}</button>
          <button type="button" class="btn-mini" data-dev-ov="interacoes">Interações: ${ov.interacoes ? 'ON' : 'OFF'}</button>
          <button type="button" class="btn-mini" data-dev-ov="identificadores">IDs NPCs/POIs: ${ov.identificadores ? 'ON' : 'OFF'}</button>
        </div>
      </div>
      <div class="bloco-sub">
        <strong>📱 Simulador de Resolução & Orientação (Desktop / Android)</strong>
        <div style="display:flex; flex-wrap:wrap; gap:0.3rem; margin-top:0.35rem;">
          ${Object.values(PRESETS_RESOLUCAO_DEV)
            .map(
              (pr) =>
                `<button type="button" class="btn-mini ${
                  this.devManager.app?.responsiveLayout?.simulacaoAtiva?.presetId === pr.id ? 'ativa' : ''
                }" data-dev-sim-tela="${pr.id}">${pr.rotulo}</button>`
            )
            .join('')}
          <button type="button" class="btn-mini" id="btn-dev-sim-reset" style="border-color:#f59e0b; color:#f59e0b;">↩️ Tela Real</button>
        </div>
      </div>
    `;

    document.getElementById('btn-dev-toggle-enc')?.addEventListener('click', () => {
      this.devManager.alternarEncontrosAleatorios(!encAtivo);
      this.renderizarConteudo();
    });
    document.getElementById('btn-dev-forcar-emboscada')?.addEventListener('click', () => {
      this.devManager.forcarEmboscada();
      this.fecharPainel();
    });
    document.getElementById('btn-dev-iniciar-combate')?.addEventListener('click', () => {
      const tipo = document.getElementById('dev-select-inimigo')?.value || 'patrulha_marinha';
      this.devManager.iniciarCombateTeste(tipo);
      this.fecharPainel();
    });
    document.getElementById('btn-dev-vencer-combate')?.addEventListener('click', () => {
      this.devManager.encerrarCombateAtual(true);
      this.fecharPainel();
    });

    container.querySelectorAll('[data-dev-ov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.devManager.alternarOverlayDebug(btn.dataset.devOv);
        this.renderizarConteudo();
      });
    });

    container.querySelectorAll('[data-dev-sim-tela]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.devManager.app?.responsiveLayout?.aplicarSimulacao?.(btn.dataset.devSimTela);
        this.renderizarConteudo();
      });
    });

    document.getElementById('btn-dev-sim-reset')?.addEventListener('click', () => {
      this.devManager.app?.responsiveLayout?.limparSimulacao?.();
      this.renderizarConteudo();
    });
  }
}
