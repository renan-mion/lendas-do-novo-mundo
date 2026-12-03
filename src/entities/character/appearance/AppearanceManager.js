import { RaceAppearanceResolver } from './RaceAppearanceResolver.js';
import { AppearanceValidator } from './AppearanceValidator.js';
import { CharacterLayerComposer } from './CharacterLayerComposer.js';
import { SpriteVariantResolver } from './SpriteVariantResolver.js';
import { ClothingManager } from './clothing/ClothingManager.js';
import { CharacterRigResolver } from './CharacterRigResolver.js';
import { CharacterPartsManifestValidator } from './CharacterPartsManifestValidator.js';
import {
  adaptarParaContratoModular,
  extrairCamposLegados,
  validarEstruturaContrato
} from './CharacterAppearanceContract.js';

const MAPA_ACESSORIO_LEGADO = Object.freeze({
  chapeu_pirata: 'acc_chapeu_palha',
  bone_marinha: 'acc_bandana_pirata',
  bandana: 'acc_bandana_pirata',
  '': 'acc_nenhum'
});

/**
 * Orquestrador principal da aparência modular do personagem (Etapa 24.1).
 * Unifica raças/anatomias, rigs/âncoras, manifesto de peças, vestuário/acessórios,
 * adaptadores legados e persistência determinística retrocompatível (saves v2–v5).
 */
export class AppearanceManager {
  constructor(opcoes = {}) {
    this.raceResolver = opcoes.raceResolver || new RaceAppearanceResolver();
    this.clothingManager = opcoes.clothingManager || new ClothingManager();
    this.rigResolver = opcoes.rigResolver || new CharacterRigResolver();
    this.manifestValidator = opcoes.manifestValidator || new CharacterPartsManifestValidator();
    this.validator = new AppearanceValidator(
      this.raceResolver,
      this.clothingManager,
      this.rigResolver
    );
    this.variantResolver = new SpriteVariantResolver(this.manifestValidator);
    this.layerComposer = new CharacterLayerComposer(this.variantResolver);
  }

  criarAparenciaPadrao(racaId = 'humano') {
    const defRacial = this.raceResolver.obterDefinicaoRacial(racaId);
    const corPeleObj =
      this.raceResolver.obterCorPelePorId(defRacial.corPelePadrao) ||
      this.raceResolver.listarCoresPelePermitidas(racaId)[0];

    const cabeloId = this.raceResolver.listarCabelosPermitidos(racaId)[0] || 'cabelo_curto';
    const rostoId = this.raceResolver.listarRostosPermitidos(racaId)[0] || 'rosto_determinado';
    const variacaoVisual = this.raceResolver.listarVariacoesVisuais(racaId)[0] || 'padrao';
    const vestuarioBase = this.clothingManager.obterConjuntoPadraoParaRaca(
      racaId,
      defRacial,
      [cabeloId, rostoId]
    );

    return this.construirAparencia(racaId, {
      corPeleId: corPeleObj.id,
      corPele: corPeleObj.hex,
      cabeloId,
      corCabelo: '#0f172a',
      rostoId,
      variacaoVisual,
      vestuario: vestuarioBase
    });
  }

  /**
   * Normaliza e valida a aparência (tanto entradas legadas quanto contrato modular v2).
   */
  construirAparencia(racaId = 'humano', dadosEntrada = {}, modoEstrito = true) {
    const defRacial = this.raceResolver.obterDefinicaoRacial(racaId);

    if (modoEstrito) {
      const check = this.validator.validar(racaId, dadosEntrada);
      if (!check.valido) {
        throw new Error(check.erro);
      }
    }

    const corEntrada =
      dadosEntrada.anatomia?.paletaPele?.id ||
      dadosEntrada.anatomia?.paletaPele?.hex ||
      dadosEntrada.corPeleId ||
      dadosEntrada.corPele;

    const corResolvida =
      this.raceResolver.resolverCorPelePorHexOuId(racaId, corEntrada) ||
      this.raceResolver.obterCorPelePorId(defRacial.corPelePadrao) ||
      this.raceResolver.listarCoresPelePermitidas(racaId)[0];

    const cabelosPermitidos = this.raceResolver.listarCabelosPermitidos(racaId);
    const cabeloEntrada = dadosEntrada.cabecaERosto?.cabelo?.id || dadosEntrada.cabeloId;
    const cabeloId =
      cabeloEntrada && cabelosPermitidos.includes(cabeloEntrada)
        ? cabeloEntrada
        : cabelosPermitidos[0];

    const rostosPermitidos = this.raceResolver.listarRostosPermitidos(racaId);
    const rostoEntrada = dadosEntrada.cabecaERosto?.rostoId || dadosEntrada.rostoId;
    const rostoId =
      rostoEntrada && rostosPermitidos.includes(rostoEntrada)
        ? rostoEntrada
        : rostosPermitidos[0];

    const variacoesPermitidas = this.raceResolver.listarVariacoesVisuais(racaId);
    const varEntrada = dadosEntrada.anatomia?.variacaoVisual || dadosEntrada.variacaoVisual;
    const variacaoVisual =
      varEntrada && variacoesPermitidas.includes(varEntrada)
        ? varEntrada
        : variacoesPermitidas[0];

    // Normaliza vestuário legado (top, bottom, footwear, accessory)
    const padraoVest = this.clothingManager.obterConjuntoPadraoParaRaca(
      racaId,
      defRacial,
      [cabeloId, rostoId]
    );
    const entradaVest = dadosEntrada.vestuario || {};
    const entradaVestMod = dadosEntrada.vestimentas || {};

    const acessorioLegadoId =
      dadosEntrada.acessorio !== undefined
        ? MAPA_ACESSORIO_LEGADO[dadosEntrada.acessorio] || 'acc_chapeu_palha'
        : null;

    const vestuarioBruto = {
      top: entradaVest.top || entradaVestMod.top || {
        id: padraoVest.top?.id || 'top_camisa_pirata',
        cor: dadosEntrada.corRoupa || padraoVest.top?.cor || '#dc2626'
      },
      bottom: entradaVest.bottom || entradaVestMod.bottom || {
        id: padraoVest.bottom?.id || 'bottom_calca_aventureiro',
        cor: dadosEntrada.corCalca || padraoVest.bottom?.cor || '#1d4ed8'
      },
      footwear: entradaVest.footwear || entradaVestMod.footwear || padraoVest.footwear,
      accessory:
        entradaVest.accessory ||
        (acessorioLegadoId ? { id: acessorioLegadoId, cor: '#facc15' } : padraoVest.accessory)
    };

    const camadasVestuario = this.clothingManager.resolverCamadas(vestuarioBruto);
    const camadasModularesExtras = this.clothingManager.resolverCamadasModularesExtras({
      ...(dadosEntrada.vestimentas || {}),
      ...(dadosEntrada.acessoriosEEquipamentos || {})
    });

    const normalizada = adaptarParaContratoModular({
      racaId,
      defRacial,
      corResolvida,
      cabeloId,
      rostoId,
      variacaoVisual,
      dadosEntrada,
      camadasVestuario,
      camadasModularesExtras
    });

    normalizada.composicaoCamadas = this.layerComposer.comporCamadas(normalizada, defRacial);
    return normalizada;
  }

  gerarPlanoComposicao(aparencia) {
    const racaId = aparencia?.anatomia?.racaId || aparencia?.racaId || 'humano';
    const defRacial = this.raceResolver.obterDefinicaoRacial(racaId);
    const norm = this.construirAparencia(racaId, aparencia || {}, false);
    return this.layerComposer.comporCamadas(norm, defRacial);
  }

  obterCamadasPorDirecao(aparencia, direcao = 'baixo') {
    const racaId = aparencia?.anatomia?.racaId || aparencia?.racaId || 'humano';
    const defRacial = this.raceResolver.obterDefinicaoRacial(racaId);
    const norm = this.construirAparencia(racaId, aparencia || {}, false);
    return this.layerComposer.comporCamadasPorDirecao(norm, defRacial, direcao);
  }

  extrairLegado(aparencia) {
    return extrairCamposLegados(aparencia);
  }

  validarContrato(aparencia) {
    return validarEstruturaContrato(aparencia);
  }

  serializar(aparencia) {
    const racaId = aparencia?.anatomia?.racaId || aparencia?.racaId || 'humano';
    const norm = this.construirAparencia(racaId, aparencia || {}, false);
    const { composicaoCamadas, ...dadosPersistiveis } = norm;
    return structuredClone(dadosPersistiveis);
  }

  restaurar(dadosSalvos, racaIdFallback = 'humano') {
    const racaId = dadosSalvos?.anatomia?.racaId || dadosSalvos?.racaId || racaIdFallback;
    return this.construirAparencia(racaId, dadosSalvos || {}, false);
  }
}
