import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { AppearanceManager } from '../../entities/character/appearance/AppearanceManager.js';
import {
  DIRECOES_PERSONAGEM,
  STATUS_DISPONIBILIDADE_ASSET
} from '../../entities/character/appearance/CharacterAppearanceContract.js';
import { EquipmentVisualMapper } from '../../entities/character/appearance/EquipmentVisualMapper.js';
import { CharacterAppearancePreviewRenderer } from '../../rendering/animation/CharacterAppearancePreviewRenderer.js';
import { CharacterPresetService } from '../../entities/character/presets/CharacterPresetService.js';
import { CharacterRegistryService } from '../../entities/character/CharacterRegistryService.js';
import { PaletteRecolorEngine, parseHexParaRGB } from '../../rendering/animation/PaletteRecolorEngine.js';
import {
  ehRacaSuportadaBibliotecaRacial,
  ehRoupaLateralAtiva,
  listarRoupasLateraisPorCategoria,
  obterCaracteristicasPadraoPorRaca
} from '../../entities/character/appearance/RacialLibraryCatalog.js';

export const CATEGORIAS_EDITOR_APARENCIA = Object.freeze([
  { id: 'corpo', rotulo: '🧬 Corpo' },
  { id: 'rosto', rotulo: '👁️ Rosto' },
  { id: 'cabelo', rotulo: '💇 Cabelo' },
  { id: 'roupas', rotulo: '🧥 Roupas' },
  { id: 'acessorios', rotulo: '🎩 Acessórios' }
]);

export const CATEGORIAS_EDITOR_ATIVAS = Object.freeze([
  { id: 'corpo', rotulo: '🧬 Corpo' },
  { id: 'roupas', rotulo: '🧥 Roupas' }
]);

const CORES_CABELO_PADRAO = Object.freeze([
  { hex: '#0f172a', nome: 'Preto Ébano' },
  { hex: '#78350f', nome: 'Castanho' },
  { hex: '#d97706', nome: 'Loiro Dourado' },
  { hex: '#dc2626', nome: 'Ruivo Carmesim' },
  { hex: '#15803d', nome: 'Verde Musgo' },
  { hex: '#2563eb', nome: 'Azul Marinho' },
  { hex: '#e2e8f0', nome: 'Platinado' },
  { hex: '#ec4899', nome: 'Rosa Coral' }
]);

const CORES_OLHOS_PADRAO = Object.freeze([
  { hex: '#0f172a', nome: 'Escuro' },
  { hex: '#78350f', nome: 'Âmbar' },
  { hex: '#0284c7', nome: 'Azul Celeste' },
  { hex: '#15803d', nome: 'Esmeralda' },
  { hex: '#dc2626', nome: 'Rubi' },
  { hex: '#f59e0b', nome: 'Dourado' }
]);

const IDS_REMOCAO_SEM_ASSET = new Set([
  'careca',
  'barba_nenhuma',
  'marca_nenhuma',
  'acc_nenhum',
  'outer_nenhum',
  'cape_nenhuma',
  'gloves_nenhuma',
  'belt_nenhum',
  'eye_nenhum',
  'mask_nenhuma',
  'back_nenhum',
  'special_nenhum'
]);

const ROTULOS_DIRECAO = Object.freeze({
  baixo: '▼ Frente',
  esquerda: '◀ Esquerda',
  direita: '▶ Direita',
  cima: '▲ Costas'
});

/**
 * Editor Visual de Aparência pós-criação (Etapa 24.4).
 *
 * Funcionalidades:
 * - Organizado em 5 categorias: Corpo, Rosto, Cabelo, Roupas e Acessórios
 * - Exibe somente peças realmente disponíveis no manifesto e compatíveis com raça/rig/formato corporal,
 *   marcando visualmente peças planejadas ou incompatíveis como indisponíveis (nunca selecionáveis)
 * - Pré-visualização em 4 direções integrada ao `ModularCharacterSheetBaker` + `EquipmentVisualMapper`
 * - Alterações temporárias em rascunho até confirmação explícita (Cancelar descarta; Restaurar volta ao estado inicial)
 * - Validação estrita via `AppearanceValidator` e persistência via sistema oficial de saves (`SaveManager`/`StorageService`)
 *   com proteção contra falha de salvamento (nunca declara salvo se a gravação falhar).
 */
export class AppearanceEditorModalController {
  constructor(app, bus = null, opcoes = {}) {
    this.app = app;
    this.bus = bus || app?.bus || null;
    this.appearanceManager =
      opcoes.appearanceManager ||
      app?.appearanceManager ||
      app?.playerService?.appearanceManager ||
      new AppearanceManager();
    this.manifestValidator = opcoes.manifestValidator || this.appearanceManager.manifestValidator;
    this.baker = opcoes.baker || null;
    this.equipmentMapper =
      opcoes.equipmentMapper ||
      new EquipmentVisualMapper({ appearanceManager: this.appearanceManager });
    this.racialComposer = opcoes.racialComposer || null;
    this.previewRenderer =
      opcoes.previewRenderer ||
      new CharacterAppearancePreviewRenderer(this.appearanceManager, {
        baker: this.baker,
        racialComposer: this.racialComposer,
        carregarImagemFn: opcoes.carregarImagemFn
      });
    this.presetService =
      opcoes.presetService ||
      app?.characterPresetService ||
      new CharacterPresetService({
        appearanceManager: this.appearanceManager,
        manifestValidator: this.manifestValidator
      });
    this.characterRegistryService =
      opcoes.characterRegistryService ||
      app?.characterRegistryService ||
      new CharacterRegistryService({ presetService: this.presetService });
    this.recolorEngine = opcoes.recolorEngine || new PaletteRecolorEngine();

    this.categoriaAtiva = 'corpo';
    this.direcaoPreview = 'esquerda';
    this.animacaoPreview = 'idle';
    this.entidadeAlvo = { tipo: 'jogador', id: 'jogador' };
    this.presetCarregadoId = null;
    this.relatorioAssetsPreset = null;
    this.callbackConfirmarEntidadeExterna = null;
    this.snapshotInicial = null;
    this.rascunho = null;
    this.iniciado = false;
    this.ultimoFeedback = '';
  }

  iniciar() {
    if (this.iniciado) return;
    this.iniciado = true;

    document.getElementById('btn-fechar-editor-aparencia')?.addEventListener('click', () => this.cancelar());
    document.getElementById('btn-cancelar-editor-aparencia')?.addEventListener('click', () => this.cancelar());
    document.getElementById('btn-restaurar-editor-aparencia')?.addEventListener('click', () => this.restaurarAnterior());
    document.getElementById('btn-confirmar-editor-aparencia')?.addEventListener('click', () => {
      this.confirmar();
    });

    this.bus?.on('ui:abrir_editor_aparencia', () => this.abrir());
  }

  obterBakerAtivo() {
    if (this.baker) return this.baker;
    return this.app?.phaserGame?.registry?.get?.('characterSheetBaker') || null;
  }

  obterRacialComposerAtivo() {
    if (this.racialComposer) return this.racialComposer;
    return this.app?.phaserGame?.registry?.get?.('racialSpritesheetComposer') || null;
  }

  estaAberto() {
    const modal = document.getElementById('modal-editor-aparencia');
    return Boolean(modal && !modal.classList.contains('oculto'));
  }

  abrir(categoriaInicial = 'corpo') {
    const jogador = this.app?.playerService?.obterEstado?.();
    if (!jogador) return false;

    const racaId = jogador.raca?.id || jogador.aparencia?.anatomia?.racaId || jogador.aparencia?.racaId || 'humano';
    const atualNorm = this.appearanceManager.restaurar(jogador.aparencia || {}, racaId);
    const serializada = this.appearanceManager.serializar(atualNorm);

    this.entidadeAlvo = { tipo: 'jogador', id: 'jogador' };
    this.presetCarregadoId = this.characterRegistryService?.obter?.('jogador')?.presetId || null;
    this.relatorioAssetsPreset = this.presetCarregadoId
      ? this.presetService.validarPreset(this.presetCarregadoId)?.disponibilidadeAssets || null
      : null;
    this.callbackConfirmarEntidadeExterna = null;
    this.snapshotInicial = structuredClone(serializada);
    this.rascunho = structuredClone(serializada);
    this.categoriaAtiva = CATEGORIAS_EDITOR_APARENCIA.some((c) => c.id === categoriaInicial)
      ? categoriaInicial
      : 'corpo';
    this.direcaoPreview = 'esquerda';
    this.animacaoPreview = 'idle';
    this.ultimoFeedback = '';

    const modal = document.getElementById('modal-editor-aparencia');
    if (modal) {
      modal.classList.remove('oculto');
      this.renderizar();
      this.app?.menuNavigator?.ativarContexto?.({
        id: 'modal_editor_aparencia',
        container: modal,
        seletorItens: 'button:not([disabled]), select:not([disabled])',
        permiteCancelar: true,
        onCancelar: () => this.cancelar()
      });
    }
    return true;
  }

  fechar() {
    const modal = document.getElementById('modal-editor-aparencia');
    if (modal) modal.classList.add('oculto');
    this.app?.menuNavigator?.desativarContexto?.('modal_editor_aparencia');
  }

  /**
   * Abre o editor carregando um preset modular como ponto de partida independente (clonado).
   * Isolamento obrigatório: quando `tipoEntidade !== 'jogador'` (ex.: edição de um NPC),
   * a confirmação NUNCA altera a aparência do protagonista em `playerService`.
   */
  abrirComPreset(presetId, opcoes = {}) {
    const tipoEntidade = opcoes.tipoEntidade || 'jogador';
    const entidadeId = opcoes.entidadeId || (tipoEntidade === 'jogador' ? 'jogador' : presetId);
    const aplicado = this.presetService.aplicarPreset(presetId, {
      racaFallback: opcoes.racaFallback || 'humano'
    });

    this.entidadeAlvo = { tipo: tipoEntidade, id: entidadeId };
    this.presetCarregadoId = aplicado.presetId || presetId;
    this.relatorioAssetsPreset = aplicado.disponibilidadeAssets || null;
    this.callbackConfirmarEntidadeExterna =
      typeof opcoes.onConfirmarEntidade === 'function' ? opcoes.onConfirmarEntidade : null;

    const copiaIndependente = structuredClone(aplicado.aparencia);
    this.snapshotInicial = structuredClone(copiaIndependente);
    this.rascunho = structuredClone(copiaIndependente);
    this.categoriaAtiva = CATEGORIAS_EDITOR_APARENCIA.some((c) => c.id === opcoes.categoriaInicial)
      ? opcoes.categoriaInicial
      : 'corpo';
    this.direcaoPreview = 'baixo';
    this.animacaoPreview = 'idle';
    this.ultimoFeedback = aplicado.usouFallback
      ? `⚠️ Preset inválido; carregado fallback seguro (${aplicado.motivoFallback}).`
      : '';

    const modal = document.getElementById('modal-editor-aparencia');
    if (modal) {
      modal.classList.remove('oculto');
      this.renderizar();
    }

    return {
      ok: aplicado.ok,
      usouFallback: Boolean(aplicado.usouFallback),
      presetId: this.presetCarregadoId,
      entidadeAlvo: structuredClone(this.entidadeAlvo),
      disponibilidadeAssets: this.relatorioAssetsPreset,
      rascunho: structuredClone(this.rascunho)
    };
  }

  /**
   * Abre o editor a partir do ID de um personagem registrado em `CharacterRegistryService`.
   */
  abrirParaPersonagemRegistrado(personagemId, opcoes = {}) {
    const registro = this.characterRegistryService?.obter?.(personagemId);
    if (!registro || !registro.presetId) {
      return {
        ok: false,
        motivo: `Personagem "${personagemId}" não possui preset modular associado.`
      };
    }
    return this.abrirComPreset(registro.presetId, {
      ...opcoes,
      tipoEntidade: registro.tipoEntidade,
      entidadeId: registro.id
    });
  }

  /**
   * Aplica um preset compatível sobre o rascunho atual (cópia independente), respeitando
   * a raça fixa do personagem e validando via AppearanceValidator.
   */
  aplicarPresetNoRascunho(presetId) {
    if (!this.rascunho) {
      return { ok: false, motivo: 'Editor de aparência não está aberto.' };
    }
    const racaAtual = this.rascunho.anatomia?.racaId || this.rascunho.racaId || 'humano';
    const preset = this.presetService.registry.obter(presetId);
    if (!preset) {
      return { ok: false, motivo: `Preset não encontrado: "${presetId}".` };
    }
    if (preset.racaId !== racaAtual) {
      const msg = `Preset "${preset.nome}" pertence à raça "${preset.racaId}" e não pode alterar a raça "${racaAtual}".`;
      this.definirFeedback(`🔒 ${msg}`, '#f87171');
      return { ok: false, motivo: msg };
    }

    const aplicado = this.presetService.aplicarPreset(presetId);
    if (!aplicado.ok) {
      return { ok: false, motivo: aplicado.motivoFallback };
    }

    this.presetCarregadoId = presetId;
    this.relatorioAssetsPreset = aplicado.disponibilidadeAssets;
    this.rascunho = structuredClone(aplicado.aparencia);
    this.definirFeedback(`🎭 Preset "${preset.nome}" aplicado no rascunho (ainda não salvo).`, '#fde68a');
    this.renderizar();
    return {
      ok: true,
      presetId,
      disponibilidadeAssets: aplicado.disponibilidadeAssets,
      rascunho: structuredClone(this.rascunho)
    };
  }

  /**
   * Descarta todas as alterações temporárias sem modificar o personagem.
   */
  cancelar() {
    this.rascunho = null;
    this.snapshotInicial = null;
    this.presetCarregadoId = null;
    this.relatorioAssetsPreset = null;
    this.callbackConfirmarEntidadeExterna = null;
    this.entidadeAlvo = { tipo: 'jogador', id: 'jogador' };
    this.ultimoFeedback = '';
    this.fechar();
    return { ok: true, cancelado: true };
  }

  /**
   * Restaura o rascunho temporário para a aparência capturada na abertura do editor.
   */
  restaurarAnterior() {
    if (!this.snapshotInicial) return false;
    this.rascunho = structuredClone(this.snapshotInicial);
    this.definirFeedback('↩️ Aparência restaurada para o visual anterior.', '#38bdf8');
    this.renderizar();
    return true;
  }

  definirCategoria(categoriaId) {
    if (!CATEGORIAS_EDITOR_APARENCIA.some((c) => c.id === categoriaId)) return false;
    this.categoriaAtiva = categoriaId;
    this.renderizar();
    return true;
  }

  definirDirecaoPreview(direcao) {
    if (!DIRECOES_PERSONAGEM.includes(direcao)) return false;
    this.direcaoPreview = direcao;
    this.renderizarControlesDirecao();
    this.atualizarPreview();
    return true;
  }

  /**
   * Verifica rigorosamente se uma peça modular está disponível no manifesto (nunca libera 'planejado'/'ausente')
   * e compatível com a raça, rig e formato corporal do rascunho atual.
   */
  avaliarDisponibilidadePeca(partId, opcoes = {}) {
    if (!partId || IDS_REMOCAO_SEM_ASSET.has(partId)) {
      return { disponivel: true, status: 'nativo_vazio', motivoIndisponivel: null };
    }

    if (ehRoupaLateralAtiva(partId)) {
      return { disponivel: true, status: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL, motivoIndisponivel: null };
    }

    const pecaManifesto = this.manifestValidator?.obterPeca?.(partId);
    if (!pecaManifesto) {
      return {
        disponivel: false,
        status: STATUS_DISPONIBILIDADE_ASSET.AUSENTE,
        motivoIndisponivel: 'Não catalogada no manifesto de peças.'
      };
    }

    if (pecaManifesto.statusDisponibilidade !== STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL) {
      const label =
        pecaManifesto.statusDisponibilidade === STATUS_DISPONIBILIDADE_ASSET.PLANEJADO
          ? 'Planejado (asset ainda não produzido)'
          : 'Asset ausente';
      return {
        disponivel: false,
        status: pecaManifesto.statusDisponibilidade,
        motivoIndisponivel: label
      };
    }

    const racaId = opcoes.racaId || this.rascunho?.anatomia?.racaId || this.rascunho?.racaId || 'humano';
    const rigId = opcoes.rigId || this.rascunho?.anatomia?.rigId || 'humanoide_padrao';
    const formatoCorpo = opcoes.formatoCorpo || this.rascunho?.anatomia?.formatoCorpo || 'padrao';

    if (!(pecaManifesto.racasCompativeis || ['*']).includes('*') && !pecaManifesto.racasCompativeis.includes(racaId)) {
      return { disponivel: false, status: 'incompativel', motivoIndisponivel: `Incompatível com a raça ${racaId}.` };
    }
    if (!(pecaManifesto.rigsCompativeis || ['*']).includes('*') && !pecaManifesto.rigsCompativeis.includes(rigId)) {
      return { disponivel: false, status: 'incompativel', motivoIndisponivel: `Incompatível com o rig ${rigId}.` };
    }
    if (
      !(pecaManifesto.formatosCorpoCompativeis || ['*']).includes('*') &&
      !pecaManifesto.formatosCorpoCompativeis.includes(formatoCorpo)
    ) {
      return {
        disponivel: false,
        status: 'incompativel',
        motivoIndisponivel: `Incompatível com o formato corporal ${formatoCorpo}.`
      };
    }

    return { disponivel: true, status: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL, motivoIndisponivel: null };
  }

  /**
   * Lista opções de uma subcategoria de vestuário/acessório separando utilizáveis vs indisponíveis.
   */
  listarOpcoesVestuario(categoria) {
    if (!this.rascunho) return [];
    const racaId = this.rascunho.anatomia?.racaId || this.rascunho.racaId || 'humano';
    const defRacial = this.appearanceManager.raceResolver.obterDefinicaoRacial(racaId);
    const formatoCorpo = this.rascunho.anatomia?.formatoCorpo || defRacial.formatoCorpo;
    const rigId = this.rascunho.anatomia?.rigId || defRacial.rigId;
    const todas = this.appearanceManager.clothingManager.registry.listarPorCategoria(categoria);

    return todas.map((peca) => {
      const disp = this.avaliarDisponibilidadePeca(peca.id, { racaId, rigId, formatoCorpo });
      const checkCompat = this.appearanceManager.clothingManager.compatibility.verificarRequisitosAnatomicos(
        peca,
        defRacial,
        {
          rigId,
          formatoCorpo,
          caudaAtiva: this.rascunho.anatomia?.caudaAtiva
        }
      );
      const compatRaca = this.appearanceManager.clothingManager.compatibility.ehCompativelComRaca(
        peca,
        racaId,
        defRacial
      );

      let disponivel = disp.disponivel && compatRaca && checkCompat.valido;
      let motivoIndisponivel =
        disp.motivoIndisponivel ||
        (!compatRaca ? `Incompatível com ${defRacial.nome}.` : null) ||
        (!checkCompat.valido ? checkCompat.motivo : null);

      return {
        id: peca.id,
        nome: peca.nome,
        categoria: peca.categoria,
        corPadrao: peca.corPadrao,
        coresPermitidas: peca.coresPermitidas || ['#ffffff'],
        disponivel,
        status: disp.status,
        motivoIndisponivel
      };
    });
  }

  /**
   * Aplica uma alteração no rascunho temporário somente se a peça estiver disponível
   * no manifesto e passar integralmente pelo AppearanceValidator.
   */
  selecionarOpcao(campo, valor, opcoes = {}) {
    if (!this.rascunho) {
      return { ok: false, motivo: 'Editor de aparência não está aberto.' };
    }

    const racaId = this.rascunho.anatomia?.racaId || this.rascunho.racaId || 'humano';

    // Raça não pode ser alterada livremente após criação (regra de progressão/identidade)
    if (campo === 'racaId' && valor !== racaId) {
      this.definirFeedback('🔒 A raça não pode ser alterada após a criação do personagem.', '#f87171');
      return { ok: false, motivo: 'A raça não pode ser alterada após a criação do personagem.' };
    }

    // Verifica disponibilidade real no manifesto para peças modulares
    const camposPecaModular = new Set([
      'cabeloId',
      'olhosTipo',
      'expressao',
      'barbaId',
      'marcaFacial',
      'top',
      'bottom',
      'footwear',
      'outerwear',
      'cape',
      'gloves',
      'belt',
      'headgear',
      'eyewear',
      'mask',
      'backpack',
      'accessory'
    ]);

    if (camposPecaModular.has(campo)) {
      const idChecar = typeof valor === 'object' ? valor?.id : valor;
      const disp = this.avaliarDisponibilidadePeca(idChecar);
      if (!disp.disponivel) {
        const msg = `Peça "${idChecar}" indisponível: ${disp.motivoIndisponivel}`;
        this.definirFeedback(`⚠️ ${msg}`, '#f59e0b');
        return { ok: false, motivo: msg, status: disp.status };
      }
    }

    const candidato = structuredClone(this.rascunho);

    if (campo === 'formatoCorpo') {
      candidato.formatoCorpo = valor;
      candidato.anatomia.formatoCorpo = valor;
    } else if (campo === 'genero') {
      candidato.genero = valor;
      candidato.anatomia.genero = valor;
    } else if (campo === 'caracteristicaRacial') {
      const featId = typeof valor === 'object' ? valor?.id : valor;
      const ativo = typeof valor === 'object' ? Boolean(valor?.ativo) : Boolean(opcoes.ativo);
      const atuais = {
        ...obterCaracteristicasPadraoPorRaca(racaId),
        ...(candidato.anatomia?.caracteristicasRaciaisAtivas || candidato.caracteristicasRaciaisAtivas || {})
      };
      atuais[featId] = ativo;
      candidato.caracteristicasRaciaisAtivas = atuais;
      candidato.anatomia.caracteristicasRaciaisAtivas = structuredClone(atuais);
    } else if (campo === 'corPeleId') {
      const corObj = this.appearanceManager.raceResolver.resolverCorPelePorHexOuId(racaId, valor);
      if (!corObj) {
        return { ok: false, motivo: `Tom de pele "${valor}" não permitido para esta raça.` };
      }
      candidato.corPeleId = corObj.id;
      candidato.corPele = corObj.hex;
      candidato.anatomia.paletaPele = { id: corObj.id, hex: corObj.hex, grupo: corObj.grupo || 'humana' };
    } else if (campo === 'variacaoVisual') {
      candidato.variacaoVisual = valor;
      candidato.anatomia.variacaoVisual = valor;
    } else if (campo === 'caudaAtiva') {
      candidato.anatomia.caudaAtiva = Boolean(valor);
    } else if (campo === 'olhosTipo') {
      candidato.cabecaERosto.olhos.tipo = valor;
    } else if (campo === 'corOlhos') {
      candidato.cabecaERosto.olhos.cor = valor;
    } else if (campo === 'expressao') {
      candidato.cabecaERosto.expressao = valor;
    } else if (campo === 'barbaId') {
      candidato.cabecaERosto.barba.id = valor;
    } else if (campo === 'corBarba') {
      candidato.cabecaERosto.barba.cor = valor;
    } else if (campo === 'marcaFacial') {
      candidato.cabecaERosto.marcasFaciais = valor && valor !== 'marca_nenhuma' ? [valor] : [];
    } else if (campo === 'cabeloId') {
      candidato.cabeloId = valor;
      candidato.cabecaERosto.cabelo.id = valor;
    } else if (campo === 'corCabelo') {
      candidato.corCabelo = valor;
      candidato.cabecaERosto.cabelo.cor = valor;
    } else if (['top', 'bottom', 'footwear', 'accessory'].includes(campo)) {
      const pecaId = typeof valor === 'object' ? valor?.id : valor;
      const pecaDef = this.appearanceManager.clothingManager.registry.obter(pecaId);
      const cor = (typeof valor === 'object' && valor?.cor) || opcoes.cor || pecaDef?.corPadrao || '#ffffff';
      const objPeca = pecaDef ? { id: pecaDef.id, cor, spriteKey: pecaDef.spriteKey } : null;
      candidato.vestuario[campo] = objPeca;
      if (campo !== 'accessory') {
        candidato.vestimentas[campo] = objPeca;
      } else {
        candidato.acessoriosEEquipamentos.headgear =
          pecaDef && ['chapeu', 'bandana'].includes(pecaDef.subcategoria) ? objPeca : null;
      }
    } else if (['outerwear', 'cape', 'gloves', 'belt'].includes(campo)) {
      const pecaId = typeof valor === 'object' ? valor?.id : valor;
      const pecaDef = this.appearanceManager.clothingManager.registry.obter(pecaId);
      const cor = (typeof valor === 'object' && valor?.cor) || opcoes.cor || pecaDef?.corPadrao || '#ffffff';
      candidato.vestimentas[campo] =
        pecaDef && !IDS_REMOCAO_SEM_ASSET.has(pecaDef.id)
          ? { id: pecaDef.id, cor, spriteKey: pecaDef.spriteKey }
          : null;
    } else if (['headgear', 'eyewear', 'mask', 'backpack'].includes(campo)) {
      const pecaId = typeof valor === 'object' ? valor?.id : valor;
      const pecaDef = this.appearanceManager.clothingManager.registry.obter(pecaId);
      const cor = (typeof valor === 'object' && valor?.cor) || opcoes.cor || pecaDef?.corPadrao || '#ffffff';
      candidato.acessoriosEEquipamentos[campo] =
        pecaDef && !IDS_REMOCAO_SEM_ASSET.has(pecaDef.id)
          ? { id: pecaDef.id, cor, spriteKey: pecaDef.spriteKey }
          : null;
    } else {
      return { ok: false, motivo: `Campo desconhecido no editor: "${campo}".` };
    }

    // Validação obrigatória via AppearanceValidator antes de aceitar no rascunho
    const validacao = this.appearanceManager.validator.validar(racaId, candidato);
    if (!validacao.valido) {
      this.definirFeedback(`❌ ${validacao.erro}`, '#f87171');
      return { ok: false, motivo: validacao.erro, codigo: validacao.codigo };
    }

    const normalizado = this.appearanceManager.construirAparencia(racaId, candidato, true);
    this.rascunho = this.appearanceManager.serializar(normalizado);
    this.definirFeedback('✨ Pré-visualização atualizada (ainda não salvo).', '#fde68a');
    this.renderizar();
    return { ok: true, rascunho: structuredClone(this.rascunho) };
  }

  /**
   * Consulta se uma peça/categoria aceita recoloração por paleta, quais paletas estão
   * disponíveis e se cor personalizada (hex livre) é permitida (Etapa 24.7).
   */
  obterInfoRecoloracaoPeca(partId, categoria) {
    const metaManifesto = partId ? this.manifestValidator?.obterPeca?.(partId) : null;
    const catEfetiva = metaManifesto?.camada || metaManifesto?.categoria || categoria;
    const politica = this.recolorEngine.obterPoliticaCategoria(catEfetiva);

    // Respeita flag explícita da peça quando presente
    if (metaManifesto?.recoloracao && metaManifesto.recoloracao.habilitada === false) {
      return {
        recolorivel: false,
        permitirCorPersonalizada: false,
        politica,
        paletas: [],
        regioes: {},
        motivo: metaManifesto.recoloracao.motivoDesabilitada || 'Peça com cor fixa.'
      };
    }
    if (metaManifesto && metaManifesto.recolorivel === false) {
      return {
        recolorivel: false,
        permitirCorPersonalizada: false,
        politica,
        paletas: [],
        regioes: {},
        motivo: 'Peça marcada como não recolorível no manifesto.'
      };
    }
    if (!politica.recolorivel) {
      return {
        recolorivel: false,
        permitirCorPersonalizada: false,
        politica,
        paletas: [],
        regioes: {},
        motivo: politica.descricao || 'Categoria de cor fixa.'
      };
    }

    const paletas = politica.paletaGrupo
      ? this.recolorEngine.listarPaletasGrupo(politica.paletaGrupo)
      : [];

    return {
      recolorivel: true,
      permitirCorPersonalizada: Boolean(politica.permitirCorPersonalizada),
      politica,
      paletas,
      regioes: metaManifesto?.recoloracao?.regioes || {
        regiao_primaria: {
          canal: 'R',
          nome: 'Cor Principal',
          permitirCorPersonalizada: Boolean(politica.permitirCorPersonalizada)
        }
      },
      motivo: null
    };
  }

  /**
   * Aplica uma paleta predefinida ou cor personalizada a uma camada/região no rascunho,
   * bloqueando peças incompatíveis (ex.: cicatrizes fixas) ou hex inválido.
   */
  selecionarCorRecoloracao(camada, corOuPaleta, opcoes = {}) {
    if (!this.rascunho) {
      return { ok: false, motivo: 'Editor de aparência não está aberto.' };
    }
    const regiao = opcoes.regiao || 'regiao_primaria';
    const partId = opcoes.partId || null;
    const info = this.obterInfoRecoloracaoPeca(partId, camada);

    if (!info.recolorivel) {
      this.definirFeedback(`🔒 ${info.motivo}`, '#f87171');
      return { ok: false, motivo: info.motivo };
    }

    const paletaObj = this.recolorEngine.obterPaleta(corOuPaleta);
    let hexResolvido = null;
    let paletaId = null;

    if (paletaObj) {
      hexResolvido = paletaObj.corPrincipal;
      paletaId = paletaObj.id;
    } else {
      if (!info.permitirCorPersonalizada) {
        const msg = `Categoria "${camada}" aceita apenas paletas controladas (cor personalizada bloqueada).`;
        this.definirFeedback(`🔒 ${msg}`, '#f87171');
        return { ok: false, motivo: msg };
      }
      if (!parseHexParaRGB(corOuPaleta)) {
        return { ok: false, motivo: `Cor hex inválida: "${corOuPaleta}".` };
      }
      hexResolvido = String(corOuPaleta).trim().toLowerCase();
    }

    if (!this.rascunho.camposExtrasPreservados) {
      this.rascunho.camposExtrasPreservados = {};
    }
    if (!this.rascunho.camposExtrasPreservados.recoloracaoCamadas) {
      this.rascunho.camposExtrasPreservados.recoloracaoCamadas = {};
    }
    const mapaRec = this.rascunho.camposExtrasPreservados.recoloracaoCamadas;
    mapaRec[camada] = {
      ...(mapaRec[camada] || {}),
      [regiao]: paletaId || hexResolvido
    };

    // Sincroniza também os campos diretos do contrato quando região primária
    if (regiao === 'regiao_primaria') {
      if (camada === 'hair') {
        this.rascunho.corCabelo = hexResolvido;
        this.rascunho.cabecaERosto.cabelo.cor = hexResolvido;
      } else if (camada === 'eyes') {
        this.rascunho.cabecaERosto.olhos.cor = hexResolvido;
      } else if (['top', 'bottom', 'footwear', 'outerwear', 'cape', 'gloves', 'belt'].includes(camada)) {
        if (this.rascunho.vestimentas?.[camada]) this.rascunho.vestimentas[camada].cor = hexResolvido;
        if (this.rascunho.vestuario?.[camada]) this.rascunho.vestuario[camada].cor = hexResolvido;
        if (camada === 'top') this.rascunho.corRoupa = hexResolvido;
        if (camada === 'bottom') this.rascunho.corCalca = hexResolvido;
      } else if (['headgear', 'eyewear', 'mask', 'backpack'].includes(camada)) {
        if (this.rascunho.acessoriosEEquipamentos?.[camada]) {
          this.rascunho.acessoriosEEquipamentos[camada].cor = hexResolvido;
        }
      }
    }

    this.definirFeedback('🎨 Paleta aplicada na pré-visualização (ainda não salvo).', '#fde68a');
    this.atualizarPreview();
    return {
      ok: true,
      camada,
      regiao,
      paletaId,
      corHex: hexResolvido,
      rascunho: structuredClone(this.rascunho)
    };
  }

  /**
   * Restaura a cor original (do snapshot inicial) apenas para a camada especificada.
   */
  restaurarCorOriginalCamada(camada) {
    if (!this.rascunho || !this.snapshotInicial) return false;
    if (this.rascunho.camposExtrasPreservados?.recoloracaoCamadas) {
      delete this.rascunho.camposExtrasPreservados.recoloracaoCamadas[camada];
    }
    if (camada === 'hair') {
      this.rascunho.corCabelo = this.snapshotInicial.corCabelo;
      this.rascunho.cabecaERosto.cabelo.cor = this.snapshotInicial.cabecaERosto?.cabelo?.cor || this.snapshotInicial.corCabelo;
    } else if (camada === 'eyes') {
      this.rascunho.cabecaERosto.olhos.cor = this.snapshotInicial.cabecaERosto?.olhos?.cor || '#0f172a';
    } else if (['top', 'bottom', 'footwear'].includes(camada)) {
      const orig = this.snapshotInicial.vestuario?.[camada]?.cor;
      if (orig) {
        if (this.rascunho.vestuario?.[camada]) this.rascunho.vestuario[camada].cor = orig;
        if (this.rascunho.vestimentas?.[camada]) this.rascunho.vestimentas[camada].cor = orig;
        if (camada === 'top') this.rascunho.corRoupa = orig;
        if (camada === 'bottom') this.rascunho.corCalca = orig;
      }
    }
    this.definirFeedback(`↩️ Cor original de "${camada}" restaurada.`, '#38bdf8');
    this.atualizarPreview();
    return true;
  }

  navegarOpcao(campo, listaOpcoesDisponiveis = [], passo = 1) {
    if (!Array.isArray(listaOpcoesDisponiveis) || listaOpcoesDisponiveis.length === 0) {
      return { ok: false, motivo: 'Nenhuma opção disponível para navegar.' };
    }
    const atual = this.obterValorAtualCampo(campo);
    const idxAtual = listaOpcoesDisponiveis.findIndex((o) => (typeof o === 'string' ? o : o.id) === atual);
    const proxIdx = ((idxAtual < 0 ? 0 : idxAtual) + passo + listaOpcoesDisponiveis.length) % listaOpcoesDisponiveis.length;
    const escolhido = listaOpcoesDisponiveis[proxIdx];
    const valor = typeof escolhido === 'string' ? escolhido : escolhido.id;
    return this.selecionarOpcao(campo, valor);
  }

  obterValorAtualCampo(campo) {
    if (!this.rascunho) return null;
    if (campo === 'formatoCorpo') return this.rascunho.anatomia?.formatoCorpo;
    if (campo === 'genero') return this.rascunho.anatomia?.genero || this.rascunho.genero || 'masculino';
    if (campo === 'corPeleId') return this.rascunho.corPeleId;
    if (campo === 'variacaoVisual') return this.rascunho.variacaoVisual;
    if (campo === 'olhosTipo') return this.rascunho.cabecaERosto?.olhos?.tipo;
    if (campo === 'corOlhos') return this.rascunho.cabecaERosto?.olhos?.cor;
    if (campo === 'expressao') return this.rascunho.cabecaERosto?.expressao;
    if (campo === 'barbaId') return this.rascunho.cabecaERosto?.barba?.id;
    if (campo === 'marcaFacial') return this.rascunho.cabecaERosto?.marcasFaciais?.[0] || 'marca_nenhuma';
    if (campo === 'cabeloId') return this.rascunho.cabeloId;
    if (campo === 'corCabelo') return this.rascunho.corCabelo;
    if (['top', 'bottom', 'footwear', 'accessory'].includes(campo)) return this.rascunho.vestuario?.[campo]?.id || null;
    if (['outerwear', 'cape', 'gloves', 'belt'].includes(campo)) return this.rascunho.vestimentas?.[campo]?.id || null;
    if (['headgear', 'eyewear', 'mask', 'backpack'].includes(campo)) {
      return this.rascunho.acessoriosEEquipamentos?.[campo]?.id || null;
    }
    return null;
  }

  /**
   * Confirma, valida, aplica no personagem, invalida caches obsoletos e persiste usando o
   * sistema oficial de saves (`SaveManager` / `StorageService`).
   * Se o salvamento falhar, NÃO declara como salvo e reverte o estado com mensagem clara.
   */
  async confirmar() {
    if (!this.rascunho) {
      return { ok: false, salvo: false, motivo: 'Editor sem rascunho ativo.' };
    }

    // Isolamento estrito: editar um NPC/entidade não-jogador NUNCA altera o protagonista!
    if (this.entidadeAlvo?.tipo && this.entidadeAlvo.tipo !== 'jogador') {
      const racaEnt = this.rascunho.anatomia?.racaId || this.rascunho.racaId || 'humano';
      const checkEnt = this.appearanceManager.validator.validar(racaEnt, this.rascunho);
      if (!checkEnt.valido) {
        this.definirFeedback(`❌ ${checkEnt.erro}`, '#f87171');
        return { ok: false, salvo: false, motivo: checkEnt.erro };
      }
      const aparenciaConfirmada = structuredClone(this.rascunho);
      if (this.callbackConfirmarEntidadeExterna) {
        await this.callbackConfirmarEntidadeExterna(this.entidadeAlvo, aparenciaConfirmada);
      }
      this.bus?.emit?.(EVENTOS_JOGO.APARENCIA_ATUALIZADA, {
        entidadeId: this.entidadeAlvo.id,
        tipoEntidade: this.entidadeAlvo.tipo,
        aparencia: structuredClone(aparenciaConfirmada)
      });
      this.snapshotInicial = structuredClone(aparenciaConfirmada);
      this.fechar();
      return {
        ok: true,
        salvo: true,
        entidadeAlvo: structuredClone(this.entidadeAlvo),
        aparencia: aparenciaConfirmada
      };
    }

    if (!this.app?.playerService) {
      return { ok: false, salvo: false, motivo: 'Editor sem playerService ativo.' };
    }

    const jogador = this.app.playerService.obterEstado();
    const racaId = jogador.raca?.id || this.rascunho.racaId || 'humano';
    const check = this.appearanceManager.validator.validar(racaId, this.rascunho);
    if (!check.valido) {
      this.definirFeedback(`❌ ${check.erro}`, '#f87171');
      return { ok: false, salvo: false, motivo: check.erro };
    }

    const aparenciaAntes = structuredClone(jogador.aparencia);
    const resAtualizar = this.app.playerService.atualizarAparencia(this.rascunho, { modoEstrito: true });
    if (!resAtualizar.ok) {
      this.definirFeedback(`❌ ${resAtualizar.erro}`, '#f87171');
      return { ok: false, salvo: false, motivo: resAtualizar.erro };
    }

    // Invalida caches não-retidos no Baker para garantir atualização limpa
    const bakerAtivo = this.obterBakerAtivo();
    bakerAtivo?.cache?.invalidarPorPredicado?.(() => true, { forcar: false });

    // Persiste usando o sistema oficial de saves do jogo
    const resSave = await this.persistirViaSistemaOficial();
    if (!resSave.ok) {
      // Reverte estado em memória para não divergir do save nem apresentar como salvo!
      this.app.playerService.atualizarAparencia(aparenciaAntes, { modoEstrito: false });
      this.definirFeedback(`⚠️ Falha ao salvar aparência: ${resSave.motivo}`, '#f87171');
      return { ok: false, salvo: false, motivo: resSave.motivo };
    }

    this.snapshotInicial = structuredClone(this.app.playerService.obterEstado().aparencia);
    this.definirFeedback('✅ Aparência confirmada e salva com sucesso!', '#4ade80');
    this.bus?.emit?.(EVENTOS_JOGO.LOG_REGISTRADO, {
      mensagem: '🪞 Aparência do capitão atualizada e salva!'
    });
    this.fechar();
    return {
      ok: true,
      salvo: true,
      aparencia: structuredClone(this.app.playerService.obterEstado().aparencia)
    };
  }

  async persistirViaSistemaOficial() {
    try {
      if (typeof this.app?.hud?.coletarEstadoCompletoParaSalvar === 'function') {
        const snapshot = this.app.hud.coletarEstadoCompletoParaSalvar();
        if (this.app.saveManager) {
          const res = await this.app.saveManager.salvarSlot('slot_1', snapshot, { tipoSave: 'manual' });
          if (!res?.ok) {
            return { ok: false, motivo: res?.motivo || 'Falha no SaveManager.' };
          }
          // Mantém storage legado sincronizado quando presente
          try {
            this.app.storage?.salvar?.(snapshot);
          } catch {
            // SaveManager oficial já gravou com sucesso
          }
          return { ok: true };
        }
        if (this.app.storage) {
          this.app.storage.salvar(snapshot);
          return { ok: true };
        }
      }

      const snapshotMinimo = {
        cenaAtual: this.app?.sceneManager?.cenaAtual || 'ExplorationScene',
        jogador: this.app.playerService.obterEstado()
      };

      if (this.app?.saveManager) {
        const res = await this.app.saveManager.salvarSlot('slot_1', snapshotMinimo, { tipoSave: 'manual' });
        if (!res?.ok) {
          return { ok: false, motivo: res?.motivo || 'Falha ao gravar no SaveManager.' };
        }
        return { ok: true };
      }

      if (this.app?.storage) {
        this.app.storage.salvar(snapshotMinimo);
        return { ok: true };
      }

      return { ok: false, motivo: 'Nenhum sistema de salvamento disponível.' };
    } catch (erro) {
      return { ok: false, motivo: erro?.message || 'Erro inesperado ao salvar.' };
    }
  }

  definirFeedback(mensagem, cor = '#fde68a') {
    this.ultimoFeedback = mensagem;
    const el = document.getElementById('editor-aparencia-feedback');
    if (el) {
      el.style.color = cor;
      el.textContent = mensagem;
    }
  }

  async atualizarPreview() {
    const canvas = document.getElementById('editor-aparencia-preview-canvas');
    if (!canvas || !this.rascunho) return null;

    const jogador = this.app?.playerService?.obterEstado?.() || {};
    const { aparenciaEfetiva } = this.equipmentMapper.aplicarEquipamentosNaAparencia(
      this.rascunho,
      jogador.equipamentos || {},
      {
        racaId: this.rascunho.racaId,
        direcao: this.direcaoPreview,
        emCombate: false
      }
    );

    const bakerAtivo = this.obterBakerAtivo();
    const racialAtivo = this.obterRacialComposerAtivo();
    return this.previewRenderer.desenharComBaker(
      canvas,
      aparenciaEfetiva,
      {
        animacao: this.animacaoPreview,
        direcao: this.direcaoPreview,
        frameIndex: this.animacaoPreview === 'walk' ? 1 : 0
      },
      { baker: bakerAtivo, racialComposer: racialAtivo }
    );
  }

  renderizarControlesDirecao() {
    const box = document.getElementById('editor-aparencia-direcoes');
    if (!box) return;
    box.innerHTML = DIRECOES_PERSONAGEM.map((dir) => {
      const ativa = this.direcaoPreview === dir ? 'ativa' : '';
      return `<button type="button" class="btn-mini ${ativa}" data-editor-dir="${dir}">${ROTULOS_DIRECAO[dir]}</button>`;
    }).join('');

    box.querySelectorAll('[data-editor-dir]').forEach((btn) => {
      btn.addEventListener('click', () => this.definirDirecaoPreview(btn.dataset.editorDir));
    });
  }

  renderizar() {
    const abasEl = document.getElementById('editor-aparencia-abas');
    const conteudoEl = document.getElementById('editor-aparencia-conteudo');
    const resumoEl = document.getElementById('editor-aparencia-resumo');
    if (!abasEl || !conteudoEl || !this.rascunho) return;

    const racaId = this.rascunho.anatomia?.racaId || this.rascunho.racaId || 'humano';
    const defRacial = this.appearanceManager.raceResolver.obterDefinicaoRacial(racaId);

    if (resumoEl) {
      const genAtual = this.rascunho.anatomia?.genero || this.rascunho.genero || 'masculino';
      resumoEl.innerHTML = `<strong>${defRacial.nome}</strong> • Sexo: <strong>${genAtual}</strong> • Padrão: <code>128×128 Lateral 3/4</code>`;
    }

    abasEl.innerHTML = CATEGORIAS_EDITOR_ATIVAS.map((cat) => {
      const ativa = this.categoriaAtiva === cat.id ? 'ativa' : '';
      return `<button type="button" class="btn-aba-campanha ${ativa}" data-editor-cat="${cat.id}">${cat.rotulo}</button>`;
    }).join('');

    abasEl.querySelectorAll('[data-editor-cat]').forEach((btn) => {
      btn.addEventListener('click', () => this.definirCategoria(btn.dataset.editorCat));
    });

    this.renderizarControlesDirecao();

    if (this.categoriaAtiva === 'corpo') this.renderizarAbaCorpo(conteudoEl, racaId, defRacial);
    else if (this.categoriaAtiva === 'rosto') this.renderizarAbaRosto(conteudoEl, racaId);
    else if (this.categoriaAtiva === 'cabelo') this.renderizarAbaCabelo(conteudoEl, racaId);
    else if (this.categoriaAtiva === 'roupas') this.renderizarAbaRoupas(conteudoEl);
    else if (this.categoriaAtiva === 'acessorios') this.renderizarAbaAcessorios(conteudoEl);

    this.atualizarPreview();
  }

  renderizarSecaoOpcoesPecas(titulo, campo, opcoes) {
    const atual = this.obterValorAtualCampo(campo);
    const disponiveis = opcoes.filter((o) => o.disponivel);
    const botoes = opcoes
      .map((op) => {
        const selecionada = atual === op.id ? 'ativa' : '';
        const classeIndisp = op.disponivel ? '' : 'opcao-indisponivel';
        const badge = !op.disponivel
          ? `<span class="badge-indisponivel">${op.status === 'planejado' ? 'Planejado' : 'Indisponível'}</span>`
          : '';
        return `<button type="button" class="btn-peca-editor ${selecionada} ${classeIndisp}" data-editor-campo="${campo}" data-editor-valor="${op.id}" ${op.disponivel ? '' : 'disabled'} title="${op.motivoIndisponivel || op.nome}">${op.nome} ${badge}</button>`;
      })
      .join('');

    const navHtml =
      disponiveis.length > 1
        ? `<div class="editor-nav-grupo">
             <button type="button" class="btn-mini" data-editor-nav-campo="${campo}" data-editor-nav-dir="-1">◀</button>
             <button type="button" class="btn-mini" data-editor-nav-campo="${campo}" data-editor-nav-dir="1">▶</button>
           </div>`
        : '';

    return `
      <div class="bloco-sub editor-grupo">
        <div class="editor-grupo-topo">
          <strong>${titulo}</strong>
          ${navHtml}
        </div>
        <div class="editor-grade-opcoes">${botoes}</div>
      </div>`;
  }

  vincularEventosOpcoes(container, mapaNavegacao = {}) {
    container.querySelectorAll('[data-editor-campo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        this.selecionarOpcao(btn.dataset.editorCampo, btn.dataset.editorValor);
      });
    });

    container.querySelectorAll('[data-editor-nav-campo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const campo = btn.dataset.editorNavCampo;
        const passo = Number(btn.dataset.editorNavDir) || 1;
        this.navegarOpcao(campo, mapaNavegacao[campo] || [], passo);
      });
    });
  }

  renderizarAbaCorpo(container, racaId, defRacial) {
    const coresPele = this.appearanceManager.raceResolver.listarCoresPelePermitidas(racaId).map((c) => ({
      id: c.id,
      nome: c.nome,
      hex: c.hex,
      disponivel: true,
      status: 'nativo'
    }));

    const swPele = coresPele
      .map((c) => {
        const ativa = this.rascunho.corPeleId === c.id ? 'ativa' : '';
        return `<button type="button" class="btn-cor-editor ${ativa}" data-editor-campo="corPeleId" data-editor-valor="${c.id}" title="${c.nome}"><span class="swatch-cor" style="background:${c.hex}"></span>${c.nome}</button>`;
      })
      .join('');

    const generos = [
      { id: 'masculino', nome: 'MASCULINO', disponivel: true, status: 'nativo' },
      { id: 'feminino', nome: 'FEMININO', disponivel: true, status: 'nativo' }
    ];

    container.innerHTML = `
      <div class="bloco-sub editor-grupo">
        <strong>⚓ Raça (Fixa na Campanha)</strong>
        <p style="font-size:0.8rem; color:#cbd5e1; margin:0.25rem 0 0;">
          <strong>${defRacial.nome}</strong> — ${defRacial.descricao}
          <small style="display:block; color:#94a3b8; margin-top:0.2rem;">A raça define atributos e linhagem, não podendo ser alterada no editor cosmético.</small>
        </p>
      </div>
      ${this.renderizarSecaoOpcoesPecas('Sexo / Gênero (Corpo Compartilhado 128×128)', 'genero', generos)}
      <div class="bloco-sub editor-grupo">
        <strong>🎨 Tom de Pele / Pelagem</strong>
        <div class="editor-grade-cores">${swPele}</div>
      </div>
    `;

    this.vincularEventosOpcoes(container, { genero: generos });
  }

  renderizarAbaRosto(container, racaId) {
    const resolver = this.appearanceManager.raceResolver;
    const montarLista = (ids) =>
      ids.map((id) => {
        const disp = this.avaliarDisponibilidadePeca(id);
        return { id, nome: id.replace(/_/g, ' '), ...disp };
      });

    const olhos = montarLista(resolver.listarOlhosPermitidos(racaId));
    const expressoes = montarLista(resolver.listarExpressoesPermitidas(racaId));
    const barbas = montarLista(resolver.listarBarbasPermitidas(racaId));
    const marcas = montarLista(resolver.listarMarcasFaciaisPermitidas(racaId));

    const coresOlhosHtml = CORES_OLHOS_PADRAO.map((c) => {
      const ativa = this.rascunho.cabecaERosto?.olhos?.cor === c.hex ? 'ativa' : '';
      return `<button type="button" class="btn-cor-editor ${ativa}" data-editor-campo="corOlhos" data-editor-valor="${c.hex}"><span class="swatch-cor" style="background:${c.hex}"></span>${c.nome}</button>`;
    }).join('');

    container.innerHTML = `
      ${this.renderizarSecaoOpcoesPecas('Olhos', 'olhosTipo', olhos)}
      <div class="bloco-sub editor-grupo">
        <strong>🎨 Cor dos Olhos</strong>
        <div class="editor-grade-cores">${coresOlhosHtml}</div>
      </div>
      ${this.renderizarSecaoOpcoesPecas('Expressão Facial', 'expressao', expressoes)}
      ${this.renderizarSecaoOpcoesPecas('Barba & Pelos Faciais', 'barbaId', barbas)}
      ${this.renderizarSecaoOpcoesPecas('Marcas Faciais', 'marcaFacial', marcas)}
    `;

    this.vincularEventosOpcoes(container, {
      olhosTipo: olhos.filter((o) => o.disponivel),
      expressao: expressoes.filter((o) => o.disponivel),
      barbaId: barbas.filter((o) => o.disponivel),
      marcaFacial: marcas.filter((o) => o.disponivel)
    });
  }

  renderizarAbaCabelo(container, racaId) {
    const cabelos = this.appearanceManager.raceResolver.listarCabelosPermitidos(racaId).map((id) => {
      const disp = this.avaliarDisponibilidadePeca(id);
      return { id, nome: id.replace(/_/g, ' '), ...disp };
    });

    const coresHtml = CORES_CABELO_PADRAO.map((c) => {
      const ativa = this.rascunho.corCabelo === c.hex ? 'ativa' : '';
      return `<button type="button" class="btn-cor-editor ${ativa}" data-editor-campo="corCabelo" data-editor-valor="${c.hex}"><span class="swatch-cor" style="background:${c.hex}"></span>${c.nome}</button>`;
    }).join('');

    container.innerHTML = `
      ${this.renderizarSecaoOpcoesPecas('Modelo de Cabelo', 'cabeloId', cabelos)}
      <div class="bloco-sub editor-grupo">
        <strong>🎨 Cor do Cabelo</strong>
        <div class="editor-grade-cores">${coresHtml}</div>
      </div>
    `;

    this.vincularEventosOpcoes(container, { cabeloId: cabelos.filter((c) => c.disponivel) });
  }

  renderizarAbaRoupas(container) {
    const mapearAtivas = (cat) =>
      listarRoupasLateraisPorCategoria(cat).map((p) => ({
        id: p.id,
        nome: p.nome,
        categoria: cat,
        corPadrao: p.corPadrao,
        disponivel: true,
        status: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        motivoIndisponivel: null
      }));

    const tops = mapearAtivas('top');
    const bottoms = mapearAtivas('bottom');
    const footwears = mapearAtivas('footwear');

    container.innerHTML = `
      ${this.renderizarSecaoOpcoesPecas('Camisa (Top)', 'top', tops)}
      ${this.renderizarSecaoOpcoesPecas('Calça (Bottom)', 'bottom', bottoms)}
      ${this.renderizarSecaoOpcoesPecas('Calçado (Footwear)', 'footwear', footwears)}
    `;

    this.vincularEventosOpcoes(container, {
      top: tops,
      bottom: bottoms,
      footwear: footwears
    });
  }

  renderizarAbaAcessorios(container) {
    const chapeus = this.listarOpcoesVestuario('accessory');
    const oculos = this.listarOpcoesVestuario('eyewear');
    const mascaras = this.listarOpcoesVestuario('mask');
    const mochilas = this.listarOpcoesVestuario('backpack');

    const jogador = this.app?.playerService?.obterEstado?.() || {};
    const eq = jogador.equipamentos || {};
    const eqLinhas = ['arma', 'armadura', 'acessorio']
      .map((slot) => {
        const it = eq[slot];
        return `<div><strong>${slot.toUpperCase()}:</strong> ${it ? it.nome : 'Vazio'}</div>`;
      })
      .join('');

    container.innerHTML = `
      ${this.renderizarSecaoOpcoesPecas('Chapéus & Bandanas', 'accessory', chapeus)}
      ${this.renderizarSecaoOpcoesPecas('Óculos & Tapa-Olho', 'eyewear', oculos)}
      ${this.renderizarSecaoOpcoesPecas('Máscaras Faciais', 'mask', mascaras)}
      ${this.renderizarSecaoOpcoesPecas('Mochilas & Costas', 'backpack', mochilas)}
      <div class="bloco-sub editor-grupo" style="border-color:#38bdf8;">
        <strong>⚔️ Equipamentos Visuais Ativos (via Inventário)</strong>
        <small style="display:block; color:#94a3b8; margin-bottom:0.3rem;">Equipamentos equipados na Mochila são refletidos automaticamente no personagem sem alterar opções cosméticas.</small>
        <div class="grid-2-compacto">${eqLinhas}</div>
      </div>
    `;

    this.vincularEventosOpcoes(container, {
      accessory: chapeus.filter((o) => o.disponivel),
      eyewear: oculos.filter((o) => o.disponivel),
      mask: mascaras.filter((o) => o.disponivel),
      backpack: mochilas.filter((o) => o.disponivel)
    });
  }
}
