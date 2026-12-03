import { AppearanceManager } from '../appearance/AppearanceManager.js';
import {
  STATUS_DISPONIBILIDADE_ASSET,
  validarEstruturaContrato
} from '../appearance/CharacterAppearanceContract.js';
import { EquipmentVisualMapper } from '../appearance/EquipmentVisualMapper.js';
import { CharacterPresetRegistry } from './CharacterPresetRegistry.js';
import {
  ESTADOS_CONVERSAO_PERSONAGEM,
  avaliarAnimacoesPreset,
  validarEstruturaPreset
} from './CharacterPresetContract.js';

/**
 * Serviço de validação e aplicação de presets modulares de aparência (Etapa 24.5).
 *
 * Responsabilidades:
 * - Validar presets contra estrutura, raça, rig, manifesto de peças e AppearanceValidator
 * - Aplicar um preset gerando uma instância totalmente independente de aparência v2
 * - Informar com precisão quais peças do preset estão `disponivel`, `planejado` ou `ausente`
 *   (nunca apresentando presets com peças planejadas como prontos em PNG)
 * - Aplicar fallback seguro quando um preset for inválido ou não encontrado.
 */
export class CharacterPresetService {
  constructor(opcoes = {}) {
    this.registry = opcoes.registry || new CharacterPresetRegistry(opcoes.presetsData || null);
    this.appearanceManager = opcoes.appearanceManager || new AppearanceManager();
    this.rigResolver = opcoes.rigResolver || this.appearanceManager.rigResolver;
    this.manifestValidator = opcoes.manifestValidator || this.appearanceManager.manifestValidator;
    this.equipmentMapper =
      opcoes.equipmentMapper ||
      new EquipmentVisualMapper({ appearanceManager: this.appearanceManager });
  }

  /**
   * Converte um preset para o formato de entrada aceito por `AppearanceManager.construirAparencia`.
   */
  converterPresetParaEntradaAparencia(preset) {
    const p = structuredClone(preset);
    const cores = p.cores || {};
    const pecas = p.pecasPorCamada || {};
    const acess = p.acessorios || {};

    return {
      racaId: p.racaId,
      formatoCorpo: p.formatoCorpo,
      variacaoVisual: p.variacaoVisual || 'padrao',
      corPeleId: cores.corPeleId,
      corPele: cores.corPele,
      cabeloId: pecas.hair || 'careca',
      corCabelo: cores.corCabelo || '#0f172a',
      anatomia: {
        racaId: p.racaId,
        rigId: p.rigId,
        formatoCorpo: p.formatoCorpo,
        variacaoVisual: p.variacaoVisual || 'padrao'
      },
      cabecaERosto: {
        olhos: {
          tipo: pecas.eyes || 'olhos_determinados',
          cor: cores.corOlhos || '#0f172a'
        },
        expressao: pecas.expression || 'expr_neutra',
        barba: {
          id: pecas.facialHair || 'barba_nenhuma',
          cor: cores.corCabelo || '#0f172a'
        },
        marcasFaciais: pecas.faceMark ? [pecas.faceMark] : [],
        cabelo: {
          id: pecas.hair || 'careca',
          cor: cores.corCabelo || '#0f172a'
        }
      },
      vestuario: {
        top: pecas.top ? { id: pecas.top, cor: cores.corTop } : null,
        bottom: pecas.bottom ? { id: pecas.bottom, cor: cores.corBottom } : null,
        footwear: pecas.footwear ? { id: pecas.footwear, cor: cores.corFootwear } : null,
        accessory: acess.accessory ? { id: acess.accessory, cor: cores.corAccessory || '#ffffff' } : null
      },
      vestimentas: {
        top: pecas.top ? { id: pecas.top, cor: cores.corTop } : null,
        bottom: pecas.bottom ? { id: pecas.bottom, cor: cores.corBottom } : null,
        footwear: pecas.footwear ? { id: pecas.footwear, cor: cores.corFootwear } : null,
        outerwear: pecas.outerwear ? { id: pecas.outerwear, cor: cores.corOuterwear } : null,
        cape: pecas.backGear && String(pecas.backGear).startsWith('cape_')
          ? { id: pecas.backGear, cor: cores.corCape }
          : null
      },
      acessoriosEEquipamentos: {
        eyewear: acess.eyewear ? { id: acess.eyewear, cor: cores.corEyewear } : null,
        mask: acess.mask ? { id: acess.mask, cor: cores.corMask } : null,
        backpack: acess.backpack ? { id: acess.backpack, cor: cores.corBackpack } : null
      }
    };
  }

  /**
   * Inspeciona todas as peças referenciadas por um preset contra o manifesto real
   * sem nunca promover `planejado` para `disponivel`.
   */
  inspecionarDisponibilidadePecas(preset) {
    const pecas = preset?.pecasPorCamada || {};
    const disponiveis = [];
    const planejadas = [];
    const ausentes = [];
    const referenciasInvalidas = [];

    for (const [camada, partId] of Object.entries(pecas)) {
      if (!partId) continue;
      const meta = this.manifestValidator?.obterPeca?.(partId);
      if (!meta) {
        referenciasInvalidas.push({ camada, partId, motivo: 'Peça não encontrada no manifesto.' });
        continue;
      }
      if (meta.statusDisponibilidade === STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL && meta.caminho) {
        disponiveis.push({ camada, partId, caminho: meta.caminho });
      } else if (meta.statusDisponibilidade === STATUS_DISPONIBILIDADE_ASSET.PLANEJADO) {
        planejadas.push({ camada, partId, caminhoPrevisto: meta.caminhoPrevisto || null });
      } else {
        ausentes.push({ camada, partId, caminho: meta.caminho || meta.caminhoPrevisto || null });
      }
    }

    const totalReferenciadas =
      disponiveis.length + planejadas.length + ausentes.length + referenciasInvalidas.length;

    let estadoConversao = ESTADOS_CONVERSAO_PERSONAGEM.PREPARADO;
    if (referenciasInvalidas.length > 0) {
      estadoConversao = ESTADOS_CONVERSAO_PERSONAGEM.LEGADO;
    } else if (totalReferenciadas > 0 && disponiveis.length === totalReferenciadas) {
      estadoConversao = ESTADOS_CONVERSAO_PERSONAGEM.MODULAR;
    } else if (disponiveis.length > 0) {
      estadoConversao = ESTADOS_CONVERSAO_PERSONAGEM.PARCIAL;
    }

    return {
      totalReferenciadas,
      disponiveis,
      planejadas,
      ausentes,
      referenciasInvalidas,
      prontoParaRenderizacaoModular:
        totalReferenciadas > 0 &&
        disponiveis.length === totalReferenciadas &&
        referenciasInvalidas.length === 0,
      estadoConversaoCalculado: estadoConversao
    };
  }

  /**
   * Valida completamente um preset (estrutura, raça, rig, referências do manifesto e AppearanceValidator).
   */
  validarPreset(presetOuId) {
    const preset = typeof presetOuId === 'string' ? this.registry.obter(presetOuId) : presetOuId;
    if (!preset) {
      return {
        valido: false,
        presetId: typeof presetOuId === 'string' ? presetOuId : null,
        erros: [`Preset não encontrado: "${presetOuId}".`],
        disponibilidadeAssets: null,
        animacoes: null
      };
    }

    const erros = [];
    const checkEst = validarEstruturaPreset(preset);
    if (!checkEst.valido) erros.push(...checkEst.erros);

    if (preset.racaId && !this.appearanceManager.raceResolver.possuiRaca(preset.racaId)) {
      erros.push(`Raça inexistente no preset "${preset.id}": "${preset.racaId}".`);
    }

    if (preset.rigId && !this.rigResolver.possuiRig(preset.rigId)) {
      erros.push(`Rig inexistente no preset "${preset.id}": "${preset.rigId}".`);
    }

    const disp = this.inspecionarDisponibilidadePecas(preset);
    for (const refInv of disp.referenciasInvalidas) {
      erros.push(`Referência inválida na camada "${refInv.camada}" do preset "${preset.id}": "${refInv.partId}".`);
    }

    if (erros.length === 0) {
      const entrada = this.converterPresetParaEntradaAparencia(preset);
      const checkAp = this.appearanceManager.validator.validar(preset.racaId, entrada);
      if (!checkAp.valido) {
        erros.push(`Preset "${preset.id}" rejeitado pelo AppearanceValidator: ${checkAp.erro}`);
      }
    }

    const animacoes = avaliarAnimacoesPreset(preset.configuracaoAnimacoes);
    return {
      valido: erros.length === 0,
      presetId: preset.id,
      erros,
      disponibilidadeAssets: disp,
      animacoes
    };
  }

  /**
   * Aplica um preset produzindo uma aparência modular v2 100% independente (clonada).
   * Caso o preset seja inválido ou inexistente, aplica fallback seguro sem lançar exceção.
   */
  aplicarPreset(presetOuId, opcoes = {}) {
    const racaFallback = opcoes.racaFallback || 'humano';
    const preset = typeof presetOuId === 'string' ? this.registry.obter(presetOuId) : structuredClone(presetOuId || null);
    const validacao = this.validarPreset(preset);

    if (!validacao.valido || !preset) {
      const padrao = this.appearanceManager.criarAparenciaPadrao(racaFallback);
      const serializada = this.appearanceManager.serializar(padrao);
      return {
        ok: false,
        usouFallback: true,
        motivoFallback: validacao.erros.join(' ') || 'Preset inválido ou ausente.',
        presetId: typeof presetOuId === 'string' ? presetOuId : preset?.id || null,
        aparencia: serializada,
        equipamentosVisuaisPreset: { arma: null, armadura: null, acessorio: null },
        disponibilidadeAssets: validacao.disponibilidadeAssets,
        animacoes: avaliarAnimacoesPreset(null),
        estadoConversao: ESTADOS_CONVERSAO_PERSONAGEM.LEGADO
      };
    }

    const entrada = this.converterPresetParaEntradaAparencia(preset);
    const construida = this.appearanceManager.construirAparencia(preset.racaId, entrada, true);
    let aparenciaFinal = this.appearanceManager.serializar(construida);

    // Opcionalmente projeta equipamentos visuais declarados no preset (ex.: prévia de NPC/chefe)
    if (opcoes.incluirEquipamentosVisuais && preset.equipamentosVisuais) {
      const eqObj = {};
      for (const [slot, itemId] of Object.entries(preset.equipamentosVisuais)) {
        if (itemId) eqObj[slot] = itemId;
      }
      if (Object.keys(eqObj).length > 0) {
        const proj = this.equipmentMapper.aplicarEquipamentosNaAparencia(aparenciaFinal, eqObj, {
          racaId: preset.racaId,
          direcao: opcoes.direcao || 'baixo',
          emCombate: Boolean(opcoes.emCombate)
        });
        const { composicaoCamadas: _c, ...semComp } = proj.aparenciaEfetiva;
        aparenciaFinal = structuredClone(semComp);
      }
    }

    const checkContrato = validarEstruturaContrato(aparenciaFinal);
    if (!checkContrato.valido) {
      const padrao = this.appearanceManager.criarAparenciaPadrao(preset.racaId);
      return {
        ok: false,
        usouFallback: true,
        motivoFallback: checkContrato.erros.join(' '),
        presetId: preset.id,
        aparencia: this.appearanceManager.serializar(padrao),
        equipamentosVisuaisPreset: { arma: null, armadura: null, acessorio: null },
        disponibilidadeAssets: validacao.disponibilidadeAssets,
        animacoes: validacao.animacoes,
        estadoConversao: ESTADOS_CONVERSAO_PERSONAGEM.LEGADO
      };
    }

    return {
      ok: true,
      usouFallback: false,
      motivoFallback: null,
      presetId: preset.id,
      nomePreset: preset.nome,
      categoria: preset.categoria,
      rigId: preset.rigId,
      aparencia: structuredClone(aparenciaFinal),
      equipamentosVisuaisPreset: structuredClone(preset.equipamentosVisuais || { arma: null, armadura: null, acessorio: null }),
      disponibilidadeAssets: validacao.disponibilidadeAssets,
      animacoes: validacao.animacoes,
      estadoConversao: validacao.disponibilidadeAssets.estadoConversaoCalculado
    };
  }
}
