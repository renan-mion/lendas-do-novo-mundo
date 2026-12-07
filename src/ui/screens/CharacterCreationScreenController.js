import { CharacterCreationService, NOMES_ATRIBUTOS } from '../../systems/character/CharacterCreationService.js';
import { AppearanceManager } from '../../entities/character/appearance/AppearanceManager.js';
import { BackgroundAndDreamService } from '../../systems/character/BackgroundAndDreamService.js';
import { CharacterAppearancePreviewRenderer } from '../../rendering/animation/CharacterAppearancePreviewRenderer.js';
import { ZoroWanoDemoService, MODOS_DEMO_ZORO } from '../../rendering/animation/ZoroWanoDemoService.js';
import {
  RACAS_BIBLIOTECA_RACIAL,
  ehRacaSuportadaBibliotecaRacial,
  listarRoupasLateraisPorCategoria,
  obterRoupaLateralPorId,
  obterRoupaLateralPadraoPorCategoria,
  obterCaracteristicasPadraoPorRaca,
  resolverCorpoBaseCompartilhado
} from '../../entities/character/appearance/RacialLibraryCatalog.js';
import { CHAVES_CENAS } from '../../core/SceneManager.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';

const NOMES_CABELOS = Object.freeze({
  cabelo_curto: 'Curto Clássico',
  cabelo_espetado: 'Espetado Rebelde',
  cabelo_longo: 'Longo Solto',
  cabelo_rabo: 'Rabo de Cavalo',
  careca: 'Sem Cabelo',
  cabelo_antenas_ceu: 'Antenas Celestiais',
  juba_mink: 'Juba Selvagem',
  cabelo_topete_aco: 'Topete Reforçado'
});

const ROTULOS_ANIMACAO_DEMO = Object.freeze({
  parado: 'Parado',
  caminhada: 'Caminhada',
  corrida: 'Corrida',
  ataque: 'Ataque',
  dano: 'Dano',
  morte: 'Morte'
});

const ROTULOS_DIRECAO_DEMO = Object.freeze({
  baixo: '▼ Baixo',
  cima: '▲ Cima',
  esquerda: '◀ Esquerda',
  direita: '▶ Direita',
  indeterminada: '● Solo'
});

const ROTULOS_CATEGORIA_DEMO = Object.freeze({
  hair: '💇 Cabelos',
  headgear: '🏴 Bandanas',
  face: '👁️ Rostos',
  bottom: '👖 Calças / Hakama',
  footwear: '🩴 Calçados',
  accessories: '🎗️ Acessórios',
  weapons: '⚔️ Armas'
});

const NOMES_ROSTOS = Object.freeze({
  rosto_determinado: 'Olhar Determinado',
  rosto_sereno: 'Expressão Serena',
  rosto_cicatriz: 'Cicatriz de Batalha',
  rosto_feroz: 'Presas Ferozes',
  rosto_tatuagem_shandia: 'Marca Tribal Shandia',
  rosto_focinho_mink: 'Focinho Mink',
  rosto_visor_ciborgue: 'Visor Cibernético'
});

/**
 * Controla o modal/tela de Criação de Personagem em HTML/CSS,
 * aplicando restrições raciais de pele/cabelo/roupas e renderizando
 * pré-visualização em camadas sincronizada com o motor do jogo.
 */
export class CharacterCreationScreenController {
  constructor(app, bus, opcoes = {}) {
    this.app = app;
    this.bus = bus;
    this.appearanceManager = app.appearanceManager || new AppearanceManager();
    this.identityService = app.identityService || new BackgroundAndDreamService();
    this.previewRenderer = new CharacterAppearancePreviewRenderer(this.appearanceManager, {
      racialComposer: opcoes.racialComposer || null,
      carregarImagemFn: opcoes.carregarImagemFn
    });
    this.caracteristicasRaciaisSelecionadas = {};
    this.sequenciaPreview = 0;
    this.zoroDemoService =
      opcoes.zoroDemoService ||
      new ZoroWanoDemoService({
        platformManager: app?.platformManager || null,
        carregarImagemFn: opcoes.carregarImagemFn
      });
    this.modoDemoZoroAtivo = false;
    this.carregandoDemoZoro = false;
    this.timerAnimDemoZoro = null;
    this.creationService = null;
    this.atributosBase = null;
    this.pontosDisponiveis = 8;
  }

  abrir() {
    const cache = this.app.dataLoader.cache;
    if (!cache) return;

    this.creationService = new CharacterCreationService(
      cache,
      this.app.routeManager,
      this.app.abilityManager,
      this.appearanceManager,
      this.identityService
    );
    this.atributosBase = this.creationService.criarAtributosBase();
    this.pontosDisponiveis = this.creationService.pontosIniciais;

    this.popularSeletores(cache);
    this.atualizarOpcoesRaciais();
    this.renderizarAtributos();
    this.atualizarResumo();

    if (this.modoDemoZoroAtivo) {
      this.sairDemonstracaoZoro();
    }

    const btnContinuar = document.getElementById('btn-continuar-save-criacao');
    if (btnContinuar) {
      btnContinuar.classList.toggle('oculto', !this.app.storage?.existeSave?.());
    }
    document.getElementById('modal-criacao-personagem')?.classList.remove('oculto');
  }

  fechar() {
    if (this.modoDemoZoroAtivo) {
      this.sairDemonstracaoZoro();
    }
    document.getElementById('modal-criacao-personagem')?.classList.add('oculto');
  }

  registrarEventos() {
    document.getElementById('btn-abrir-criacao')?.addEventListener('click', () => this.abrir());
    document.getElementById('btn-fechar-criacao')?.addEventListener('click', () => this.fechar());

    document.getElementById('criacao-grade-atributos')?.addEventListener('click', (e) => {
      if (!e.target.classList.contains('btn-attr')) return;
      const attr = e.target.dataset.attr;
      const acao = e.target.dataset.acao;

      if (acao === 'aumentar' && this.pontosDisponiveis > 0 && this.atributosBase[attr] < 16) {
        this.atributosBase[attr] += 1;
        this.pontosDisponiveis -= 1;
      } else if (acao === 'diminuir' && this.atributosBase[attr] > 8) {
        this.atributosBase[attr] -= 1;
        this.pontosDisponiveis += 1;
      }
      this.renderizarAtributos();
      this.atualizarResumo();
    });

    document.getElementById('criacao-raca')?.addEventListener('change', () => {
      this.atualizarOpcoesRaciais();
      this.renderizarAtributos();
      this.atualizarResumo();
    });

    ['criacao-rota', 'criacao-mar', 'criacao-classe', 'criacao-subraca', 'criacao-background', 'criacao-sonho'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', () => {
        this.renderizarAtributos();
        this.atualizarResumo();
      });
    });

    [
      'criacao-genero',
      'criacao-preview-direcao',
      'criacao-preview-animacao',
      'criacao-cor-pele',
      'criacao-roupa-top',
      'criacao-roupa-bottom',
      'criacao-roupa-footwear'
    ].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', () => {
        if (id === 'criacao-genero') {
          this.atualizarResumoCorpoLateral();
        }
        this.atualizarPreview();
      });
    });

    document.getElementById('btn-confirmar-criacao')?.addEventListener('click', () => {
      this.confirmarCriacao();
    });

    document.getElementById('btn-continuar-save-criacao')?.addEventListener('click', () => {
      this.fechar();
      document.getElementById('btn-carregar-jogo')?.click();
    });

    // Demonstração isolada do Zoro Wano (Etapa 24.8)
    document.getElementById('btn-gerar-zoro-exemplo')?.addEventListener('click', () => {
      this.abrirDemonstracaoZoro();
    });
    document.getElementById('btn-sair-demo-zoro')?.addEventListener('click', () => {
      this.sairDemonstracaoZoro();
    });
    document.getElementById('btn-demo-zoro-modo-anim')?.addEventListener('click', () => {
      this.alternarModoDemoZoro(MODOS_DEMO_ZORO.ANIMACAO_REFERENCIA);
    });
    document.getElementById('btn-demo-zoro-modo-pecas')?.addEventListener('click', () => {
      this.alternarModoDemoZoro(MODOS_DEMO_ZORO.PECAS_MODULARES);
    });
    document.getElementById('btn-demo-zoro-frame-prev')?.addEventListener('click', () => {
      this.pararReproducaoDemoZoro();
      this.zoroDemoService.avancarFrameAnimacao(-1);
      this.atualizarPreviewDemoZoro();
    });
    document.getElementById('btn-demo-zoro-frame-next')?.addEventListener('click', () => {
      this.pararReproducaoDemoZoro();
      this.zoroDemoService.avancarFrameAnimacao(1);
      this.atualizarPreviewDemoZoro();
    });
    document.getElementById('btn-demo-zoro-play-toggle')?.addEventListener('click', () => {
      this.alternarReproducaoDemoZoro();
    });
    document.getElementById('demo-zoro-select-peca')?.addEventListener('change', (e) => {
      const cat = this.zoroDemoService.obterEstadoAtual().categoriaPecaAtiva;
      this.zoroDemoService.selecionarPeca(cat, e.target.value);
      this.renderizarPaletasDemoZoro();
      this.atualizarPreviewDemoZoro();
    });
    document.getElementById('btn-demo-zoro-restaurar-cores')?.addEventListener('click', () => {
      this.restaurarCoresDemoZoro();
    });
  }

  // ==========================================================================
  // DEMONSTRAÇÃO ISOLADA DO ZORO WANO (ETAPA 24.8)
  // ==========================================================================
  definirStatusDemoZoro(mensagem, cor = '#fde68a') {
    const el = document.getElementById('demo-zoro-status');
    if (el) {
      el.style.color = cor;
      el.textContent = mensagem;
    }
  }

  async abrirDemonstracaoZoro() {
    if (this.carregandoDemoZoro) {
      return { ok: false, ignoradoPorConcorrencia: true };
    }

    const btnGerar = document.getElementById('btn-gerar-zoro-exemplo');
    const painelDemo = document.getElementById('criacao-demo-zoro-painel');
    const formNormal = document.getElementById('criacao-formulario-normal');
    const textoOriginalBtn = btnGerar?.textContent || '⚔️ GERAR ZORO DE EXEMPLO';

    this.carregandoDemoZoro = true;
    if (btnGerar) {
      btnGerar.disabled = true;
      btnGerar.textContent = '⏳ Carregando Zoro Wano...';
    }
    this.definirStatusDemoZoro('⏳ Carregando assets reais do Zoro Wano...', '#fde68a');

    try {
      const res = await this.zoroDemoService.iniciarDemonstracao();
      if (!res.ok) {
        this.definirStatusDemoZoro(`⚠️ Não foi possível carregar a demonstração: ${res.erro}`, '#f87171');
        painelDemo?.classList.remove('oculto');
        return { ok: false, erro: res.erro };
      }

      this.modoDemoZoroAtivo = true;
      formNormal?.classList.add('oculto');
      painelDemo?.classList.remove('oculto');

      const badgeEl = document.getElementById('demo-zoro-badge');
      if (badgeEl) badgeEl.textContent = res.rotulo || 'PERSONAGEM DE EXEMPLO — ZORO WANO';

      this.renderizarControlesDemoZoro();
      const resRender = await this.atualizarPreviewDemoZoro();
      if (!resRender.ok) {
        this.definirStatusDemoZoro(`⚠️ Erro ao renderizar prévia: ${resRender.erro}`, '#f87171');
        return { ok: false, erro: resRender.erro };
      }

      this.definirStatusDemoZoro(
        '✅ Demonstração carregada com assets reais. Alterações aqui não afetam o personagem em criação.',
        '#4ade80'
      );
      return { ok: true, presetId: res.presetId };
    } finally {
      this.carregandoDemoZoro = false;
      if (btnGerar) {
        btnGerar.disabled = false;
        btnGerar.textContent = textoOriginalBtn;
      }
    }
  }

  sairDemonstracaoZoro() {
    this.pararReproducaoDemoZoro();
    this.modoDemoZoroAtivo = false;
    const liberados = this.zoroDemoService.liberarRecursosTemporarios();

    document.getElementById('criacao-demo-zoro-painel')?.classList.add('oculto');
    document.getElementById('criacao-formulario-normal')?.classList.remove('oculto');
    this.definirStatusDemoZoro('', '#fde68a');
    this.atualizarPreview();
    return { ok: true, ...liberados };
  }

  alternarModoDemoZoro(novoModo) {
    if (!this.zoroDemoService.definirModo(novoModo)) return false;
    if (novoModo !== MODOS_DEMO_ZORO.ANIMACAO_REFERENCIA) {
      this.pararReproducaoDemoZoro();
    }
    this.renderizarControlesDemoZoro();
    this.atualizarPreviewDemoZoro();
    return true;
  }

  pararReproducaoDemoZoro() {
    if (this.timerAnimDemoZoro !== null) {
      clearInterval(this.timerAnimDemoZoro);
      this.timerAnimDemoZoro = null;
    }
    const btnPlay = document.getElementById('btn-demo-zoro-play-toggle');
    if (btnPlay) btnPlay.textContent = '▶ Reproduzir';
  }

  alternarReproducaoDemoZoro() {
    if (this.timerAnimDemoZoro !== null) {
      this.pararReproducaoDemoZoro();
      return false;
    }
    const btnPlay = document.getElementById('btn-demo-zoro-play-toggle');
    if (btnPlay) btnPlay.textContent = '⏸ Pausar';
    this.timerAnimDemoZoro = setInterval(() => {
      if (!this.modoDemoZoroAtivo) {
        this.pararReproducaoDemoZoro();
        return;
      }
      this.zoroDemoService.avancarFrameAnimacao(1);
      this.atualizarPreviewDemoZoro();
    }, 240);
    return true;
  }

  async restaurarCoresDemoZoro() {
    this.zoroDemoService.restaurarCoresOriginais();
    this.renderizarPaletasDemoZoro();
    await this.atualizarPreviewDemoZoro();
    this.definirStatusDemoZoro('↩️ Cores originais restauradas.', '#38bdf8');
    return true;
  }

  renderizarControlesDemoZoro() {
    const estado = this.zoroDemoService.obterEstadoAtual();
    const ehAnim = estado.modo === MODOS_DEMO_ZORO.ANIMACAO_REFERENCIA;

    document.getElementById('btn-demo-zoro-modo-anim')?.classList.toggle('ativa', ehAnim);
    document.getElementById('btn-demo-zoro-modo-pecas')?.classList.toggle('ativa', !ehAnim);
    document.getElementById('demo-zoro-bloco-animacoes')?.classList.toggle('oculto', !ehAnim);
    document.getElementById('demo-zoro-bloco-pecas')?.classList.toggle('oculto', ehAnim);

    // 1. Estados de animação reais disponíveis
    const estadosEl = document.getElementById('demo-zoro-estados-anim');
    if (estadosEl) {
      const anims = this.zoroDemoService.listarAnimacoesDisponiveis();
      estadosEl.innerHTML = anims
        .map((a) => {
          const ativa = estado.estadoAnimacao === a.id ? 'ativa' : '';
          return `<button type="button" class="btn-mini ${ativa}" data-demo-anim="${a.id}">${ROTULOS_ANIMACAO_DEMO[a.id] || a.id} (${a.totalFrames})</button>`;
        })
        .join('');
      estadosEl.querySelectorAll('[data-demo-anim]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.zoroDemoService.definirAnimacao(btn.dataset.demoAnim);
          this.renderizarControlesDemoZoro();
          this.atualizarPreviewDemoZoro();
        });
      });
    }

    // 2. Direções reais disponíveis para o estado selecionado (nunca inventa direções!)
    const dirsEl = document.getElementById('demo-zoro-direcoes-anim');
    if (dirsEl) {
      const dirs = this.zoroDemoService.obterDirecoesParaAnimacao(estado.estadoAnimacao);
      dirsEl.innerHTML = dirs
        .map((d) => {
          const ativa = estado.direcao === d ? 'ativa' : '';
          return `<button type="button" class="btn-mini ${ativa}" data-demo-dir="${d}">${ROTULOS_DIRECAO_DEMO[d] || d}</button>`;
        })
        .join('');
      dirsEl.querySelectorAll('[data-demo-dir]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.zoroDemoService.definirDirecao(btn.dataset.demoDir);
          this.renderizarControlesDemoZoro();
          this.atualizarPreviewDemoZoro();
        });
      });
    }

    // 3. Categorias modulares aprovadas (exclui body e top que ainda não possuem peças aprovadas)
    const catsEl = document.getElementById('demo-zoro-categorias-pecas');
    if (catsEl) {
      const cats = this.zoroDemoService.listarCategoriasModularesDisponiveis();
      catsEl.innerHTML = cats
        .map((c) => {
          const ativa = estado.categoriaPecaAtiva === c.categoria ? 'ativa' : '';
          return `<button type="button" class="btn-mini ${ativa}" data-demo-cat="${c.categoria}">${ROTULOS_CATEGORIA_DEMO[c.categoria] || c.categoria} (${c.totalPecas})</button>`;
        })
        .join('');
      catsEl.querySelectorAll('[data-demo-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.zoroDemoService.definirCategoriaPeca(btn.dataset.demoCat);
          this.renderizarControlesDemoZoro();
          this.atualizarPreviewDemoZoro();
        });
      });
    }

    // 4. Seletor de peças aprovadas da categoria ativa
    const selPeca = document.getElementById('demo-zoro-select-peca');
    if (selPeca) {
      const pecas = this.zoroDemoService.listarPecasDaCategoria(estado.categoriaPecaAtiva);
      const ativa = this.zoroDemoService.obterPecaAtiva(estado.categoriaPecaAtiva);
      selPeca.innerHTML = pecas
        .map((p) => `<option value="${p.id}" ${ativa?.id === p.id ? 'selected' : ''}>${p.nome}${p.recolorivel ? ' 🎨' : ' (Fixa)'}</option>`)
        .join('');
    }

    // 5. Paletas & regiões recoloríveis
    this.renderizarPaletasDemoZoro();

    // 6. Limitações conhecidas explícitas
    const limEl = document.getElementById('demo-zoro-limitacoes');
    if (limEl) {
      const preset = this.zoroDemoService.obterPreset();
      limEl.innerHTML = (preset.limitacoesConhecidas || []).map((t) => `<li>${t}</li>`).join('');
    }
  }

  renderizarPaletasDemoZoro() {
    const box = document.getElementById('demo-zoro-paletas-container');
    if (!box) return;
    const estado = this.zoroDemoService.obterEstadoAtual();
    const cat = estado.categoriaPecaAtiva;
    const peca = this.zoroDemoService.obterPecaAtiva(cat);

    if (!peca || !peca.recolorivel) {
      box.innerHTML = `<small style="color:#94a3b8;">Esta peça possui cor fixa (sem máscara de recoloração habilitada).</small>`;
      return;
    }

    const paletas = this.zoroDemoService.obterPaletasParaCategoria(cat);
    const regioes = Object.entries(peca.regioes || {});
    const selCat = estado.paletaPorCategoria?.[cat] || {};

    box.innerHTML = regioes
      .map(([regKey, regMeta]) => {
        const atual = selCat[regKey] || 'original';
        const swatches = paletas
          .map((pal) => {
            const ativa = atual === pal.id ? 'ativa' : '';
            return `<button type="button" class="btn-cor-editor ${ativa}" data-demo-reg="${regKey}" data-demo-pal="${pal.id}"><span class="swatch-cor" style="background:${pal.corPrincipal}"></span>${pal.nome}</button>`;
          })
          .join('');

        const customInput = regMeta.permitirCorPersonalizada
          ? `<label style="display:inline-flex; align-items:center; gap:0.25rem; font-size:0.74rem; color:#cbd5e1; margin-left:0.25rem;">Personalizada: <input type="color" data-demo-custom-reg="${regKey}" value="${atual.startsWith('#') ? atual : regMeta.corOriginal || '#22c55e'}" /></label>`
          : `<small style="color:#94a3b8; display:block; margin-top:0.2rem;">Paleta controlada pela raça (cor livre desabilitada).</small>`;

        return `
          <div style="margin-top:0.35rem;">
            <strong style="font-size:0.76rem; color:#fde68a;">${regMeta.nome || regKey} (Canal ${regMeta.canal})</strong>
            <div class="editor-grade-cores" style="margin-top:0.25rem;">${swatches}${customInput}</div>
          </div>`;
      })
      .join('');

    box.querySelectorAll('[data-demo-pal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.zoroDemoService.selecionarCor(cat, btn.dataset.demoPal, btn.dataset.demoReg);
        if (res.ok) {
          this.renderizarPaletasDemoZoro();
          this.atualizarPreviewDemoZoro();
        }
      });
    });

    box.querySelectorAll('[data-demo-custom-reg]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const res = this.zoroDemoService.selecionarCor(cat, inp.value, inp.dataset.demoCustomReg);
        if (res.ok) {
          this.renderizarPaletasDemoZoro();
          this.atualizarPreviewDemoZoro();
        }
      });
    });
  }

  async atualizarPreviewDemoZoro() {
    const canvas = document.getElementById('demo-zoro-preview-canvas');
    if (!canvas) return { ok: false, erro: 'Canvas da demonstração não encontrado.' };

    const res = await this.zoroDemoService.renderizarNoCanvas(canvas);
    const estado = this.zoroDemoService.obterEstadoAtual();
    const legendaEl = document.getElementById('demo-zoro-legenda-preview');
    const frameInfoEl = document.getElementById('demo-zoro-frame-info');

    if (estado.modo === MODOS_DEMO_ZORO.ANIMACAO_REFERENCIA) {
      const frames = this.zoroDemoService.obterFramesAtuais();
      const idx = frames.length > 0 ? (estado.frameIndex % frames.length) + 1 : 0;
      if (frameInfoEl) frameInfoEl.textContent = `Frame ${idx}/${frames.length}`;
      if (legendaEl) {
        legendaEl.textContent = `${ROTULOS_ANIMACAO_DEMO[estado.estadoAnimacao] || estado.estadoAnimacao} • ${ROTULOS_DIRECAO_DEMO[estado.direcao] || estado.direcao} (144×144)`;
      }
    } else if (res.ok && res.peca) {
      if (legendaEl) {
        legendaEl.textContent = `${res.peca.nome} (${res.peca.dimensoes.largura}×${res.peca.dimensoes.altura})${res.recolorido ? ' • Recolorida' : ' • Original'}`;
      }
    }
    return res;
  }

  popularSeletores(cache) {
    const preencher = (id, lista, mapFn) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      sel.innerHTML = '';
      lista.forEach((item) => {
        const opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = mapFn(item);
        sel.appendChild(opt);
      });
    };

    preencher('criacao-mar', Object.values(cache.mundo.mares), (m) => m.nome);
    const racasAtivas = (cache.racasClasses.racas || []).filter((r) =>
      RACAS_BIBLIOTECA_RACIAL.includes(r.id)
    );
    preencher('criacao-raca', racasAtivas.length > 0 ? racasAtivas : cache.racasClasses.racas, (r) => r.nome);
    preencher('criacao-classe', cache.racasClasses.classes, (c) => c.nome);
    preencher('criacao-background', this.identityService.listarBackgrounds(), (b) => b.nome);
    preencher('criacao-sonho', this.identityService.listarSonhos(), (s) => s.nome);
    preencher(
      'criacao-rota',
      this.creationService.routeManager.listarRotasJogaveis(),
      (rota) => rota.nome
    );
  }

  obterRacaIdAtual() {
    return document.getElementById('criacao-raca')?.value || 'humano';
  }

  atualizarOpcoesRaciais() {
    const racaId = this.obterRacaIdAtual();
    const defRacial = this.appearanceManager.raceResolver.obterDefinicaoRacial(racaId);

    // 0. Sub-raças / Linhagens compatíveis com a raça escolhida
    const subracas = this.identityService.listarSubracasPorRaca(racaId);
    const selSub = document.getElementById('criacao-subraca');
    if (selSub) {
      selSub.innerHTML = '';
      subracas.forEach((sr) => {
        const opt = document.createElement('option');
        opt.value = sr.id;
        opt.textContent = sr.nome;
        selSub.appendChild(opt);
      });
    }

    // 1. Cores de pele permitidas exclusivamente para a raça escolhida
    const coresPermitidas = this.appearanceManager.raceResolver.listarCoresPelePermitidas(racaId);
    const selPele = document.getElementById('criacao-cor-pele');
    if (selPele) {
      selPele.innerHTML = '';
      coresPermitidas.forEach((c) => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.nome;
        selPele.appendChild(opt);
      });
      if (defRacial.corPelePadrao) selPele.value = defRacial.corPelePadrao;
    }

    // 2. Reseta características pendentes (sem assets 3/4 ainda) e atualiza resumo do corpo
    this.caracteristicasRaciaisSelecionadas = obterCaracteristicasPadraoPorRaca(racaId);
    this.atualizarResumoCorpoLateral();

    // 3. Popula exclusivamente as peças modulares de vestuário com assets reais (`sd_top_adventurer`)
    this.atualizarSelectoresVestuario();
  }

  atualizarResumoCorpoLateral() {
    const racaId = this.obterRacaIdAtual();
    const defRacial = this.appearanceManager.raceResolver.obterDefinicaoRacial(racaId);
    const tracosEl = document.getElementById('criacao-tracos-raciais');
    if (!tracosEl) return;
    const generoAtual = document.getElementById('criacao-genero')?.value || 'masculino';
    const corpoBase = resolverCorpoBaseCompartilhado(racaId, generoAtual);
    const lista = [
      `<strong>Corpo:</strong> ${corpoBase ? `${corpoBase.modeloBase} (128×128 • 3/4)` : defRacial.formatoCorpo}`,
      ...(defRacial.caracteristicasCorporais || []).map((t) => `• ${t}`),
      ...(defRacial.caracteristicasFaciais || []).map((f) => `• ${f}`)
    ];
    tracosEl.innerHTML = lista.join('<br/>');
  }

  atualizarSelectoresVestuario() {
    const grupos = [
      ['criacao-roupa-top', 'top'],
      ['criacao-roupa-bottom', 'bottom'],
      ['criacao-roupa-footwear', 'footwear']
    ];

    for (const [selPecaId, cat] of grupos) {
      const selPeca = document.getElementById(selPecaId);
      if (!selPeca) continue;
      const anterior = selPeca.value;
      const opcoes = listarRoupasLateraisPorCategoria(cat);
      selPeca.innerHTML = '';
      opcoes.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.nome;
        selPeca.appendChild(opt);
      });
      if (opcoes.some((o) => o.id === anterior)) {
        selPeca.value = anterior;
      } else if (opcoes[0]) {
        selPeca.value = opcoes[0].id;
      }
    }

    this.atualizarPreview();
  }

  popularCoresPeca(selPecaId, selCorId) {
    const pecaId = document.getElementById(selPecaId)?.value;
    const selCor = document.getElementById(selCorId);
    if (!selCor) return;
    const peca = this.appearanceManager.clothingManager.registry.obter(pecaId);
    const cores = peca?.coresPermitidas || ['#ffffff'];
    const anterior = selCor.value;
    selCor.innerHTML = '';
    cores.forEach((hex, idx) => {
      const opt = document.createElement('option');
      opt.value = hex;
      opt.textContent = `Cor ${idx + 1} (${hex})`;
      selCor.appendChild(opt);
    });
    if (cores.includes(anterior)) {
      selCor.value = anterior;
    } else if (peca?.corPadrao) {
      selCor.value = peca.corPadrao;
    }
  }

  renderizarControlesCaracteristicasRaciais(racaId) {
    const box = document.getElementById('criacao-caracteristicas-raciais-lista');
    if (!box) return;

    const opcoes = listarCaracteristicasPorRaca(racaId);
    if (!ehRacaSuportadaBibliotecaRacial(racaId)) {
      box.innerHTML = '<span style="color:#94a3b8;">Raça fora do escopo da biblioteca racial v1 (usando visual legado).</span>';
      return;
    }
    if (opcoes.length === 0) {
      box.innerHTML = '<span style="color:#94a3b8;">Humanos utilizam a base corporal limpa sem características raciais adicionais obrigatórias.</span>';
      return;
    }

    box.innerHTML = opcoes
      .map((item) => {
        const checked = this.caracteristicasRaciaisSelecionadas[item.id] ? 'checked' : '';
        return `<label style="display:inline-flex; align-items:center; gap:0.3rem; cursor:pointer;" title="${item.descricao}">
          <input type="checkbox" data-criacao-feature="${item.id}" ${checked} />
          <span>${item.nome}</span>
        </label>`;
      })
      .join('');

    box.querySelectorAll('[data-criacao-feature]').forEach((chk) => {
      chk.addEventListener('change', () => {
        this.caracteristicasRaciaisSelecionadas[chk.dataset.criacaoFeature] = Boolean(chk.checked);
        this.atualizarPreview();
      });
    });
  }

  coletarAparenciaSelecionada() {
    const racaId = this.obterRacaIdAtual();
    const genero = document.getElementById('criacao-genero')?.value || 'masculino';
    const caracteristicasAtivas = ehRacaSuportadaBibliotecaRacial(racaId)
      ? { ...obterCaracteristicasPadraoPorRaca(racaId), ...this.caracteristicasRaciaisSelecionadas }
      : {};

    const resolverPeca = (selId, cat) => {
      const id = document.getElementById(selId)?.value || obterRoupaLateralPadraoPorCategoria(cat)?.id;
      const def = obterRoupaLateralPorId(id) || obterRoupaLateralPadraoPorCategoria(cat);
      return { id: def?.id || id, cor: def?.corPadrao || '#ffffff' };
    };

    const cabelosPermitidos = this.appearanceManager.raceResolver.listarCabelosPermitidos(racaId);
    const cabeloPadrao = cabelosPermitidos.includes('careca') ? 'careca' : cabelosPermitidos[0] || 'careca';
    const rostoPadrao = this.appearanceManager.raceResolver.listarRostosPermitidos(racaId)[0] || 'rosto_determinado';
    const variacaoPadrao = this.appearanceManager.raceResolver.listarVariacoesVisuais(racaId)[0] || 'padrao';

    return {
      racaId,
      genero,
      caracteristicasRaciaisAtivas: caracteristicasAtivas,
      corPeleId: document.getElementById('criacao-cor-pele')?.value,
      cabeloId: cabeloPadrao,
      corCabelo: '#0f172a',
      rostoId: rostoPadrao,
      variacaoVisual: variacaoPadrao,
      vestuario: {
        top: resolverPeca('criacao-roupa-top', 'top'),
        bottom: resolverPeca('criacao-roupa-bottom', 'bottom'),
        footwear: resolverPeca('criacao-roupa-footwear', 'footwear'),
        accessory: { id: 'acc_nenhum', cor: '#ffffff' }
      }
    };
  }

  atualizarPreview() {
    const canvas = document.getElementById('criacao-preview-canvas');
    if (!canvas) return null;
    const aparencia = this.coletarAparenciaSelecionada();
    const direcao = document.getElementById('criacao-preview-direcao')?.value || 'baixo';
    const animBruto = document.getElementById('criacao-preview-animacao')?.value || 'idle';
    const [animacao, frameStr] = String(animBruto).split(':');
    const estadoAnim = { animacao, direcao, frameIndex: Number(frameStr) || 0 };

    // Desenho síncrono imediato (preserva 100% compatibilidade síncrona)
    this.previewRenderer.desenharNoCanvas(canvas, aparencia, estadoAnim);

    // Aprimoramento assíncrono real com os PNGs 256x256 da biblioteca racial (`humanoid`) sob demanda
    const seq = ++this.sequenciaPreview;
    if (ehRacaSuportadaBibliotecaRacial(aparencia.racaId)) {
      const normalizada = this.appearanceManager.construirAparencia(aparencia.racaId, aparencia, false);
      return this.previewRenderer
        .desenharComBibliotecaRacial(canvas, normalizada, estadoAnim)
        .then((res) => (this.sequenciaPreview === seq ? res : null))
        .catch(() => null);
    }
    return null;
  }

  renderizarAtributos() {
    const container = document.getElementById('criacao-grade-atributos');
    if (!container) return;
    container.innerHTML = '';

    const cache = this.app.dataLoader.cache;
    const raca = cache.racasClasses.racas.find((r) => r.id === this.obterRacaIdAtual());
    const classe = cache.racasClasses.classes.find((c) => c.id === document.getElementById('criacao-classe')?.value);
    const finais = this.creationService.calcularAtributosFinais(this.atributosBase, raca, classe);

    Object.keys(NOMES_ATRIBUTOS).forEach((chave) => {
      const div = document.createElement('div');
      div.className = 'item-atributo';
      div.innerHTML = `
        <span><strong>${NOMES_ATRIBUTOS[chave]}:</strong> ${finais[chave]}</span>
        <div>
          <button type="button" class="btn-attr" data-attr="${chave}" data-acao="diminuir" ${this.atributosBase[chave] <= 8 ? 'disabled' : ''}>-</button>
          <button type="button" class="btn-attr" data-attr="${chave}" data-acao="aumentar" ${this.pontosDisponiveis <= 0 || this.atributosBase[chave] >= 16 ? 'disabled' : ''}>+</button>
        </div>
      `;
      container.appendChild(div);
    });

    const ptsEl = document.getElementById('criacao-pontos-restantes');
    if (ptsEl) ptsEl.textContent = String(this.pontosDisponiveis);
  }

  atualizarResumo() {
    const cache = this.app.dataLoader.cache;
    const raca = cache.racasClasses.racas.find((r) => r.id === this.obterRacaIdAtual());
    const classe = cache.racasClasses.classes.find((c) => c.id === document.getElementById('criacao-classe')?.value);

    const finais = this.creationService.calcularAtributosFinais(this.atributosBase, raca, classe);
    const der = this.creationService.calcularStatusDerivados(finais, raca, classe);

    const bgId = document.getElementById('criacao-background')?.value;
    const dreamId = document.getElementById('criacao-sonho')?.value;
    const subId = document.getElementById('criacao-subraca')?.value;
    const bg = bgId ? this.identityService.obterBackground(bgId) : null;
    const sonho = dreamId ? this.identityService.obterSonho(dreamId) : null;
    const sub = subId ? this.identityService.obterSubraca(this.obterRacaIdAtual(), subId) : null;

    const idEl = document.getElementById('criacao-resumo-identidade');
    if (idEl) {
      const partes = [];
      if (sub) partes.push(`Linhagem: ${sub.descricao}`);
      if (bg) partes.push(`Antecedente (${bg.traco?.nome}): ${bg.traco?.descricao}`);
      if (sonho) partes.push(`Sonho: ${sonho.efeitoPassivo}`);
      idEl.textContent = partes.join(' | ');
    }

    const resumoEl = document.getElementById('criacao-resumo-status');
    if (resumoEl) {
      resumoEl.textContent = `HP: ${der.hpMax} | Energia: ${der.energiaMax} | Defesa: ${der.defesa} | Mov: ${der.movimento} | Natação: ${der.podeNadar ? 'Sim' : 'Não'}`;
    }
  }

  confirmarCriacao() {
    if (this.modoDemoZoroAtivo) {
      this.definirStatusDemoZoro(
        '🔒 Saia da demonstração do Zoro Wano para iniciar a aventura com o seu personagem.',
        '#f59e0b'
      );
      return null;
    }
    const rotaId = document.getElementById('criacao-rota')?.value || 'pirate';
    const ficha = this.creationService.construirFichaPersonagem({
      nome: document.getElementById('criacao-nome')?.value,
      rotaId,
      marId: document.getElementById('criacao-mar')?.value,
      racaId: this.obterRacaIdAtual(),
      classeId: document.getElementById('criacao-classe')?.value,
      subracaId: document.getElementById('criacao-subraca')?.value || null,
      backgroundId: document.getElementById('criacao-background')?.value || null,
      dreamId: document.getElementById('criacao-sonho')?.value || null,
      atributosBase: this.atributosBase,
      pontosRestantes: this.pontosDisponiveis,
      aparencia: this.coletarAparenciaSelecionada()
    });

    this.fechar();
    if (typeof this.app.reiniciarNovaCampanha === 'function') {
      this.app.reiniciarNovaCampanha(ficha);
      return;
    }

    this.app.playerService.definirEstado(ficha);
    const mundo = this.app.dataLoader?.cache?.mundo;
    const marCfg = mundo?.mares?.[ficha.marOrigem || 'east_blue'];
    const ilhaCfg = (mundo?.ilhas || []).find((i) => i.id === ficha.ilhaAtualId);
    const portoInicial =
      (ilhaCfg && typeof ilhaCfg.x === 'number' ? { x: ilhaCfg.x, y: ilhaCfg.y } : null) ||
      marCfg?.porto_saida || { x: 185, y: 22 };
    this.app.shipService?.atualizarPosicao?.(portoInicial.x, portoInicial.y);
    this.app.shipService.sincronizarComJogador(ficha);
    if (this.app.shipManager?.stateManager?.navioJogador) {
      this.app.shipManager.stateManager.navioJogador.posicao = { ...portoInicial };
    }
    this.app.bountyManager?.inicializarParaJogador(ficha);
    this.app.reputationSystem.inicializarParaFaccao(ficha.faccao);
    this.app.shipManager?.stateManager?.resetarParaNovaCampanha?.();
    ficha.possuiNavio = false;
    this.app.questManager.inicializarCampanha();
    this.app.crewSystem.definirEstado({ membros: [], moralGeral: 85 });

    this.bus.emit(EVENTOS_JOGO.PERSONAGEM_CRIADO, { jogador: ficha });
    this.app.sceneManager.irPara(CHAVES_CENAS.EXPLORATION, {
      ilhaConfig: { id: ficha.ilhaAtualId }
    });
  }
}
