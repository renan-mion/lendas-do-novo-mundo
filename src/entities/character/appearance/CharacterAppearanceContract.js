import {
  ehRacaSuportadaBibliotecaRacial,
  normalizarCaracteristicasRaciais
} from './RacialLibraryCatalog.js';

export const VERSAO_CONTRATO_APARENCIA = 2;

export const FORMATOS_CORPO_PERMITIDOS = Object.freeze([
  'padrao',
  'robusto',
  'esguio',
  'agil',
  'alongado'
]);

export const GENEROS_PERSONAGEM = Object.freeze([
  'masculino',
  'feminino',
  'neutro'
]);

export const MAPA_GENERO_COMPATIBILIDADE = Object.freeze({
  male: 'masculino',
  masculino: 'masculino',
  female: 'feminino',
  feminino: 'feminino',
  neutral: 'neutro',
  neutro: 'neutro'
});

export const MAPA_FORMATO_CORPO_COMPATIBILIDADE = Object.freeze({
  slim: 'esguio',
  magro: 'esguio',
  magra: 'esguio',
  esguio: 'esguio',
  normal: 'padrao',
  padrao: 'padrao',
  athletic: 'agil',
  atletico: 'agil',
  atletica: 'agil',
  agil: 'agil',
  robust: 'robusto',
  robusto: 'robusto',
  robusta: 'robusto',
  giant: 'alongado',
  gigante: 'alongado',
  alongado: 'alongado'
});

export function normalizarGeneroPersonagem(generoEntrada, padrao = 'masculino') {
  if (typeof generoEntrada !== 'string') return padrao;
  const chave = generoEntrada.trim().toLowerCase();
  return MAPA_GENERO_COMPATIBILIDADE[chave] || padrao;
}

export function ehGeneroValido(generoEntrada) {
  if (typeof generoEntrada !== 'string') return false;
  const chave = generoEntrada.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(MAPA_GENERO_COMPATIBILIDADE, chave);
}

export function ehFormatoCorpoValidoOuAlias(formatoEntrada) {
  if (typeof formatoEntrada !== 'string') return false;
  const chave = formatoEntrada.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(MAPA_FORMATO_CORPO_COMPATIBILIDADE, chave);
}

export function normalizarFormatoCorpoCompativel(formatoEntrada, padrao = 'padrao') {
  if (typeof formatoEntrada !== 'string') return padrao;
  const chave = formatoEntrada.trim().toLowerCase();
  return MAPA_FORMATO_CORPO_COMPATIBILIDADE[chave] || padrao;
}

export const DIRECOES_PERSONAGEM = Object.freeze([
  'baixo',
  'cima',
  'esquerda',
  'direita'
]);

export const ESTADOS_ANIMACAO_PERSONAGEM = Object.freeze([
  'idle',
  'walk',
  'run',
  'attack',
  'hurt',
  'cast',
  'death'
]);

export const STATUS_DISPONIBILIDADE_ASSET = Object.freeze({
  PLANEJADO: 'planejado',
  DISPONIVEL: 'disponivel',
  AUSENTE: 'ausente'
});

export const CATEGORIAS_VESTIMENTA_MODULAR = Object.freeze([
  'footwear',
  'bottom',
  'top',
  'outerwear',
  'cape',
  'gloves',
  'belt',
  'specialOutfit'
]);

export const CATEGORIAS_ACESSORIO_MODULAR = Object.freeze([
  'headgear',
  'eyewear',
  'mask',
  'headAccessory',
  'backGear',
  'backpack'
]);

const CHAVES_CONHECIDAS_APARENCIA = new Set([
  'versaoContrato',
  'racaId',
  'genero',
  'formatoCorpo',
  'variacaoVisual',
  'corPeleId',
  'corPele',
  'cabeloId',
  'corCabelo',
  'rostoId',
  'elementosRaciais',
  'caracteristicasRaciaisAtivas',
  'vestuario',
  'corRoupa',
  'corCalca',
  'acessorio',
  'anatomia',
  'cabecaERosto',
  'vestimentas',
  'acessoriosEEquipamentos',
  'composicaoCamadas',
  'camposExtrasPreservados'
]);

function derivarRostoParaSubcampos(rostoId, defRacial) {
  const olhosPadrao = defRacial?.olhosPermitidos?.[0] || 'olhos_determinados';
  const exprPadrao = defRacial?.expressoesPermitidas?.[0] || 'expr_neutra';
  const marcas = [];
  let olhosTipo = olhosPadrao;
  let expressao = exprPadrao;
  let nariz = defRacial?.id === 'mink' ? 'focinho_mink' : 'nariz_padrao';
  let boca = 'boca_neutra';

  if (rostoId === 'rosto_sereno') {
    olhosTipo = 'olhos_serenos';
    expressao = 'expr_sorriso';
    boca = 'boca_sorriso';
  } else if (rostoId === 'rosto_cicatriz') {
    olhosTipo = 'olhos_determinados';
    expressao = 'expr_seria';
    marcas.push('marca_cicatriz_olho');
  } else if (rostoId === 'rosto_feroz') {
    olhosTipo = 'olhos_ferozes';
    expressao = 'expr_feroz';
    boca = 'boca_presas';
  } else if (rostoId === 'rosto_tatuagem_shandia') {
    olhosTipo = 'olhos_determinados';
    marcas.push('marca_tribal_shandia');
  } else if (rostoId === 'rosto_focinho_mink') {
    olhosTipo = 'olhos_determinados';
    nariz = 'focinho_mink';
  } else if (rostoId === 'rosto_visor_ciborgue') {
    olhosTipo = 'olhos_visor';
    marcas.push('marca_visor_ciborgue');
  }

  return { olhosTipo, expressao, nariz, boca, marcas };
}

function normalizarPecaOpcional(peca, fallback = null) {
  if (!peca && !fallback) return null;
  const fonte = peca || fallback;
  if (!fonte) return null;
  if (typeof fonte === 'string') {
    return { id: fonte, cor: '#ffffff', spriteKey: null };
  }
  if (!fonte.id) return null;
  return {
    id: fonte.id,
    nome: fonte.nome || null,
    categoria: fonte.categoria || null,
    subcategoria: fonte.subcategoria || null,
    spriteKey: fonte.spriteKey ?? null,
    cor: fonte.cor || '#ffffff'
  };
}

/**
 * Extrai campos desconhecidos de objetos de aparência antigos ou customizados
 * para preservá-los sem perdas em migrações e serializações.
 */
export function extrairCamposExtrasDesconhecidos(dadosEntrada = {}) {
  const extras =
    dadosEntrada?.camposExtrasPreservados && typeof dadosEntrada.camposExtrasPreservados === 'object'
      ? structuredClone(dadosEntrada.camposExtrasPreservados)
      : {};

  if (dadosEntrada && typeof dadosEntrada === 'object') {
    for (const [chave, valor] of Object.entries(dadosEntrada)) {
      if (!CHAVES_CONHECIDAS_APARENCIA.has(chave) && valor !== undefined) {
        extras[chave] = structuredClone(valor);
      }
    }
  }
  return extras;
}

/**
 * Adapta dados legados ou parciais para o contrato modular v2 de aparência,
 * preservando integralmente todos os campos legados derivados para retrocompatibilidade.
 */
export function adaptarParaContratoModular({
  racaId,
  defRacial,
  corResolvida,
  cabeloId,
  rostoId,
  variacaoVisual,
  dadosEntrada = {},
  camadasVestuario = {},
  camadasModularesExtras = {}
}) {
  const entradaAnat = dadosEntrada.anatomia || {};
  const entradaCabeca = dadosEntrada.cabecaERosto || {};
  const entradaVestMod = dadosEntrada.vestimentas || {};
  const entradaAcess = dadosEntrada.acessoriosEEquipamentos || {};

  const formatoBruto =
    entradaAnat.formatoCorpo ||
    dadosEntrada.formatoCorpo ||
    defRacial?.formatoCorpo ||
    'padrao';
  const formatoPadraoRacial = defRacial?.formatoCorpo || 'padrao';
  const formatoCorpo = normalizarFormatoCorpoCompativel(formatoBruto, formatoPadraoRacial);
  const genero = normalizarGeneroPersonagem(
    entradaAnat.genero || dadosEntrada.genero,
    'masculino'
  );

  const rigId = entradaAnat.rigId || defRacial?.rigId || 'humanoide_padrao';
  const anatDef = defRacial?.anatomia || {};
  const propDef = defRacial?.proporcoes || {
    larguraCorpo: 1,
    alturaCorpo: 1,
    escalaCabeca: 1,
    comprimentoMembros: 1
  };

  const caudaAtiva =
    entradaAnat.caudaAtiva !== undefined
      ? Boolean(entradaAnat.caudaAtiva)
      : Boolean(anatDef.caudaAtivaPorPadrao);

  const entradaCaracRaciais =
    entradaAnat.caracteristicasRaciaisAtivas !== undefined
      ? entradaAnat.caracteristicasRaciaisAtivas
      : dadosEntrada.caracteristicasRaciaisAtivas;
  const caracteristicasRaciaisAtivas = ehRacaSuportadaBibliotecaRacial(racaId)
    ? normalizarCaracteristicasRaciais(racaId, entradaCaracRaciais)
    : {};

  const anatomia = {
    racaId,
    rigId,
    genero,
    tipoAnatomia: entradaAnat.tipoAnatomia || anatDef.tipo || 'humanoide',
    formatoCorpo,
    variacaoVisual,
    proporcoes: {
      larguraCorpo: Number(entradaAnat.proporcoes?.larguraCorpo ?? propDef.larguraCorpo ?? 1),
      alturaCorpo: Number(entradaAnat.proporcoes?.alturaCorpo ?? propDef.alturaCorpo ?? 1),
      escalaCabeca: Number(entradaAnat.proporcoes?.escalaCabeca ?? propDef.escalaCabeca ?? 1),
      comprimentoMembros: Number(entradaAnat.proporcoes?.comprimentoMembros ?? propDef.comprimentoMembros ?? 1)
    },
    paletaPele: {
      id: corResolvida.id,
      hex: corResolvida.hex,
      grupo: corResolvida.grupo || 'humana'
    },
    caudaAtiva,
    possuiCauda: Boolean(anatDef.possuiCauda),
    possuiNadadeiras: Boolean(anatDef.possuiNadadeiras),
    possuiAsas: Boolean(anatDef.possuiAsas),
    possuiPelagem: Boolean(anatDef.possuiPelagem),
    possuiComponentesMecanicos: Boolean(anatDef.possuiComponentesMecanicos),
    maosLivresBase: anatDef.maosLivresBase ?? 2,
    caracteristicasRaciais: structuredClone(defRacial?.elementosRaciais || []),
    caracteristicasRaciaisAtivas,
    partesCorporaisAdicionais: structuredClone(defRacial?.partesCorporaisAdicionais || [])
  };

  const derivadosRosto = derivarRostoParaSubcampos(rostoId, defRacial);
  const corCabelo = entradaCabeca.cabelo?.cor || dadosEntrada.corCabelo || '#0f172a';

  const cabecaERosto = {
    formatoCabeca:
      entradaCabeca.formatoCabeca ||
      defRacial?.formatosCabecaPermitidos?.[0] ||
      'cabeca_padrao',
    rostoId,
    olhos: {
      tipo: entradaCabeca.olhos?.tipo || derivadosRosto.olhosTipo,
      cor: entradaCabeca.olhos?.cor || '#0f172a'
    },
    expressao: entradaCabeca.expressao || derivadosRosto.expressao,
    nariz: entradaCabeca.nariz !== undefined ? entradaCabeca.nariz : derivadosRosto.nariz,
    boca: entradaCabeca.boca || derivadosRosto.boca,
    barba: {
      id: entradaCabeca.barba?.id || 'barba_nenhuma',
      cor: entradaCabeca.barba?.cor || corCabelo
    },
    marcasFaciais: Array.isArray(entradaCabeca.marcasFaciais)
      ? [...new Set(entradaCabeca.marcasFaciais)]
      : derivadosRosto.marcas,
    cabelo: {
      id: cabeloId,
      cor: corCabelo
    },
    pelosFaciaisEspeciais: Array.isArray(entradaCabeca.pelosFaciaisEspeciais)
      ? [...new Set(entradaCabeca.pelosFaciaisEspeciais)]
      : racaId === 'mink'
      ? ['bigodes_sensitivos']
      : []
  };

  const vestimentas = {
    footwear: normalizarPecaOpcional(camadasVestuario.footwear, entradaVestMod.footwear),
    bottom: normalizarPecaOpcional(camadasVestuario.bottom, entradaVestMod.bottom),
    top: normalizarPecaOpcional(camadasVestuario.top, entradaVestMod.top),
    outerwear: normalizarPecaOpcional(camadasModularesExtras.outerwear, entradaVestMod.outerwear),
    cape: normalizarPecaOpcional(camadasModularesExtras.cape, entradaVestMod.cape),
    gloves: normalizarPecaOpcional(camadasModularesExtras.gloves, entradaVestMod.gloves),
    belt: normalizarPecaOpcional(camadasModularesExtras.belt, entradaVestMod.belt),
    specialOutfit: normalizarPecaOpcional(camadasModularesExtras.specialOutfit, entradaVestMod.specialOutfit)
  };

  // Mapeia acessório legado (chapéu/bandana -> headgear; cinto -> belt) sem duplicar itens
  const accLegado = camadasVestuario.accessory || null;
  const ehHeadgearLegado =
    accLegado && ['chapeu', 'bandana'].includes(accLegado.subcategoria);
  const ehCintoLegado = accLegado && accLegado.subcategoria === 'cinto';

  if (ehCintoLegado && !vestimentas.belt) {
    vestimentas.belt = normalizarPecaOpcional(accLegado);
  }

  const acessoriosEEquipamentos = {
    headgear: normalizarPecaOpcional(
      camadasModularesExtras.headgear || entradaAcess.headgear,
      ehHeadgearLegado ? accLegado : null
    ),
    eyewear: normalizarPecaOpcional(camadasModularesExtras.eyewear, entradaAcess.eyewear),
    mask: normalizarPecaOpcional(camadasModularesExtras.mask, entradaAcess.mask),
    headAccessory: normalizarPecaOpcional(camadasModularesExtras.headAccessory, entradaAcess.headAccessory),
    backGear: normalizarPecaOpcional(
      camadasModularesExtras.backGear || entradaAcess.backGear,
      vestimentas.cape?.spriteKey ? vestimentas.cape : null
    ),
    backpack: normalizarPecaOpcional(camadasModularesExtras.backpack, entradaAcess.backpack),
    weapons: {
      maoPrincipal: normalizarPecaOpcional(entradaAcess.weapons?.maoPrincipal),
      maoSecundaria: normalizarPecaOpcional(entradaAcess.weapons?.maoSecundaria)
    },
    equipamentosVisuais: {
      arma: entradaAcess.equipamentosVisuais?.arma ? structuredClone(entradaAcess.equipamentosVisuais.arma) : null,
      armadura: entradaAcess.equipamentosVisuais?.armadura ? structuredClone(entradaAcess.equipamentosVisuais.armadura) : null,
      acessorio: entradaAcess.equipamentosVisuais?.acessorio ? structuredClone(entradaAcess.equipamentosVisuais.acessorio) : null
    },
    cosmeticos: Array.isArray(entradaAcess.cosmeticos)
      ? structuredClone(entradaAcess.cosmeticos)
      : []
  };

  const acessorioDerivadoLegado =
    accLegado?.id === 'acc_nenhum'
      ? ''
      : accLegado?.id === 'acc_bandana_pirata'
      ? 'bandana'
      : accLegado?.id === 'acc_chapeu_palha'
      ? 'chapeu_pirata'
      : accLegado?.id
      ? 'chapeu_pirata'
      : '';

  const extrasPreservados = extrairCamposExtrasDesconhecidos(dadosEntrada);

  return {
    versaoContrato: VERSAO_CONTRATO_APARENCIA,
    // Blocos estruturados do novo contrato modular (Etapa 24.1)
    anatomia,
    cabecaERosto,
    vestimentas,
    acessoriosEEquipamentos,
    // Campos legados preservados e sincronizados para 100% retrocompatibilidade
    racaId,
    genero,
    formatoCorpo,
    variacaoVisual,
    corPeleId: corResolvida.id,
    corPele: corResolvida.hex,
    cabeloId,
    corCabelo,
    rostoId,
    elementosRaciais: structuredClone(defRacial?.elementosRaciais || []),
    caracteristicasRaciaisAtivas: structuredClone(caracteristicasRaciaisAtivas),
    vestuario: camadasVestuario,
    corRoupa: camadasVestuario.top?.cor || '#dc2626',
    corCalca: camadasVestuario.bottom?.cor || '#1d4ed8',
    acessorio: acessorioDerivadoLegado,
    ...(Object.keys(extrasPreservados).length > 0 ? { camposExtrasPreservados: extrasPreservados } : {})
  };
}

/**
 * Adaptador de leitura que projeta uma aparência modular v2 para o formato legado compacto
 * esperado por renderizadores antigos que consomem apenas cores/acessório simples.
 */
export function extrairCamposLegados(aparencia = {}) {
  return {
    racaId: aparencia.anatomia?.racaId || aparencia.racaId || 'humano',
    genero: normalizarGeneroPersonagem(aparencia.anatomia?.genero || aparencia.genero, 'masculino'),
    formatoCorpo: normalizarFormatoCorpoCompativel(
      aparencia.anatomia?.formatoCorpo || aparencia.formatoCorpo,
      'padrao'
    ),
    corPeleId: aparencia.anatomia?.paletaPele?.id || aparencia.corPeleId || 'pele_clara_pessego',
    corPele: aparencia.anatomia?.paletaPele?.hex || aparencia.corPele || '#f1c27d',
    cabeloId: aparencia.cabecaERosto?.cabelo?.id || aparencia.cabeloId || 'cabelo_curto',
    corCabelo: aparencia.cabecaERosto?.cabelo?.cor || aparencia.corCabelo || '#0f172a',
    rostoId: aparencia.cabecaERosto?.rostoId || aparencia.rostoId || 'rosto_determinado',
    corRoupa: aparencia.vestimentas?.top?.cor || aparencia.vestuario?.top?.cor || aparencia.corRoupa || '#dc2626',
    corCalca: aparencia.vestimentas?.bottom?.cor || aparencia.vestuario?.bottom?.cor || aparencia.corCalca || '#1d4ed8',
    acessorio: aparencia.acessorio ?? ''
  };
}

/**
 * Valida a integridade estrutural do contrato modular de aparência.
 */
export function validarEstruturaContrato(aparencia) {
  const erros = [];
  if (!aparencia || typeof aparencia !== 'object') {
    return { valido: false, erros: ['Objeto de aparência ausente ou inválido.'] };
  }
  if (aparencia.versaoContrato !== VERSAO_CONTRATO_APARENCIA) {
    erros.push(`versaoContrato esperada ${VERSAO_CONTRATO_APARENCIA}, recebida ${aparencia.versaoContrato}.`);
  }
  if (!aparencia.anatomia?.racaId || !aparencia.anatomia?.rigId) {
    erros.push('Bloco anatomia deve informar racaId e rigId.');
  }
  if (!FORMATOS_CORPO_PERMITIDOS.includes(aparencia.anatomia?.formatoCorpo)) {
    erros.push(`formatoCorpo inválido: ${aparencia.anatomia?.formatoCorpo}.`);
  }
  if (
    aparencia.anatomia?.genero !== undefined &&
    !GENEROS_PERSONAGEM.includes(aparencia.anatomia.genero)
  ) {
    erros.push(`genero inválido: ${aparencia.anatomia.genero}.`);
  }
  if (!aparencia.anatomia?.paletaPele?.id || !aparencia.anatomia?.paletaPele?.hex) {
    erros.push('anatomia.paletaPele deve conter id e hex.');
  }
  if (!aparencia.cabecaERosto?.olhos?.tipo || !aparencia.cabecaERosto?.cabelo?.id) {
    erros.push('Bloco cabecaERosto deve conter olhos.tipo e cabelo.id.');
  }
  if (!aparencia.vestimentas || typeof aparencia.vestimentas !== 'object') {
    erros.push('Bloco vestimentas ausente.');
  }
  if (!aparencia.acessoriosEEquipamentos || typeof aparencia.acessoriosEEquipamentos !== 'object') {
    erros.push('Bloco acessoriosEEquipamentos ausente.');
  }
  if (aparencia.corRoupa === undefined || aparencia.corCalca === undefined || aparencia.acessorio === undefined) {
    erros.push('Campos legados obrigatórios (corRoupa, corCalca, acessorio) devem estar presentes.');
  }
  return { valido: erros.length === 0, erros };
}
