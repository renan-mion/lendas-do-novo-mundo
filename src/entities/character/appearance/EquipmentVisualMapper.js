import itemsCatalogData from '../../../data/items/items_catalog.json';
import { AppearanceManager } from './AppearanceManager.js';

/**
 * Mapa declarativo padrão de fallback (orientado por metadados) associando
 * slots/categorias de equipamento às 19 camadas do contrato modular da Etapa 24.1.
 */
export const CAMADA_PADRAO_POR_SLOT_EQUIPAMENTO = Object.freeze({
  camisa: 'top',
  top: 'top',
  calca: 'bottom',
  bottom: 'bottom',
  armadura: 'outerwear',
  casaco: 'outerwear',
  outerwear: 'outerwear',
  calcado: 'footwear',
  footwear: 'footwear',
  chapeu: 'headgear',
  headgear: 'headgear',
  costas: 'backGear',
  mochila: 'backGear',
  capa: 'backGear',
  backGear: 'backGear',
  acessorio: 'accessories',
  accessories: 'accessories',
  arma: 'weaponFront',
  weaponFront: 'weaponFront',
  armaSecundaria: 'weaponBack',
  escudo: 'weaponBack',
  weaponBack: 'weaponBack'
});

const CAMADAS_MODULARES_EQUIPAVEIS = new Set([
  'top',
  'bottom',
  'outerwear',
  'footwear',
  'headgear',
  'accessories',
  'backGear',
  'weaponFront',
  'weaponBack'
]);

/**
 * Mapeia equipamentos efetivamente equipados para a aparência modular do personagem
 * de forma 100% orientada a metadados (Etapa 24.4).
 *
 * Garantias:
 * - Nunca modifica atributos, HP, defesa ou bônus de gameplay do personagem.
 * - Nunca muta o objeto original de aparência cosmética nem o objeto de equipamentos.
 * - Remover um equipamento remove sua projeção visual e restaura a peça cosmética subjacente.
 * - Armas respeitam estado (`emCombate`) e orientação (`direcao`) para alternar entre
 *   `weaponFront` e `weaponBack`.
 */
export class EquipmentVisualMapper {
  constructor(opcoes = {}) {
    this.appearanceManager = opcoes.appearanceManager || new AppearanceManager();
    this.catalogoItens = new Map();
    const lista = opcoes.itensCatalogo || itemsCatalogData.itens || [];
    for (const item of lista) {
      if (item?.id) this.catalogoItens.set(item.id, structuredClone(item));
    }
  }

  obterMetadadosItem(item) {
    if (!item) return null;
    if (typeof item === 'string') {
      return this.catalogoItens.get(item) || null;
    }
    const base = item.id ? this.catalogoItens.get(item.id) : null;
    if (!base) return item;
    return {
      ...base,
      ...item,
      visual: item.visual || base.visual || null
    };
  }

  /**
   * Resolve qual camada modular e quais propriedades visuais um item equipado ocupa.
   */
  resolverCamadaVisualItem(itemBruto, contexto = {}) {
    const item = this.obterMetadadosItem(itemBruto);
    if (!item) return null;

    const visual = item.visual || {};
    const slot = item.slot || item.categoria || null;
    let camada =
      visual.camada ||
      (item.subcategoria && CAMADA_PADRAO_POR_SLOT_EQUIPAMENTO[item.subcategoria]) ||
      (slot && CAMADA_PADRAO_POR_SLOT_EQUIPAMENTO[slot]) ||
      null;

    // Para armas, permite alternar camada conforme estado de combate e orientação
    if (camada === 'weaponFront' || camada === 'weaponBack' || slot === 'arma') {
      const emCombate = Boolean(contexto.emCombate);
      const direcao = contexto.direcao || 'baixo';
      if (visual.camadaCombate && emCombate) {
        camada = visual.camadaCombate;
      } else if (visual.camadaRepouso && !emCombate && direcao === 'cima') {
        camada = visual.camadaRepouso;
      } else if (!visual.camada) {
        camada = !emCombate && direcao === 'cima' ? 'weaponBack' : 'weaponFront';
      }
    }

    if (!camada || !CAMADAS_MODULARES_EQUIPAVEIS.has(camada)) {
      return null;
    }

    const partId = visual.partId || item.partId || item.spriteKey || item.id;
    const cor = item.laminaNegra ? '#0f172a' : visual.cor || item.cor || '#ffffff';

    return {
      itemId: item.id,
      nome: item.nome || item.id,
      slotOrigem: slot,
      camada,
      partId,
      spriteKey: visual.spriteKey || partId,
      cor,
      duasMaos: Boolean(visual.duasMaos),
      laminaNegra: Boolean(item.laminaNegra),
      kairoseki: Boolean(item.kairoseki)
    };
  }

  /**
   * Projeta um conjunto de equipamentos sobre uma cópia da aparência base do personagem,
   * retornando a aparência efetiva para renderização sem alterar a aparência cosmética salva
   * nem os atributos do personagem.
   */
  aplicarEquipamentosNaAparencia(aparenciaBase, equipamentos = {}, contexto = {}) {
    const racaId =
      contexto.racaId ||
      aparenciaBase?.anatomia?.racaId ||
      aparenciaBase?.racaId ||
      'humano';

    const baseNorm = this.appearanceManager.construirAparencia(racaId, aparenciaBase || {}, false);
    const { composicaoCamadas: _descartar, ...copia } = structuredClone(baseNorm);

    // Limpa projeções anteriores de equipamentos visuais para evitar duplicações ou sobras
    copia.acessoriosEEquipamentos.equipamentosVisuais = {
      arma: null,
      armadura: null,
      acessorio: null
    };
    copia.acessoriosEEquipamentos.weapons = {
      maoPrincipal: null,
      maoSecundaria: null
    };

    const camadasAfetadas = new Set();
    const mapaVisualPorCamada = {};

    for (const [slotChave, item] of Object.entries(equipamentos || {})) {
      if (!item) continue;
      const proj = this.resolverCamadaVisualItem(item, contexto);
      if (!proj) continue;

      camadasAfetadas.add(proj.camada);
      mapaVisualPorCamada[proj.camada] = proj;

      if (slotChave === 'arma' || slotChave === 'armadura' || slotChave === 'acessorio') {
        copia.acessoriosEEquipamentos.equipamentosVisuais[slotChave] = {
          id: proj.itemId,
          nome: proj.nome,
          camada: proj.camada,
          partId: proj.partId,
          cor: proj.cor
        };
      }

      const pecaVisual = {
        id: proj.partId,
        nome: proj.nome,
        categoria: proj.camada,
        spriteKey: proj.spriteKey,
        cor: proj.cor,
        origemEquipamentoId: proj.itemId
      };

      if (proj.camada === 'top') {
        copia.vestimentas.top = pecaVisual;
        copia.vestuario.top = pecaVisual;
        copia.corRoupa = proj.cor;
      } else if (proj.camada === 'bottom') {
        copia.vestimentas.bottom = pecaVisual;
        copia.vestuario.bottom = pecaVisual;
        copia.corCalca = proj.cor;
      } else if (proj.camada === 'footwear') {
        copia.vestimentas.footwear = pecaVisual;
        copia.vestuario.footwear = pecaVisual;
      } else if (proj.camada === 'outerwear') {
        copia.vestimentas.outerwear = pecaVisual;
      } else if (proj.camada === 'headgear') {
        copia.acessoriosEEquipamentos.headgear = pecaVisual;
      } else if (proj.camada === 'backGear') {
        copia.acessoriosEEquipamentos.backGear = pecaVisual;
      } else if (proj.camada === 'accessories') {
        copia.acessoriosEEquipamentos.eyewear = copia.acessoriosEEquipamentos.eyewear || null;
        copia.vestimentas.belt = pecaVisual;
      } else if (proj.camada === 'weaponFront') {
        copia.acessoriosEEquipamentos.weapons.maoPrincipal = {
          ...pecaVisual,
          duasMaos: proj.duasMaos
        };
      } else if (proj.camada === 'weaponBack') {
        copia.acessoriosEEquipamentos.weapons.maoSecundaria = pecaVisual;
      }
    }

    const defRacial = this.appearanceManager.raceResolver.obterDefinicaoRacial(racaId);
    copia.composicaoCamadas = this.appearanceManager.layerComposer.comporCamadas(copia, defRacial);

    return {
      aparenciaEfetiva: copia,
      camadasAfetadas: [...camadasAfetadas],
      mapaVisualPorCamada
    };
  }
}
