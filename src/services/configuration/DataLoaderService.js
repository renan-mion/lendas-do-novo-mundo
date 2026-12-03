import mundoDados from '../../data/world/mundo_one_piece.json';
import poderesDados from '../../data/abilities/poderes.json';
import racasClassesDados from '../../data/characters/racas_classes.json';
import configSpritesDados from '../../assets/sprites/config_sprites.json';
import assetManifestDados from '../../data/assets/asset_manifest.json';
import itemsCatalogDados from '../../data/items/items_catalog.json';
import logiaDados from '../../data/fruits/logia.json';
import parameciaDados from '../../data/fruits/paramecia.json';
import zoanDados from '../../data/fruits/zoan.json';
import habilidadesConvencionaisDados from '../../data/abilities/habilidades_convencionais.json';
import backgroundsDados from '../../data/character/backgrounds.json';
import dreamsDados from '../../data/character/dreams.json';
import subracesDados from '../../data/character/races/subraces.json';
import featsDados from '../../data/progression/feats.json';
import subclassesDados from '../../data/characters/subclasses.json';
import crewRolesDados from '../../data/crew/crew_roles.json';
import fleetVesselsDados from '../../data/crew/fleet_vessels.json';
import dialsDados from '../../data/items/dials_catalog.json';
import meitoSeastoneDados from '../../data/items/meito_and_seastone.json';
import medicalDados from '../../data/medical/diseases_and_medications.json';
import grandLineDisastersDados from '../../data/world/grand_line_disasters.json';
import underworldMarketDados from '../../data/items/underworld_market.json';
import tropicalFooshaThemeDados from '../../data/world/visual_themes/tropical_foosha_theme.json';
import characterRigAnchorsDados from '../../data/character/character_rig_anchors.json';
import characterPartsManifestDados from '../../data/character/character_parts_manifest.json';
import characterPresetsDados from '../../data/character/presets/character_presets.json';
import characterRegistryDados from '../../data/character/character_registry.json';
import recolorPalettesDados from '../../data/character/palettes/recolor_palettes.json';
import zoroWanoExtractedManifestDados from '../../data/character/zoro_wano_extracted_manifest.json';
import zoroWanoDemoPresetDados from '../../data/character/presets/zoro_wano_demo_preset.json';
import { ROTAS_PADRAO, RouteRegistry, STATUS_ROTA } from '../../systems/progression/RouteRegistry.js';
import { AbilityValidator } from '../../systems/abilities/AbilityValidator.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';

/**
 * Serviço responsável por fornecer e validar os catálogos JSON do jogo
 * de forma desacoplada da renderização e do DOM.
 */
export class DataLoaderService {
  constructor(bus = null) {
    this.bus = bus;
    this.cache = null;
  }

  validarCatalogos(dados) {
    if (!dados.mundo || !Array.isArray(dados.mundo.ilhas) || !dados.mundo.mares) {
      throw new Error('Catálogo mundo_one_piece.json inválido ou incompleto.');
    }
    if (!dados.poderes || !Array.isArray(dados.poderes.akuma_no_mi) || !Array.isArray(dados.poderes.haki)) {
      throw new Error('Catálogo poderes.json inválido ou incompleto.');
    }
    if (!dados.racasClasses || !Array.isArray(dados.racasClasses.racas) || !Array.isArray(dados.racasClasses.classes)) {
      throw new Error('Catálogo racas_classes.json inválido ou incompleto.');
    }
    this.validarRotasEHabilidades(dados);
    if (!dados.sprites || !Array.isArray(dados.sprites.matriz_humanoide)) {
      throw new Error('Arquivo config_sprites.json inválido ou incompleto.');
    }
  }

  validarRotasEHabilidades(dados) {
    const registry = new RouteRegistry();
    registry.listar().forEach((rota) => {
      const { valido, erros } = registry.validarDefinicao(rota);
      if (!valido) throw new Error(`Rota inválida: ${erros.join(' ')}`);
    });
    if (!registry.listarJogaveis().some((r) => r.id === 'pirate')) {
      throw new Error('A rota Pirata precisa estar marcada como jogável.');
    }

    const validador = new AbilityValidator();
    const lista = dados.habilidadesConvencionais?.habilidades;
    if (!Array.isArray(lista)) {
      throw new Error('Catálogo habilidades_convencionais.json inválido ou incompleto.');
    }
    lista.forEach((hab) => {
      const { valido, erros } = validador.validarDefinicao(hab);
      if (!valido) throw new Error(`Habilidade convencional inválida: ${erros.join(' ')}`);
    });
  }

  async carregarTodos() {
    if (this.cache) {
      return this.cache;
    }

    const frutasModulares = [
      ...structuredClone(logiaDados),
      ...structuredClone(parameciaDados),
      ...structuredClone(zoanDados)
    ];

    const dados = {
      mundo: structuredClone(mundoDados),
      poderes: structuredClone(poderesDados),
      frutas: frutasModulares,
      itens: structuredClone(itemsCatalogDados.itens || []),
      racasClasses: structuredClone(racasClassesDados),
      backgrounds: structuredClone(backgroundsDados.backgrounds || []),
      dreams: structuredClone(dreamsDados.dreams || []),
      subracas: structuredClone(subracesDados.subracasPorRaca || {}),
      feats: structuredClone(featsDados.feats || []),
      subclasses: structuredClone(subclassesDados.subclasses || []),
      crewRoles: structuredClone(crewRolesDados.roles || []),
      fleetVessels: structuredClone(fleetVesselsDados.modelosFrota || []),
      dials: structuredClone(dialsDados.dials || []),
      meitos: structuredClone(meitoSeastoneDados.armasMeito || []),
      equipamentosKairoseki: structuredClone(meitoSeastoneDados.equipamentosKairoseki || []),
      forjaReceitas: structuredClone(meitoSeastoneDados.receitasForja || []),
      doencas: structuredClone(medicalDados.doencas || []),
      medicamentos: structuredClone(medicalDados.medicamentos || []),
      desastresGrandLine: structuredClone(grandLineDisastersDados.desastres || []),
      mercadoNegro: structuredClone(underworldMarketDados.estoqueClandestino || []),
      rotas: structuredClone(ROTAS_PADRAO),
      habilidadesConvencionais: structuredClone(habilidadesConvencionaisDados),
      sprites: structuredClone(configSpritesDados),
      assetManifest: structuredClone(assetManifestDados),
      visualThemes: {
        tropical_foosha: structuredClone(tropicalFooshaThemeDados)
      },
      characterRigAnchors: structuredClone(characterRigAnchorsDados),
      characterPartsManifest: structuredClone(characterPartsManifestDados),
      characterPresets: structuredClone(characterPresetsDados),
      characterRegistry: structuredClone(characterRegistryDados),
      recolorPalettes: structuredClone(recolorPalettesDados),
      zoroWanoExtractedManifest: structuredClone(zoroWanoExtractedManifestDados),
      zoroWanoDemoPreset: structuredClone(zoroWanoDemoPresetDados)
    };

    this.validarCatalogos(dados);
    this.cache = dados;

    this.bus?.emit(EVENTOS_JOGO.DADOS_CARREGADOS, {
      totalIlhas: dados.mundo.ilhas.length,
      totalFrutas: dados.frutas.length
    });

    return this.cache;
  }
}
