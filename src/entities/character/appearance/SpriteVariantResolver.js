import { STATUS_DISPONIBILIDADE_ASSET } from './CharacterAppearanceContract.js';

/**
 * Seleciona identificadores e metadados de sprite/peça modular para cada camada
 * (tanto no contrato legado de 10 camadas quanto no contrato modular de 19 camadas),
 * consultando o manifesto sem exigir PNGs físicos ainda não produzidos.
 */
export class SpriteVariantResolver {
  constructor(manifestValidator = null) {
    this.manifestValidator = manifestValidator;
  }

  enriquecerComManifesto(partId, fallbackSpriteKey = null) {
    const meta = partId ? this.manifestValidator?.obterPeca?.(partId) : null;
    if (meta) {
      return {
        partId: meta.id,
        spriteKey: fallbackSpriteKey || meta.id,
        caminho: meta.caminho, // null quando statusDisponibilidade === 'planejado'
        caminhoPrevisto: meta.caminhoPrevisto || null,
        statusDisponibilidade: meta.statusDisponibilidade
      };
    }
    return {
      partId: partId || null,
      spriteKey: fallbackSpriteKey,
      caminho: null,
      caminhoPrevisto: null,
      statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.PLANEJADO
    };
  }

  /**
   * Resolução legada das 10 camadas (preservada para compatibilidade integral).
   */
  resolverCaminhosCamadas(aparenciaNormalizada, definicaoRacial) {
    const racaId = aparenciaNormalizada.racaId || 'humano';
    const formatoCorpo = aparenciaNormalizada.anatomia?.formatoCorpo || definicaoRacial?.formatoCorpo || 'padrao';
    const variacao = aparenciaNormalizada.variacaoVisual || 'padrao';
    const cabeloId = aparenciaNormalizada.cabeloId || 'cabelo_curto';
    const rostoId = aparenciaNormalizada.rostoId || 'rosto_determinado';

    const vest = aparenciaNormalizada.vestuario || {};

    return {
      body: {
        spriteKey: `bodies/body_${formatoCorpo}`,
        cor: aparenciaNormalizada.corPele
      },
      skin: {
        spriteKey: `bodies/skin_${formatoCorpo}`,
        cor: aparenciaNormalizada.corPele
      },
      head: {
        spriteKey: `bodies/head_${formatoCorpo}`,
        cor: aparenciaNormalizada.corPele
      },
      face: {
        spriteKey: `faces/${rostoId}`,
        cor: '#ffffff'
      },
      racialFeatures:
        (definicaoRacial?.elementosRaciais || []).length > 0
          ? {
              spriteKey: `races/${racaId}_${variacao}`,
              elementos: structuredClone(definicaoRacial.elementosRaciais),
              cor: definicaoRacial.elementosRaciais[0]?.corHex || aparenciaNormalizada.corPele
            }
          : null,
      hair:
        cabeloId && cabeloId !== 'careca'
          ? {
              spriteKey: `hair/${cabeloId}`,
              cor: aparenciaNormalizada.corCabelo || '#0f172a'
            }
          : null,
      top: vest.top?.spriteKey
        ? { spriteKey: vest.top.spriteKey, cor: vest.top.cor, id: vest.top.id }
        : null,
      bottom: vest.bottom?.spriteKey
        ? { spriteKey: vest.bottom.spriteKey, cor: vest.bottom.cor, id: vest.bottom.id }
        : null,
      footwear: vest.footwear?.spriteKey
        ? { spriteKey: vest.footwear.spriteKey, cor: vest.footwear.cor, id: vest.footwear.id }
        : null,
      accessories: vest.accessory?.spriteKey
        ? { spriteKey: vest.accessory.spriteKey, cor: vest.accessory.cor, id: vest.accessory.id }
        : null
    };
  }

  /**
   * Resolução unificada das 19 camadas modulares (Etapa 24.1),
   * contemplando cabeça/olhos/expressão/barba/marcas, roupas externas, capas segmentadas,
   * acessórios nas costas e armas frontais/traseiras.
   */
  resolverCamadasModulares(aparenciaNormalizada, definicaoRacial) {
    const racaId = aparenciaNormalizada.anatomia?.racaId || aparenciaNormalizada.racaId || 'humano';
    const formatoCorpo = aparenciaNormalizada.anatomia?.formatoCorpo || definicaoRacial?.formatoCorpo || 'padrao';
    const rigId = aparenciaNormalizada.anatomia?.rigId || definicaoRacial?.rigId || 'humanoide_padrao';
    const variacao = aparenciaNormalizada.variacaoVisual || 'padrao';
    const corPele = aparenciaNormalizada.anatomia?.paletaPele?.hex || aparenciaNormalizada.corPele || '#f1c27d';
    const cab = aparenciaNormalizada.cabecaERosto || {};
    const vest = aparenciaNormalizada.vestimentas || {};
    const acess = aparenciaNormalizada.acessoriosEEquipamentos || {};

    const cabeloId = cab.cabelo?.id || aparenciaNormalizada.cabeloId || 'cabelo_curto';
    const corCabelo = cab.cabelo?.cor || aparenciaNormalizada.corCabelo || '#0f172a';
    const caudaSereianaAtiva = Boolean(racaId === 'sereiano' && aparenciaNormalizada.anatomia?.caudaAtiva);

    // Determina backGear: prioridade para capa/mochila explícita; senão asas celestiais/barbatana dorsal
    let backGear = null;
    if (acess.backpack?.spriteKey) {
      backGear = { ...this.enriquecerComManifesto(acess.backpack.id, acess.backpack.spriteKey), cor: acess.backpack.cor, id: acess.backpack.id };
    } else if (vest.cape?.spriteKey) {
      backGear = {
        ...this.enriquecerComManifesto(vest.cape.id, vest.cape.spriteKey),
        cor: vest.cape.cor,
        id: vest.cape.id,
        segmentos: ['gola_frente', 'manto_costas']
      };
    } else if (acess.backGear?.spriteKey) {
      backGear = { ...this.enriquecerComManifesto(acess.backGear.id, acess.backGear.spriteKey), cor: acess.backGear.cor, id: acess.backGear.id };
    } else if (racaId === 'habitante_do_ceu') {
      backGear = { ...this.enriquecerComManifesto('race_ceu_asas', 'races/race_ceu_asas'), cor: '#f8fafc', id: 'asas_celestiais' };
    }

    const headId =
      racaId === 'mink'
        ? 'head_mink'
        : formatoCorpo === 'robusto'
        ? 'head_robusta'
        : 'head_padrao';

    const marcasAtivas = (cab.marcasFaciais || []).filter((m) => m && m !== 'marca_nenhuma');
    const barbaAtiva = cab.barba?.id && cab.barba.id !== 'barba_nenhuma' ? cab.barba : null;

    // Acessório frontal consolidado (eyewear / mask / belt / cinto legado)
    const accFrontal = acess.eyewear?.spriteKey
      ? acess.eyewear
      : acess.mask?.spriteKey
      ? acess.mask
      : vest.belt?.spriteKey
      ? vest.belt
      : null;

    return {
      shadow: {
        id: 'shadow_base',
        spriteKey: null,
        cor: 'rgba(15, 23, 42, 0.32)',
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.PLANEJADO
      },
      body: {
        ...this.enriquecerComManifesto(`body_${formatoCorpo}`, `bodies/body_${formatoCorpo}`),
        rigId,
        formatoCorpo,
        cor: corPele
      },
      skin: {
        id: aparenciaNormalizada.anatomia?.paletaPele?.id || aparenciaNormalizada.corPeleId || 'pele_clara_pessego',
        spriteKey: `bodies/skin_${formatoCorpo}`,
        cor: corPele,
        grupo: aparenciaNormalizada.anatomia?.paletaPele?.grupo || 'humana',
        statusDisponibilidade: STATUS_DISPONIBILIDADE_ASSET.PLANEJADO
      },
      footwear:
        !caudaSereianaAtiva && vest.footwear?.spriteKey
          ? { ...this.enriquecerComManifesto(vest.footwear.id, vest.footwear.spriteKey), cor: vest.footwear.cor, id: vest.footwear.id }
          : null,
      bottom: caudaSereianaAtiva
        ? { ...this.enriquecerComManifesto('race_sereiano_cauda', 'races/race_sereiano_cauda'), cor: corPele, id: 'cauda_sereiana' }
        : vest.bottom?.spriteKey
        ? { ...this.enriquecerComManifesto(vest.bottom.id, vest.bottom.spriteKey), cor: vest.bottom.cor, id: vest.bottom.id }
        : null,
      top: vest.top?.spriteKey
        ? { ...this.enriquecerComManifesto(vest.top.id, vest.top.spriteKey), cor: vest.top.cor, id: vest.top.id }
        : null,
      outerwear: vest.outerwear?.spriteKey
        ? {
            ...this.enriquecerComManifesto(vest.outerwear.id, vest.outerwear.spriteKey),
            cor: vest.outerwear.cor,
            id: vest.outerwear.id,
            segmentos: ['ombros_frente', 'costas_longas']
          }
        : null,
      backGear,
      racialFeatures:
        (definicaoRacial?.elementosRaciais || []).length > 0
          ? {
              ...this.enriquecerComManifesto(`race_${racaId}_${variacao}`, `races/${racaId}_${variacao}`),
              elementos: structuredClone(definicaoRacial.elementosRaciais),
              cor: definicaoRacial.elementosRaciais[0]?.corHex || corPele
            }
          : null,
      head: {
        ...this.enriquecerComManifesto(headId, `bodies/${headId}`),
        cor: corPele
      },
      eyes: cab.olhos?.tipo
        ? { ...this.enriquecerComManifesto(cab.olhos.tipo, `faces/${cab.olhos.tipo}`), cor: cab.olhos.cor || '#0f172a' }
        : null,
      expression: cab.expressao
        ? { ...this.enriquecerComManifesto(cab.expressao, `faces/${cab.expressao}`), cor: '#ffffff' }
        : null,
      facialHair: barbaAtiva
        ? { ...this.enriquecerComManifesto(barbaAtiva.id, `faces/${barbaAtiva.id}`), cor: barbaAtiva.cor || corCabelo }
        : null,
      faceMark:
        marcasAtivas.length > 0
          ? {
              ...this.enriquecerComManifesto(marcasAtivas[0], `faces/${marcasAtivas[0]}`),
              marcas: marcasAtivas,
              cor: '#ffffff'
            }
          : null,
      hair:
        cabeloId && cabeloId !== 'careca'
          ? {
              ...this.enriquecerComManifesto(cabeloId, `hair/${cabeloId}`),
              cor: corCabelo,
              modoSobChapeu: acess.headgear?.spriteKey ? 'achatado' : 'normal'
            }
          : null,
      headgear: acess.headgear?.spriteKey
        ? { ...this.enriquecerComManifesto(acess.headgear.id, acess.headgear.spriteKey), cor: acess.headgear.cor, id: acess.headgear.id }
        : null,
      accessories: accFrontal
        ? { ...this.enriquecerComManifesto(accFrontal.id, accFrontal.spriteKey), cor: accFrontal.cor, id: accFrontal.id }
        : null,
      weaponBack: acess.weapons?.maoSecundaria?.id
        ? { ...this.enriquecerComManifesto(acess.weapons.maoSecundaria.id, acess.weapons.maoSecundaria.spriteKey), cor: acess.weapons.maoSecundaria.cor || '#ffffff', id: acess.weapons.maoSecundaria.id }
        : null,
      weaponFront: acess.weapons?.maoPrincipal?.id
        ? { ...this.enriquecerComManifesto(acess.weapons.maoPrincipal.id, acess.weapons.maoPrincipal.spriteKey), cor: acess.weapons.maoPrincipal.cor || '#ffffff', id: acess.weapons.maoPrincipal.id }
        : null
    };
  }
}
