import { AssetRegistry } from '../../rendering/assets/AssetRegistry.js';
import { AssetPathResolver } from '../../rendering/assets/AssetPathResolver.js';

export const CATEGORIAS_GALERIA = Object.freeze([
  { id: 'todas', rotulo: 'Todas (121)' },
  { id: 'terrain', rotulo: 'Terrenos (25)' },
  { id: 'vegetation', rotulo: 'Vegetação (44)' },
  { id: 'objects', rotulo: 'Objetos (33)' },
  { id: 'nature', rotulo: 'Natureza (9)' },
  { id: 'nautical', rotulo: 'Náuticos (6)' },
  { id: 'buildings', rotulo: 'Construções (4)' }
]);

export const GRUPOS_VISUAIS_GALERIA = Object.freeze([
  {
    id: 'tiles_repetiveis',
    titulo: '🟩 Tiles Repetíveis (Terreno Base)',
    classeBadge: 'galeria-badge-tile',
    filtro: (r) => r.tipoAsset === 'tile_repeatable'
  },
  {
    id: 'tiles_transicao',
    titulo: '🌊 Tiles de Transição & Bordas Costeiras',
    classeBadge: 'galeria-badge-transicao',
    filtro: (r) => r.tipoAsset === 'tile_transition'
  },
  {
    id: 'vegetacao',
    titulo: '🌴 Vegetação & Árvores',
    classeBadge: 'galeria-badge-vegetacao',
    filtro: (r) => r.tipoAsset === 'object' && r.categoriaBiblioteca === 'vegetation'
  },
  {
    id: 'objetos_natureza',
    titulo: '🪨 Objetos & Elementos Naturais',
    classeBadge: 'galeria-badge-objeto',
    filtro: (r) =>
      r.tipoAsset === 'object' &&
      (r.categoriaBiblioteca === 'objects' || r.categoriaBiblioteca === 'nature')
  },
  {
    id: 'nauticos',
    titulo: '⚓ Elementos Náuticos',
    classeBadge: 'galeria-badge-nautico',
    filtro: (r) => r.tipoAsset === 'object' && r.categoriaBiblioteca === 'nautical'
  },
  {
    id: 'construcoes',
    titulo: '🏠 Construções',
    classeBadge: 'galeria-badge-construcao',
    filtro: (r) => r.tipoAsset === 'object' && r.categoriaBiblioteca === 'buildings'
  }
]);

export const FUNDOS_TRANSPARENCIA = Object.freeze([
  { id: 'checker_dark', rotulo: 'Quadriculado Escuro' },
  { id: 'checker_light', rotulo: 'Quadriculado Claro' },
  { id: 'grass', rotulo: 'Fundo Grama' },
  { id: 'ocean', rotulo: 'Fundo Oceano' }
]);

/**
 * Galeria de visualização de assets pixel art para Modo Desenvolvedor (Etapa 22.2).
 *
 * Exibe os 121 assets da biblioteca lendas-assets-v1 diretamente a partir do
 * AssetRegistry + AssetPathResolver:
 * - Organizados por categoria e separados visualmente em Tiles, Objetos e Construções
 * - Nome do arquivo, ID, dimensões reais (px), tipo, anchor e padding
 * - Proporção original preservada (sem distorção quadrada)
 * - Fundo quadriculado configurável para inspecionar canal alpha/transparência
 * - Controle de zoom (25% a 300%) + painel de inspeção ampliada
 * - Sinalização clara dos 7 assets que requerem revisão manual.
 */
export class AssetGalleryController {
  constructor(devManager, bus = null) {
    this.devManager = devManager;
    this.bus = bus;
    this.pathResolver = new AssetPathResolver();
    this.registryLocal = null;

    this.categoriaAtiva = 'todas';
    this.grupoFiltro = 'todos';
    this.somenteRevisaoManual = false;
    this.somenteCorrigidos = false;
    this.buscaTexto = '';
    this.zoomPct = 100;
    this.fundoTransparencia = 'checker_dark';
    this.assetSelecionadoId = null;
    this.iniciado = false;
  }

  iniciar() {
    if (this.iniciado) return;
    this.iniciado = true;

    document.getElementById('btn-fechar-galeria-assets')?.addEventListener('click', () => {
      this.fecharModalAmplo();
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => {
        if (!this.devManager?.ativo) return;
        if (e.ctrlKey && e.shiftKey && e.code === 'KeyG') {
          e.preventDefault();
          this.alternarModalAmplo();
        } else if (e.code === 'Escape' && this.estaModalAmploAberto()) {
          this.fecharModalAmplo();
        }
      });
    }
  }

  obterRegistry() {
    const app = this.devManager?.app;
    const assetMgr = app?.phaserGame?.registry?.get?.('assetManager');
    if (assetMgr?.registry && assetMgr.registry.listarPorBiblioteca('lendas-assets-v1').length > 0) {
      return assetMgr.registry;
    }

    if (!this.registryLocal) {
      this.registryLocal = new AssetRegistry(this.pathResolver);
      const manifesto = app?.dataLoader?.cache?.assetManifest;
      if (manifesto) {
        this.registryLocal.carregarManifesto(manifesto);
      }
    }
    return this.registryLocal;
  }

  obterPlataformaAtual() {
    const pm = this.devManager?.app?.platformManager;
    if (pm?.isMobile?.()) return 'mobile';
    if (pm?.isDesktop?.()) return 'desktop';
    return 'web';
  }

  listarAssetsBiblioteca() {
    const reg = this.obterRegistry();
    return reg.listarPorBiblioteca('lendas-assets-v1');
  }

  obterAssetsFiltrados() {
    const todos = this.listarAssetsBiblioteca();
    const termo = this.buscaTexto.trim().toLowerCase();

    return todos.filter((a) => {
      if (this.categoriaAtiva !== 'todas' && a.categoriaBiblioteca !== this.categoriaAtiva) {
        return false;
      }
      if (this.somenteRevisaoManual && !a.revisaoManual) {
        return false;
      }
      if (this.somenteCorrigidos && !this.ehAssetCorrigido(a)) {
        return false;
      }
      if (this.grupoFiltro !== 'todos') {
        const grp = GRUPOS_VISUAIS_GALERIA.find((g) => g.id === this.grupoFiltro);
        if (grp && !grp.filtro(a)) return false;
      }
      if (termo) {
        const hay = `${a.id} ${a.nomeArquivo} ${a.categoriaBiblioteca || ''} ${a.subcategoria || ''} ${a.tipoAsset || ''}`.toLowerCase();
        if (!hay.includes(termo)) return false;
      }
      return true;
    });
  }

  ehAssetCorrigido(asset) {
    if (!asset?.auditoria) return false;
    if (
      ['corrigido', 'corrigido_com_observacao', 'metadados_corrigidos'].includes(
        asset.auditoria.status
      )
    ) {
      return true;
    }
    return Array.isArray(asset.auditoria.correcoesAplicadas) && asset.auditoria.correcoesAplicadas.length > 0;
  }

  definirZoom(novoPct) {
    this.zoomPct = Math.max(25, Math.min(300, Math.round(Number(novoPct) || 100)));
    return this.zoomPct;
  }

  estaModalAmploAberto() {
    const modal = document.getElementById('modal-galeria-assets');
    return Boolean(modal && !modal.classList.contains('oculto'));
  }

  abrirModalAmplo() {
    if (!this.devManager?.estaPermitido?.()) return;
    if (!this.devManager.ativo) {
      this.devManager.alternarModo(true);
    }
    const modal = document.getElementById('modal-galeria-assets');
    const body = document.getElementById('conteudo-galeria-assets-ampla');
    if (!modal || !body) return;
    modal.classList.remove('oculto');
    this.renderizarEm(body, { modoAmplo: true });
  }

  fecharModalAmplo() {
    document.getElementById('modal-galeria-assets')?.classList.add('oculto');
  }

  alternarModalAmplo() {
    if (this.estaModalAmploAberto()) this.fecharModalAmplo();
    else this.abrirModalAmplo();
  }

  calcularDimensoesExibicao(larguraReal, alturaReal, modoAmplo = false) {
    const escala = this.zoomPct / 100;
    const baseMax = modoAmplo ? 180 : 120;
    const fatorAjusteInicial =
      Math.max(larguraReal, alturaReal) > baseMax
        ? baseMax / Math.max(larguraReal, alturaReal)
        : 1;
    const w = Math.max(12, Math.round(larguraReal * fatorAjusteInicial * escala));
    const h = Math.max(12, Math.round(alturaReal * fatorAjusteInicial * escala));
    return { w, h };
  }

  renderizarEm(container, opcoes = {}) {
    if (!container) return;
    const modoAmplo = Boolean(opcoes.modoAmplo);
    const todos = this.listarAssetsBiblioteca();
    const filtrados = this.obterAssetsFiltrados();
    const totalRevisao = todos.filter((a) => a.revisaoManual).length;
    const totalCorrigidos = todos.filter((a) => this.ehAssetCorrigido(a)).length;
    const plataforma = this.obterPlataformaAtual();

    const botoesCatHtml = CATEGORIAS_GALERIA.map((c) => {
      const qtd =
        c.id === 'todas'
          ? todos.length
          : todos.filter((a) => a.categoriaBiblioteca === c.id).length;
      return `<button type="button" class="btn-mini ${
        this.categoriaAtiva === c.id ? 'ativa' : ''
      }" data-gal-cat="${c.id}">${c.rotulo.split('(')[0].trim()} (${qtd})</button>`;
    }).join('');

    const opcoesGrupoHtml = [
      `<option value="todos" ${this.grupoFiltro === 'todos' ? 'selected' : ''}>Todos os Tipos (Tiles, Objetos e Construções)</option>`,
      ...GRUPOS_VISUAIS_GALERIA.map(
        (g) => `<option value="${g.id}" ${this.grupoFiltro === g.id ? 'selected' : ''}>${g.titulo}</option>`
      )
    ].join('');

    const opcoesFundoHtml = FUNDOS_TRANSPARENCIA.map(
      (f) => `<option value="${f.id}" ${this.fundoTransparencia === f.id ? 'selected' : ''}>${f.rotulo}</option>`
    ).join('');

    const assetInsp = this.assetSelecionadoId
      ? todos.find((a) => a.id === this.assetSelecionadoId) || null
      : null;

    let inspetorHtml = '';
    if (assetInsp) {
      const srcInsp = this.pathResolver.resolverParaLoader(assetInsp.caminho, plataforma);
      const escalaInsp = this.zoomPct / 100;
      const wInsp = Math.max(16, Math.round(assetInsp.dimensoes.largura * escalaInsp));
      const hInsp = Math.max(16, Math.round(assetInsp.dimensoes.altura * escalaInsp));
      const bbox = assetInsp.sourceBboxInAtlas
        ? `(${assetInsp.sourceBboxInAtlas.x0}, ${assetInsp.sourceBboxInAtlas.y0}) → (${assetInsp.sourceBboxInAtlas.x1}, ${assetInsp.sourceBboxInAtlas.y1})`
        : 'N/A';

      inspetorHtml = `
        <div class="galeria-inspetor ${assetInsp.revisaoManual ? 'galeria-inspetor-alerta' : ''}">
          <div class="cabecalho-dialogo" style="margin-bottom:0.35rem;">
            <strong>🔎 ${assetInsp.nomeArquivo}</strong>
            <button type="button" class="btn-mini" data-gal-fechar-insp="1">✕ Fechar Detalhe</button>
          </div>
          <div class="galeria-inspetor-grid">
            <div class="galeria-preview-palco galeria-fundo-${this.fundoTransparencia}" style="min-height:140px; max-height:320px; overflow:auto;">
              <img
                src="${srcInsp}"
                alt="${assetInsp.id}"
                class="galeria-sprite-img"
                style="width:${wInsp}px; height:${hInsp}px;"
              />
            </div>
            <div class="galeria-inspetor-meta">
              <div><strong>ID:</strong> <code>${assetInsp.id}</code></div>
              <div><strong>Arquivo:</strong> <code>${assetInsp.nomeArquivo}</code></div>
              <div><strong>Caminho:</strong> <code>${assetInsp.caminho}</code></div>
              <div><strong>Dimensões Reais:</strong> ${assetInsp.dimensoes.largura} × ${assetInsp.dimensoes.altura} px</div>
              <div><strong>Tipo:</strong> ${assetInsp.tipoAsset} • <strong>Camada:</strong> ${assetInsp.camada}</div>
              <div><strong>Categoria / Sub:</strong> ${assetInsp.categoriaBiblioteca} / ${assetInsp.subcategoria}</div>
              <div><strong>Anchor:</strong> (${assetInsp.ancoragem.x}, ${assetInsp.ancoragem.y}) • <strong>Padding:</strong> ${assetInsp.padding} px</div>
              <div><strong>Alpha / Transparência:</strong> ${assetInsp.transparencia ? 'Sim (RGBA)' : 'Não'}</div>
              <div><strong>Atlas BBox:</strong> ${bbox}</div>
              <div><strong>Escala Recomendada (Grid 32px):</strong> ${assetInsp.escalaGridBase32 ?? 'N/A'} • <strong>Colisão:</strong> ${assetInsp.colisao?.solido ? `Sólido (${assetInsp.colisao.larguraTiles}×${assetInsp.colisao.alturaTiles})` : `Caminhável (${assetInsp.colisao?.larguraTiles || 1}×${assetInsp.colisao?.alturaTiles || 1})`}</div>
              <div><strong>Status Auditoria (22.3):</strong> <code>${assetInsp.auditoria?.status || 'nao_auditado'}</code>${
                assetInsp.auditoria?.dimensoesOriginais
                  ? ` (Antes: ${assetInsp.auditoria.dimensoesOriginais.largura}×${assetInsp.auditoria.dimensoesOriginais.altura} px)`
                  : ''
              }</div>
              ${
                (assetInsp.auditoria?.problemasIdentificados || []).length > 0
                  ? `<div class="galeria-audit-info"><strong>Problemas identificados:</strong> ${assetInsp.auditoria.problemasIdentificados.join(' • ')}</div>`
                  : ''
              }
              ${
                (assetInsp.auditoria?.correcoesAplicadas || []).length > 0
                  ? `<div class="galeria-audit-ok">✅ <strong>Correções aplicadas:</strong> ${assetInsp.auditoria.correcoesAplicadas.join(' • ')}</div>`
                  : ''
              }
              ${
                assetInsp.auditoria?.arquivoOriginalBackup
                  ? `<div><strong>Backup Original:</strong> <code>${assetInsp.auditoria.arquivoOriginalBackup}</code></div>`
                  : ''
              }
              ${
                assetInsp.revisaoManual
                  ? `<div class="galeria-alerta-revisao">⚠️ <strong>REVISÃO MANUAL NECESSÁRIA:</strong> ${assetInsp.notasRevisao}</div>`
                  : ''
              }
            </div>
          </div>
        </div>
      `;
    }

    const secoesHtml = GRUPOS_VISUAIS_GALERIA.map((grupo) => {
      const itensGrupo = filtrados.filter((a) => grupo.filtro(a));
      if (itensGrupo.length === 0) return '';

      const cardsHtml = itensGrupo
        .map((a) => {
          const src = this.pathResolver.resolverParaLoader(a.caminho, plataforma);
          const { w, h } = this.calcularDimensoesExibicao(a.dimensoes.largura, a.dimensoes.altura, modoAmplo);
          const selecionado = this.assetSelecionadoId === a.id;
          const statusAud = a.auditoria?.status || 'aprovado';
          const ehPngCorrigido = statusAud === 'corrigido' || statusAud === 'corrigido_com_observacao';
          const ehMetaCorrigido = statusAud === 'metadados_corrigidos';
          const badgeAuditoria = ehPngCorrigido
            ? `<span class="galeria-badge-corrigido" title="${(a.auditoria?.correcoesAplicadas || []).join(' | ').replace(/"/g, '&quot;')}">✅ Corrigido 22.3</span>`
            : ehMetaCorrigido
            ? `<span class="galeria-badge-meta" title="${(a.auditoria?.correcoesAplicadas || []).join(' | ').replace(/"/g, '&quot;')}">🔧 Meta 22.3</span>`
            : '';
          const badgeRevisao = a.revisaoManual
            ? `<span class="galeria-badge-revisao" title="${a.notasRevisao.replace(/"/g, '&quot;')}">⚠️ Revisão Manual</span>`
            : '';

          return `
            <div class="galeria-card ${a.revisaoManual ? 'galeria-card-revisao' : ''} ${
              ehPngCorrigido ? 'galeria-card-corrigido' : ''
            } ${
              selecionado ? 'galeria-card-selecionado' : ''
            }" data-gal-select="${a.id}" data-asset-id="${a.id}" data-revisao-manual="${a.revisaoManual ? 'true' : 'false'}" data-auditoria-status="${statusAud}">
              <div class="galeria-card-topo">
                <span class="galeria-badge-tipo ${grupo.classeBadge}">${a.tipoAsset}</span>
                ${badgeAuditoria}
                ${badgeRevisao}
              </div>
              <div class="galeria-card-palco galeria-fundo-${this.fundoTransparencia}">
                <img
                  src="${src}"
                  alt="${a.nomeArquivo}"
                  loading="lazy"
                  class="galeria-sprite-img"
                  style="width:${w}px; height:${h}px;"
                />
              </div>
              <div class="galeria-card-info">
                <strong class="galeria-nome-arquivo" title="${a.nomeArquivo}">${a.nomeArquivo}</strong>
                <small class="galeria-dimensoes">${a.dimensoes.largura} × ${a.dimensoes.altura} px • ${a.subcategoria || a.categoria}</small>
                ${
                  a.revisaoManual
                    ? `<small class="galeria-nota-curta">${a.notasRevisao}</small>`
                    : ''
                }
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <section class="galeria-secao" data-gal-secao="${grupo.id}">
          <div class="galeria-secao-cabecalho">
            <strong>${grupo.titulo}</strong>
            <span class="badge-pontos">${itensGrupo.length} sprite(s)</span>
          </div>
          <div class="galeria-grid">${cardsHtml}</div>
        </section>
      `;
    }).join('');

    container.innerHTML = `
      <div class="galeria-toolbar">
        <div class="galeria-toolbar-linha">
          <strong>🖼️ Biblioteca Pixel Art (lendas-assets-v1) — ${filtrados.length}/${todos.length} exibidos</strong>
          <div style="display:flex; gap:0.3rem; flex-wrap:wrap;">
            ${
              !modoAmplo
                ? `<button type="button" class="btn-mini" data-gal-expandir="1" style="border-color:#38bdf8; color:#38bdf8;">⛶ Abrir Galeria Ampla</button>`
                : ''
            }
            <button type="button" class="btn-mini ${
              this.somenteCorrigidos ? 'ativa' : ''
            }" data-gal-toggle-corrigidos="1" style="border-color:#22c55e; color:#86efac;">
              ✅ Corrigidos 22.3 (${totalCorrigidos})
            </button>
            <button type="button" class="btn-mini ${
              this.somenteRevisaoManual ? 'ativa' : ''
            }" data-gal-toggle-revisao="1" style="border-color:#f59e0b; color:#facc15;">
              ⚠️ Revisão Manual (${totalRevisao})
            </button>
          </div>
        </div>

        <div class="galeria-toolbar-filtros">${botoesCatHtml}</div>

        <div class="galeria-toolbar-controles">
          <input type="text" class="galeria-busca-input" data-gal-busca="1" placeholder="Buscar por nome, ID ou subcategoria..." value="${this.buscaTexto.replace(/"/g, '&quot;')}" />
          <select class="select-mini-dev" data-gal-grupo="1">${opcoesGrupoHtml}</select>
          <select class="select-mini-dev" data-gal-fundo="1" title="Fundo de visualização de transparência">${opcoesFundoHtml}</select>
          <div class="galeria-zoom-grupo">
            <button type="button" class="btn-mini" data-gal-zoom-delta="-25" title="Reduzir zoom">−</button>
            <input type="range" min="25" max="300" step="25" value="${this.zoomPct}" data-gal-zoom-range="1" style="width:76px;" />
            <button type="button" class="btn-mini" data-gal-zoom-delta="25" title="Ampliar zoom">+</button>
            <span class="galeria-zoom-valor">${this.zoomPct}%</span>
          </div>
        </div>
      </div>

      ${inspetorHtml}

      <div class="galeria-secoes-lista">
        ${secoesHtml || '<div class="bloco-sub" style="text-align:center; color:#94a3b8;">Nenhum asset encontrado para os filtros atuais.</div>'}
      </div>
    `;

    const rerender = () => this.renderizarEm(container, opcoes);

    container.querySelectorAll('[data-gal-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.categoriaAtiva = btn.dataset.galCat;
        rerender();
      });
    });

    container.querySelector('[data-gal-toggle-revisao]')?.addEventListener('click', () => {
      this.somenteRevisaoManual = !this.somenteRevisaoManual;
      if (this.somenteRevisaoManual) this.somenteCorrigidos = false;
      rerender();
    });

    container.querySelector('[data-gal-toggle-corrigidos]')?.addEventListener('click', () => {
      this.somenteCorrigidos = !this.somenteCorrigidos;
      if (this.somenteCorrigidos) this.somenteRevisaoManual = false;
      rerender();
    });

    container.querySelector('[data-gal-expandir]')?.addEventListener('click', () => {
      this.abrirModalAmplo();
    });

    container.querySelector('[data-gal-grupo]')?.addEventListener('change', (e) => {
      this.grupoFiltro = e.target.value;
      rerender();
    });

    container.querySelector('[data-gal-fundo]')?.addEventListener('change', (e) => {
      this.fundoTransparencia = e.target.value;
      rerender();
    });

    const inputBusca = container.querySelector('[data-gal-busca]');
    inputBusca?.addEventListener('input', (e) => {
      this.buscaTexto = e.target.value;
      rerender();
      const novoInput = container.querySelector('[data-gal-busca]');
      if (novoInput) {
        novoInput.focus();
        novoInput.setSelectionRange?.(novoInput.value.length, novoInput.value.length);
      }
    });

    container.querySelectorAll('[data-gal-zoom-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.definirZoom(this.zoomPct + Number(btn.dataset.galZoomDelta));
        rerender();
      });
    });

    container.querySelector('[data-gal-zoom-range]')?.addEventListener('input', (e) => {
      this.definirZoom(Number(e.target.value));
      rerender();
    });

    container.querySelector('[data-gal-fechar-insp]')?.addEventListener('click', () => {
      this.assetSelecionadoId = null;
      rerender();
    });

    container.querySelectorAll('[data-gal-select]').forEach((card) => {
      card.addEventListener('click', () => {
        this.assetSelecionadoId = card.dataset.galSelect;
        rerender();
      });
    });
  }
}
