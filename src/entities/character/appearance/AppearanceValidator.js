import {
  FORMATOS_CORPO_PERMITIDOS,
  ehGeneroValido,
  ehFormatoCorpoValidoOuAlias,
  normalizarFormatoCorpoCompativel
} from './CharacterAppearanceContract.js';
import { validarCaracteristicasRaciais } from './RacialLibraryCatalog.js';

/**
 * Valida toda a combinação visual do personagem (contrato legado e modular v2)
 * contra regras raciais, anatômicas, de rig, vestuário, acessórios e equipamentos.
 */
export class AppearanceValidator {
  constructor(raceResolver, clothingManager, rigResolver = null) {
    this.raceResolver = raceResolver;
    this.clothingManager = clothingManager;
    this.rigResolver = rigResolver;
  }

  validar(racaId, aparencia = {}, contexto = {}) {
    if (typeof this.raceResolver.possuiRaca === 'function' && !this.raceResolver.possuiRaca(racaId)) {
      return {
        valido: false,
        codigo: 'RACA_DESCONHECIDA',
        erro: `Raça desconhecida: "${racaId}".`
      };
    }

    const defRacial = this.raceResolver.obterDefinicaoRacial(racaId);
    if (!defRacial) {
      return {
        valido: false,
        codigo: 'RACA_DESCONHECIDA',
        erro: `Raça desconhecida: "${racaId}".`
      };
    }

    // 1. Valida gênero, formato corporal (com normalização oficial de aliases) e rig
    const temGenAnat =
      aparencia.anatomia?.genero !== undefined &&
      aparencia.anatomia?.genero !== null &&
      aparencia.anatomia?.genero !== '';
    const generoEntrada = temGenAnat ? aparencia.anatomia.genero : aparencia.genero;
    if (generoEntrada !== undefined && generoEntrada !== null && generoEntrada !== '') {
      if (!ehGeneroValido(generoEntrada)) {
        return {
          valido: false,
          codigo: 'GENERO_INVALIDO',
          erro: `Gênero inválido: "${generoEntrada}".`
        };
      }
    }

    const temFmtAnat =
      aparencia.anatomia?.formatoCorpo !== undefined &&
      aparencia.anatomia?.formatoCorpo !== null &&
      aparencia.anatomia?.formatoCorpo !== '';
    const formatoEntrada = temFmtAnat ? aparencia.anatomia.formatoCorpo : aparencia.formatoCorpo;
    let formatoCorpo = null;
    if (formatoEntrada !== undefined && formatoEntrada !== null && formatoEntrada !== '') {
      if (!ehFormatoCorpoValidoOuAlias(formatoEntrada)) {
        return {
          valido: false,
          codigo: 'FORMATO_CORPO_INVALIDO',
          erro: `Formato corporal inválido: "${formatoEntrada}".`
        };
      }
      const formatoNormalizado = normalizarFormatoCorpoCompativel(formatoEntrada);
      if (!FORMATOS_CORPO_PERMITIDOS.includes(formatoNormalizado)) {
        return {
          valido: false,
          codigo: 'FORMATO_CORPO_INVALIDO',
          erro: `Formato corporal inválido: "${formatoEntrada}".`
        };
      }
      const permitidosFmt = this.raceResolver.listarFormatosCorpoPermitidos(racaId);
      if (!permitidosFmt.includes(formatoNormalizado)) {
        return {
          valido: false,
          codigo: 'FORMATO_CORPO_INCOMPATIVEL_RACA',
          erro: `Formato corporal "${formatoNormalizado}" não é compatível com a raça ${defRacial.nome}.`
        };
      }
      formatoCorpo = formatoNormalizado;
    }

    const rigId = aparencia.anatomia?.rigId;
    if (rigId && this.rigResolver && !this.rigResolver.possuiRig(rigId)) {
      return {
        valido: false,
        codigo: 'RIG_DESCONHECIDO',
        erro: `Rig desconhecido: "${rigId}".`
      };
    }

    // 1b. Valida características raciais modulares (bloqueia características incompatíveis com a raça)
    const caracEntrada =
      aparencia.anatomia?.caracteristicasRaciaisAtivas !== undefined
        ? aparencia.anatomia.caracteristicasRaciaisAtivas
        : aparencia.caracteristicasRaciaisAtivas;
    if (caracEntrada !== undefined && caracEntrada !== null) {
      const resCarac = validarCaracteristicasRaciais(racaId, caracEntrada);
      if (!resCarac.valido) {
        return {
          valido: false,
          codigo: resCarac.codigo,
          erro: resCarac.erro
        };
      }
    }

    // 2. Valida cor de pele permitida pela raça
    const corEntrada =
      aparencia.anatomia?.paletaPele?.id ||
      aparencia.anatomia?.paletaPele?.hex ||
      aparencia.corPeleId ||
      aparencia.corPele;
    if (corEntrada) {
      const corValida = this.raceResolver.resolverCorPelePorHexOuId(racaId, corEntrada);
      if (!corValida) {
        return {
          valido: false,
          codigo: 'COR_PELE_INCOMPATIVEL',
          erro: `Cor de pele "${corEntrada}" não é permitida para a raça ${defRacial.nome}.`
        };
      }
    }

    // 3. Valida estilo de cabelo
    const cabeloId = aparencia.cabecaERosto?.cabelo?.id || aparencia.cabeloId;
    if (cabeloId) {
      const cabelosPermitidos = this.raceResolver.listarCabelosPermitidos(racaId);
      if (!cabelosPermitidos.includes(cabeloId)) {
        return {
          valido: false,
          codigo: 'CABELO_INCOMPATIVEL',
          erro: `Cabelo "${cabeloId}" não é compatível com a raça ${defRacial.nome}.`
        };
      }
    }

    // 4. Valida rosto e subcampos faciais
    const rostoId = aparencia.cabecaERosto?.rostoId || aparencia.rostoId;
    if (rostoId) {
      const rostosPermitidos = this.raceResolver.listarRostosPermitidos(racaId);
      if (!rostosPermitidos.includes(rostoId)) {
        return {
          valido: false,
          codigo: 'ROSTO_INCOMPATIVEL',
          erro: `Rosto "${rostoId}" não é compatível com a raça ${defRacial.nome}.`
        };
      }
    }

    const olhosTipo = aparencia.cabecaERosto?.olhos?.tipo;
    if (olhosTipo) {
      const olhosPermitidos = this.raceResolver.listarOlhosPermitidos(racaId);
      if (!olhosPermitidos.includes(olhosTipo)) {
        return {
          valido: false,
          codigo: 'OLHOS_INCOMPATIVEIS',
          erro: `Tipo de olhos "${olhosTipo}" não é compatível com a raça ${defRacial.nome}.`
        };
      }
    }

    const barbaId = aparencia.cabecaERosto?.barba?.id;
    if (barbaId && barbaId !== 'barba_nenhuma') {
      const barbasPermitidas = this.raceResolver.listarBarbasPermitidas(racaId);
      if (!barbasPermitidas.includes(barbaId)) {
        return {
          valido: false,
          codigo: 'BARBA_INCOMPATIVEL',
          erro: `Barba "${barbaId}" não é compatível com a raça ${defRacial.nome}.`
        };
      }
    }

    // 5. Valida variação visual
    const variacaoVisual = aparencia.anatomia?.variacaoVisual || aparencia.variacaoVisual;
    if (variacaoVisual) {
      const variacoes = this.raceResolver.listarVariacoesVisuais(racaId);
      if (!variacoes.includes(variacaoVisual)) {
        return {
          valido: false,
          codigo: 'VARIACAO_INVALIDA',
          erro: `Variação visual "${variacaoVisual}" inválida para ${defRacial.nome}.`
        };
      }
    }

    // 6. Valida armas (mãos livres / duas mãos)
    const weapons = aparencia.acessoriosEEquipamentos?.weapons;
    const socketsPreOcupados = new Map();
    let maosLivres = contexto.maosLivres ?? defRacial.anatomia?.maosLivresBase ?? 2;

    if (weapons?.maoPrincipal?.id) {
      const duasMaos = Boolean(weapons.maoPrincipal.duasMaos);
      if (duasMaos && weapons?.maoSecundaria?.id) {
        return {
          valido: false,
          codigo: 'CONFLITO_MAOS_ARMA',
          erro: `A arma de duas mãos "${weapons.maoPrincipal.id}" exige ambas as mãos livres (conflita com "${weapons.maoSecundaria.id}").`
        };
      }
      socketsPreOcupados.set('mao_principal', weapons.maoPrincipal.id);
      maosLivres -= duasMaos ? 2 : 1;
      if (duasMaos) socketsPreOcupados.set('mao_secundaria', weapons.maoPrincipal.id);
    }
    if (weapons?.maoSecundaria?.id) {
      if (maosLivres < 1) {
        return {
          valido: false,
          codigo: 'CONFLITO_MAOS_ARMA',
          erro: `Sem mão secundária livre para "${weapons.maoSecundaria.id}".`
        };
      }
      socketsPreOcupados.set('mao_secundaria', weapons.maoSecundaria.id);
      maosLivres -= 1;
    }

    // 7. Valida conjunto unificado de vestuário legado + vestimentas/acessórios modulares
    const combinadoVestuario = {
      ...(aparencia.vestuario || {}),
      ...(aparencia.vestimentas || {}),
      ...(aparencia.acessoriosEEquipamentos
        ? {
            headgear: aparencia.acessoriosEEquipamentos.headgear,
            eyewear: aparencia.acessoriosEEquipamentos.eyewear,
            mask: aparencia.acessoriosEEquipamentos.mask,
            headAccessory: aparencia.acessoriosEEquipamentos.headAccessory,
            backGear: aparencia.acessoriosEEquipamentos.backGear,
            backpack: aparencia.acessoriosEEquipamentos.backpack
          }
        : {})
    };

    const temAlgumaPeca = Object.values(combinadoVestuario).some((v) => Boolean(v?.id));
    if (temAlgumaPeca) {
      const resRoupa = this.clothingManager.validarConjunto(
        combinadoVestuario,
        racaId,
        defRacial,
        cabeloId,
        {
          rostoId,
          rigId: rigId || defRacial.rigId,
          formatoCorpo: formatoCorpo || defRacial.formatoCorpo,
          caudaAtiva: aparencia.anatomia?.caudaAtiva,
          maosLivres: defRacial.anatomia?.maosLivresBase ?? 2,
          socketsPreOcupados
        }
      );
      if (!resRoupa.valido) {
        return {
          valido: false,
          codigo: resRoupa.codigoIncompatibilidade || 'VESTUARIO_INCOMPATIVEL',
          erro: resRoupa.motivo
        };
      }
    }

    return { valido: true, codigo: null, erro: null };
  }
}
