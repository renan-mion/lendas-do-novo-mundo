import { CharacterPresetService } from '../entities/character/presets/CharacterPresetService.js';
import { CharacterRegistryService } from '../entities/character/CharacterRegistryService.js';
import { STATUS_DISPONIBILIDADE_ASSET } from '../entities/character/appearance/CharacterAppearanceContract.js';
import { ESTADOS_CONVERSAO_PERSONAGEM } from '../entities/character/presets/CharacterPresetContract.js';

/**
 * Ferramenta de desenvolvimento e auditoria de prontidão modular (Etapa 24.5 -> 24.6).
 * Estritamente isolada do fluxo normal do jogador e da interface de produção.
 */
export class CharacterModularityDevTool {
  constructor(opcoes = {}) {
    this.presetService = opcoes.presetService || new CharacterPresetService();
    this.characterRegistry =
      opcoes.characterRegistry ||
      new CharacterRegistryService({ presetService: this.presetService });
    this.manifestValidator = opcoes.manifestValidator || this.presetService.manifestValidator;
    this.rigResolver = opcoes.rigResolver || this.presetService.rigResolver;
  }

  listarPresets(categoria = null) {
    return categoria
      ? this.presetService.registry.listarPorCategoria(categoria)
      : this.presetService.registry.listarTodos();
  }

  listarPersonagens(filtros = {}) {
    let lista = this.characterRegistry.listarTodos();
    if (filtros.categoria) lista = lista.filter((c) => c.categoria === filtros.categoria);
    if (filtros.tipoEntidade) lista = lista.filter((c) => c.tipoEntidade === filtros.tipoEntidade);
    if (filtros.estadoConversao) {
      lista = lista.filter((c) => c.estadoConversao === filtros.estadoConversao);
    }
    return lista;
  }

  listarPersonagensSemPreset() {
    return this.characterRegistry.listarSemPreset();
  }

  listarPecasPorStatus() {
    return {
      disponiveis: this.manifestValidator.listarPorStatus(STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL),
      planejadas: this.manifestValidator.listarPorStatus(STATUS_DISPONIBILIDADE_ASSET.PLANEJADO),
      ausentes: this.manifestValidator.listarPorStatus(STATUS_DISPONIBILIDADE_ASSET.AUSENTE)
    };
  }

  validarTodosPresets() {
    const resultados = this.presetService.registry
      .listarTodos()
      .map((p) => this.presetService.validarPreset(p.id));
    const invalidos = resultados.filter((r) => !r.valido);
    return {
      valido: invalidos.length === 0,
      totalPresets: resultados.length,
      totalValidos: resultados.length - invalidos.length,
      totalInvalidos: invalidos.length,
      erros: invalidos.flatMap((r) => r.erros),
      resultados
    };
  }

  validarManifesto(opcoes = {}) {
    return this.manifestValidator.validarManifesto(this.manifestValidator.manifesto, opcoes);
  }

  detectarReferenciasInvalidas() {
    const erros = [];
    const valReg = this.characterRegistry.validarRegistro();
    if (!valReg.valido) {
      for (const e of valReg.erros) erros.push({ origem: 'character_registry', erro: e });
    }
    const valPresets = this.validarTodosPresets();
    if (!valPresets.valido) {
      for (const e of valPresets.erros) erros.push({ origem: 'character_presets', erro: e });
    }
    const valRigs = this.rigResolver.validarTodosRigs();
    if (!valRigs.valido) {
      for (const e of valRigs.erros) erros.push({ origem: 'character_rig_anchors', erro: e });
    }
    const valMf = this.validarManifesto();
    if (!valMf.valido) {
      for (const e of valMf.erros) erros.push({ origem: 'character_parts_manifest', erro: e });
    }
    return {
      limpo: erros.length === 0,
      totalProblemas: erros.length,
      problemas: erros
    };
  }

  verificarAnimacoesDisponiveis() {
    const relatorio = [];
    for (const preset of this.presetService.registry.listarTodos()) {
      const val = this.presetService.validarPreset(preset.id);
      relatorio.push({
        presetId: preset.id,
        categoria: preset.categoria,
        rigId: preset.rigId,
        direcoesSuportadas: val.animacoes.direcoesSuportadas,
        disponiveis: val.animacoes.animacoesDisponiveis,
        incompletas: val.animacoes.animacoesIncompletas,
        fallbacks: val.animacoes.fallbacksSelecionados
      });
    }
    return relatorio;
  }

  /**
   * Produz um relatório completo de prontidão para orientar a produção e importação
   * de PNGs definitivos na Etapa 24.6.
   */
  gerarRelatorioPreparacaoEtapa24_6() {
    const personagens = this.characterRegistry.listarTodos();
    const semPreset = this.listarPersonagensSemPreset();
    const pecasStatus = this.listarPecasPorStatus();
    const validacaoPresets = this.validarTodosPresets();
    const validacaoManifesto = this.validarManifesto();
    const referencias = this.detectarReferenciasInvalidas();
    const animacoes = this.verificarAnimacoesDisponiveis();

    const porEstado = {
      [ESTADOS_CONVERSAO_PERSONAGEM.LEGADO]: 0,
      [ESTADOS_CONVERSAO_PERSONAGEM.PREPARADO]: 0,
      [ESTADOS_CONVERSAO_PERSONAGEM.PARCIAL]: 0,
      [ESTADOS_CONVERSAO_PERSONAGEM.MODULAR]: 0
    };
    const porCategoria = {};

    for (const p of personagens) {
      porEstado[p.estadoConversao] = (porEstado[p.estadoConversao] || 0) + 1;
      porCategoria[p.categoria] = (porCategoria[p.categoria] || 0) + 1;
    }

    return {
      geradoEm: new Date().toISOString(),
      etapaAlvoProxima: '24.6',
      prontoParaImportacaoAssets: referencias.limpo && validacaoPresets.valido && validacaoManifesto.valido,
      resumoPersonagens: {
        totalRegistrados: personagens.length,
        semPreset: semPreset.map((p) => p.id),
        porEstadoConversao: porEstado,
        porCategoria
      },
      resumoPresets: {
        total: validacaoPresets.totalPresets,
        validos: validacaoPresets.totalValidos,
        invalidos: validacaoPresets.totalInvalidos
      },
      resumoManifesto: {
        totalPecas: validacaoManifesto.totalPecas,
        disponiveis: pecasStatus.disponiveis.length,
        planejadas: pecasStatus.planejadas.length,
        ausentes: pecasStatus.ausentes.length,
        manifestoValido: validacaoManifesto.valido
      },
      integridadeReferencias: referencias,
      animacoesPorPreset: animacoes
    };
  }
}
