import { ClothingRegistry } from './ClothingRegistry.js';
import { ClothingCompatibility } from './ClothingCompatibility.js';
import { ClothingLayerResolver } from './ClothingLayerResolver.js';

const TODAS_CATEGORIAS_VALIDAVEIS = Object.freeze([
  'top',
  'bottom',
  'footwear',
  'accessory',
  'outerwear',
  'cape',
  'gloves',
  'belt',
  'specialOutfit',
  'headgear',
  'eyewear',
  'mask',
  'headAccessory',
  'backGear',
  'backpack'
]);

/**
 * Fachada de gerenciamento de vestuário, acessórios e compatibilidade modular.
 */
export class ClothingManager {
  constructor(pecasCustom = null) {
    this.registry = new ClothingRegistry(pecasCustom);
    this.compatibility = new ClothingCompatibility(this.registry);
    this.layerResolver = new ClothingLayerResolver(this.registry);
  }

  listarOpcoesPorCategoria(
    categoria,
    racaId,
    definicaoRacial = null,
    idsSelecionados = [],
    contexto = {}
  ) {
    return this.compatibility.listarPecasCompativeis(
      categoria,
      racaId,
      definicaoRacial,
      idsSelecionados,
      contexto
    );
  }

  obterConjuntoPadraoParaRaca(racaId, definicaoRacial = null, idsContexto = [], contexto = {}) {
    const selecionados = Array.isArray(idsContexto) ? [...idsContexto].filter(Boolean) : [];
    const pick = (cat, preferidoId) => {
      const lista = this.listarOpcoesPorCategoria(
        cat,
        racaId,
        definicaoRacial,
        selecionados,
        contexto
      );
      const escolhido = lista.find((p) => p.id === preferidoId) || lista[0] || null;
      if (escolhido) {
        selecionados.push(escolhido.id);
        return { id: escolhido.id, cor: escolhido.corPadrao };
      }
      return null;
    };

    return {
      top: pick('top', 'top_camisa_pirata'),
      bottom: pick('bottom', 'bottom_calca_aventureiro'),
      footwear: pick('footwear', 'footwear_botas_couro'),
      accessory: pick('accessory', 'acc_chapeu_palha')
    };
  }

  validarConjunto(
    vestuario,
    racaId,
    definicaoRacial = null,
    cabeloId = null,
    contextoExtra = {}
  ) {
    const idsExtrasContexto = Array.isArray(contextoExtra.idsContexto)
      ? contextoExtra.idsContexto
      : [];

    const idsSelecionados = [
      cabeloId,
      contextoExtra.rostoId,
      ...idsExtrasContexto,
      ...TODAS_CATEGORIAS_VALIDAVEIS.map((cat) => vestuario?.[cat]?.id)
    ].filter(Boolean);

    const socketsOcupados = new Map();
    if (contextoExtra.socketsPreOcupados instanceof Map) {
      for (const [k, v] of contextoExtra.socketsPreOcupados.entries()) {
        socketsOcupados.set(k, v);
      }
    }

    const contextoCompleto = {
      ...contextoExtra,
      socketsJaOcupados: socketsOcupados
    };

    for (const cat of TODAS_CATEGORIAS_VALIDAVEIS) {
      const item = vestuario?.[cat];
      if (!item || !item.id) continue;
      const res = this.compatibility.validarSelecaoPeca(
        item.id,
        item.cor,
        racaId,
        definicaoRacial,
        idsSelecionados.filter((x) => x !== item.id),
        contextoCompleto
      );
      if (!res.valido) return res;

      for (const sock of res.peca?.socketsOcupados || []) {
        socketsOcupados.set(sock, res.peca.id);
      }
    }

    return { valido: true, motivo: null, codigoIncompatibilidade: null };
  }

  resolverCamadas(vestuario) {
    return this.layerResolver.resolverCamadasVestuario(vestuario);
  }

  resolverCamadasModularesExtras(selecaoModular) {
    return this.layerResolver.resolverCamadasModularesExtras(selecaoModular);
  }
}
