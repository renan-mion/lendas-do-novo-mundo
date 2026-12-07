import rigAnchorsDados from '../../../data/character/character_rig_anchors.json';

const DIRECOES_NATIVAS_SD = Object.freeze(['baixo', 'cima', 'esquerda']);

function normalizarGeneroLocal(generoEntrada, padrao = 'masculino') {
  if (typeof generoEntrada !== 'string') return padrao;
  const k = generoEntrada.trim().toLowerCase();
  if (k === 'feminino' || k === 'female' || k === 'mulher' || k === 'f') return 'feminino';
  if (k === 'neutro' || k === 'neutral' || k === 'n') return 'neutro';
  if (k === 'masculino' || k === 'male' || k === 'homem' || k === 'm') return 'masculino';
  return padrao;
}

function rigPossuiAncoraPadrao(rigId, pontoAncora) {
  const rig = rigAnchorsDados?.rigs?.[rigId];
  if (!rig || !pontoAncora) return false;
  return Boolean(rig.ancoras?.[pontoAncora] || rig.ancorasVestuario?.[pontoAncora]);
}

export const RACAS_BIBLIOTECA_RACIAL = Object.freeze([
  'humano',
  'homem_peixe',
  'habitante_do_ceu',
  'mink',
  'ciborgue'
]);

export const RACAS_EXCLUIDAS_BIBLIOTECA_RACIAL = Object.freeze([
  'sereiano',
  'tribo_yokai'
]);

export const RIG_BIBLIOTECA_RACIAL = 'humanoide_sd_hd_128';
export const DIMENSAO_QUADRO_RACIAL = 256;
export const LINHA_PES_RACIAL = 232;
export const ESCALA_RENDER_RACIAL = 0.168;

export const MAPA_DIRECAO_PT_PARA_EN = Object.freeze({
  baixo: 'down',
  cima: 'up',
  esquerda: 'left',
  direita: 'left'
});

export const MAPA_DIRECAO_EN_PARA_PT = Object.freeze({
  down: 'baixo',
  up: 'cima',
  left: 'esquerda',
  right: 'direita'
});

export const CICLOS_ANIMACAO_BIBLIOTECA_RACIAL = Object.freeze([
  Object.freeze({ id: 'idle', estadoControle: 'parado', frames: 1, inicioColuna: 0, frameRate: 1, repeat: 0 }),
  Object.freeze({ id: 'walk', estadoControle: 'caminhada', frames: 2, inicioColuna: 1, frameRate: 7, repeat: -1 }),
  Object.freeze({ id: 'fallen', estadoControle: 'morte', frames: 1, inicioColuna: 3, frameRate: 1, repeat: 0 })
]);

export const FRAMES_POR_DIRECAO_RACIAL = 4;
export const TOTAL_FRAMES_SHEET_RACIAL = 12;

export const CATALOGO_CARACTERISTICAS_RACIAIS = Object.freeze({
  humano: Object.freeze([]),
  homem_peixe: Object.freeze([
    Object.freeze({ id: 'dorsal_fin', nome: 'Barbatana Dorsal', raca: 'homem_peixe', camada: 'backGear', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'forearm_fins', nome: 'Barbatanas de Antebraço', raca: 'homem_peixe', camada: 'racialFeatures', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'gills', nome: 'Guelras', raca: 'homem_peixe', camada: 'racialFeatures', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'scales', nome: 'Escamas', raca: 'homem_peixe', camada: 'racialFeatures', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' })
  ]),
  habitante_do_ceu: Object.freeze([
    Object.freeze({ id: 'wings', nome: 'Asas Celestiais', raca: 'habitante_do_ceu', camada: 'backGear', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'antennae', nome: 'Antenas', raca: 'habitante_do_ceu', camada: 'racialFeatures', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' })
  ]),
  mink: Object.freeze([
    Object.freeze({ id: 'ears', nome: 'Orelhas Felinas', raca: 'mink', subtipoMink: 'felino', camada: 'racialFeatures', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'tail', nome: 'Cauda Felina', raca: 'mink', subtipoMink: 'felino', camada: 'backGear', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'fur_regions', nome: 'Regiões de Pelagem', raca: 'mink', subtipoMink: 'felino', camada: 'racialFeatures', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'claws', nome: 'Garras', raca: 'mink', subtipoMink: 'felino', camada: 'racialFeatures', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'feline_face_traits', nome: 'Traços Faciais Felinos', raca: 'mink', subtipoMink: 'felino', camada: 'faceMark', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' })
  ]),
  ciborgue: Object.freeze([
    Object.freeze({ id: 'arms', nome: 'Braços Tecnológicos', raca: 'ciborgue', camada: 'racialFeatures', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'hands', nome: 'Mãos Mecânicas', raca: 'ciborgue', camada: 'gloves', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'legs', nome: 'Pernas e Pés Mecânicos', raca: 'ciborgue', camada: 'bottom', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'joints', nome: 'Articulações e Conectores', raca: 'ciborgue', camada: 'racialFeatures', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'torso_mods', nome: 'Modificações de Tronco', raca: 'ciborgue', camada: 'outerwear', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' }),
    Object.freeze({ id: 'tech_components', nome: 'Módulos Tecnológicos e Visores', raca: 'ciborgue', camada: 'headgear', componentesManifesto: [], ativoPorPadrao: false, descricao: 'Aguardando versão SD.' })
  ])
});

const INDICE_GLOBAL_CARACTERISTICAS = new Map();
for (const [racaId, lista] of Object.entries(CATALOGO_CARACTERISTICAS_RACIAIS)) {
  for (const item of lista) {
    INDICE_GLOBAL_CARACTERISTICAS.set(item.id, { ...item, raca: racaId });
  }
}

export function ehRacaSuportadaBibliotecaRacial(racaId) {
  return RACAS_BIBLIOTECA_RACIAL.includes(racaId);
}

export function resolverCorpoBaseCompartilhado(racaId, genero = 'masculino') {
  if (!ehRacaSuportadaBibliotecaRacial(racaId)) {
    return null;
  }
  const generoNormalizado = normalizarGeneroLocal(genero, 'masculino');
  const generoPasta = generoNormalizado === 'feminino' ? 'female' : 'male';
  const modeloBase = generoPasta === 'female' ? 'humanoid_female' : 'humanoid_male';

  return {
    racaSolicitada: racaId,
    racaOrigemCorpo: 'humano',
    compartilhado: true,
    genero: generoNormalizado,
    generoPasta,
    modeloBase,
    caminhoBase: `sprites/characters/bodies/${generoPasta}`,
    estilo: 'zoro_sd_2_5_cabecas',
    direcoesNativas: [...DIRECOES_NATIVAS_SD],
    espelhamentoDireita: 'flipX',
    rigId: RIG_BIBLIOTECA_RACIAL,
    quadro: { largura: DIMENSAO_QUADRO_RACIAL, altura: DIMENSAO_QUADRO_RACIAL },
    linhaPesPx: LINHA_PES_RACIAL,
    ancoraFisica: { x: 0.5, y: Number((LINHA_PES_RACIAL / DIMENSAO_QUADRO_RACIAL).toFixed(4)) },
    escalaRender: ESCALA_RENDER_RACIAL
  };
}

export function listarCaracteristicasPorRaca(racaId) {
  const lista = CATALOGO_CARACTERISTICAS_RACIAIS[racaId];
  return Array.isArray(lista) ? lista.map((item) => ({ ...item, componentesManifesto: [...item.componentesManifesto] })) : [];
}

export function obterCaracteristicasPadraoPorRaca(racaId) {
  const mapa = {};
  for (const item of listarCaracteristicasPorRaca(racaId)) {
    mapa[item.id] = Boolean(item.ativoPorPadrao);
  }
  return mapa;
}

export function validarCaracteristicasRaciais(racaId, selecao) {
  if (selecao === undefined || selecao === null) {
    return { valido: true, codigo: null, erro: null, incompativeis: [] };
  }
  const permitidas = new Set(listarCaracteristicasPorRaca(racaId).map((c) => c.id));
  const idsInformados = Array.isArray(selecao)
    ? selecao
    : typeof selecao === 'object'
    ? Object.entries(selecao).filter(([, ativo]) => Boolean(ativo)).map(([id]) => id)
    : null;
  if (!idsInformados) {
    return { valido: false, codigo: 'CARACTERISTICAS_RACIAIS_INVALIDAS', erro: 'Formato inválido.', incompativeis: [] };
  }
  const incompativeis = idsInformados.filter((featId) => !permitidas.has(featId));
  if (incompativeis.length > 0) {
    const primeiro = incompativeis[0];
    const dono = INDICE_GLOBAL_CARACTERISTICAS.get(primeiro)?.raca;
    const detalhe = dono ? `pertence à raça "${dono}"` : 'não faz parte da biblioteca racial permitida';
    return {
      valido: false,
      codigo: 'CARACTERISTICA_RACIAL_INCOMPATIVEL',
      erro: `Característica racial "${primeiro}" não é compatível com a raça "${racaId}" (${detalhe}).`,
      incompativeis
    };
  }
  return { valido: true, codigo: null, erro: null, incompativeis: [] };
}

export function normalizarCaracteristicasRaciais(racaId, selecaoEntrada = null) {
  const padrao = obterCaracteristicasPadraoPorRaca(racaId);
  if (!selecaoEntrada) return padrao;
  const permitidas = new Set(Object.keys(padrao));
  if (Array.isArray(selecaoEntrada)) {
    const resultado = {};
    for (const id of permitidas) resultado[id] = selecaoEntrada.includes(id);
    return resultado;
  }
  if (typeof selecaoEntrada === 'object') {
    const resultado = { ...padrao };
    for (const [id, valor] of Object.entries(selecaoEntrada)) {
      if (permitidas.has(id) && typeof valor === 'boolean') resultado[id] = valor;
    }
    return resultado;
  }
  return padrao;
}

const ANIMACOES_VALIDAS = new Set(['idle', 'walk', 'fallen']);
const DIRECOES_VALIDAS_EN = new Set(['down', 'up', 'left']);
const SHA256_REGEX = /^[a-f0-9]{64}$/i;

export function avaliarElegibilidadeAsset(asset, opcoes = {}) {
  const erros = [];
  const rigResolver = opcoes.rigResolver || null;
  const verificarExistenciaFn =
    typeof opcoes.verificarExistenciaFn === 'function' ? opcoes.verificarExistenciaFn : null;

  if (!asset || typeof asset !== 'object') {
    return { elegivel: false, id: null, erros: ['Entrada de asset nula ou inválida.'] };
  }
  if (!asset.id) erros.push('ID ausente.');
  if (!['masculino', 'feminino'].includes(asset.genero)) erros.push(`Gênero inválido: "${asset.genero}".`);
  if (!asset.caminho || !asset.caminho.includes('sprites/characters/bodies/')) {
    erros.push(`Asset fora da biblioteca de corpos ("sprites/characters/bodies/"): "${asset.caminho}".`);
  }
  if (asset.dimensoes?.largura !== DIMENSAO_QUADRO_RACIAL || asset.dimensoes?.altura !== DIMENSAO_QUADRO_RACIAL) {
    erros.push('Dimensões devem ser 128x128.');
  }
  if (!DIRECOES_VALIDAS_EN.has(asset.direcao)) erros.push(`Direção inválida: "${asset.direcao}".`);
  if (!ANIMACOES_VALIDAS.has(asset.animacao)) erros.push(`Animação inválida: "${asset.animacao}".`);
  const pontoAncora = asset.ancoras?.pontoAncoraFisica || 'pes';
  const ancoraValida = rigResolver
    ? Boolean(rigResolver.resolverAncora({ rigId: RIG_BIBLIOTECA_RACIAL, ponto: pontoAncora }))
    : rigPossuiAncoraPadrao(RIG_BIBLIOTECA_RACIAL, pontoAncora);
  if (!ancoraValida) erros.push(`Âncora "${pontoAncora}" inexistente no rig "${RIG_BIBLIOTECA_RACIAL}".`);
  if (asset.auditoria?.modo !== 'RGBA' || asset.auditoria?.transparenciaValida !== true || Number(asset.auditoria?.pixelsSemiTransparentesHaze || 0) > 0) {
    erros.push('Falha na transparência RGBA binária.');
  }
  if (!SHA256_REGEX.test(String(asset.sha256 || ''))) erros.push('Hash SHA-256 inválido.');
  if (verificarExistenciaFn && asset.caminhoFisico && !verificarExistenciaFn(asset.caminhoFisico, asset)) {
    erros.push(`Arquivo físico ausente: "${asset.caminhoFisico}".`);
  }

  return {
    elegivel: erros.length === 0,
    id: asset.id || null,
    estadoOrigem: asset.estadoValidacao || null,
    disponivelOriginalManifesto: Boolean(asset.disponivelParaJogo),
    disponivelRuntimeControlado: erros.length === 0,
    erros
  };
}

export function validarManifestoRacialControlado(manifesto, opcoes = {}) {
  const rigResolver = opcoes.rigResolver || null;
  const ativos = Array.isArray(manifesto?.assets) ? manifesto.assets : [];
  const aprovados = [];
  const rejeitados = [];
  const idsVistos = new Set();

  for (const asset of ativos) {
    const aval = avaliarElegibilidadeAsset(asset, { ...opcoes, rigResolver });
    if (aval.elegivel && !idsVistos.has(asset.id)) {
      idsVistos.add(asset.id);
      aprovados.push({ ...asset, disponivelRuntimeControlado: true, transicaoValidadaEtapa: '24.10.5.3' });
    } else {
      rejeitados.push({ id: asset?.id || null, caminho: asset?.caminho || null, erros: aval.erros });
    }
  }

  return {
    valido: aprovados.length === 20 && rejeitados.length === 0,
    totalInspecionados: ativos.length,
    totalAprovados: aprovados.length,
    totalRejeitados: rejeitados.length,
    aprovados,
    rejeitados
  };
}

/**
 * Gera `animacoesCustom` para o spritesheet 3x4 (12 frames):
 * - Linha 0 (`baixo`):    frames 0 (idle), 1..2 (walk), 3 (fallen)
 * - Linha 1 (`cima`):     frames 4 (idle), 5..6 (walk), 7 (fallen)
 * - Linha 2 (`esquerda`): frames 8 (idle), 9..10 (walk), 11 (fallen)
 * - `direita`:            reutiliza Linha 2 (`esquerda`, frames 8..11) com `espelharX: true` (`flipX`).
 */
export function gerarDefinicaoAnimacoesRaciaisCustom() {
  const animacoesCustom = {};
  const mapaLinhas = [
    ['baixo', 0, false],
    ['cima', 4, false],
    ['esquerda', 8, false],
    ['direita', 8, true]
  ];
  for (const [dirPt, base, espelharX] of mapaLinhas) {
    animacoesCustom[`parado_${dirPt}`] = { frames: [base + 0], frameRate: 1, repeat: 0, espelharX };
    animacoesCustom[`caminhada_${dirPt}`] = { frames: [base + 1, base + 2], frameRate: 7, repeat: -1, espelharX };
    animacoesCustom[`corrida_${dirPt}`] = { frames: [base + 1, base + 2], frameRate: 11, repeat: -1, espelharX };
    animacoesCustom[`ataque_${dirPt}`] = { frames: [base + 0], frameRate: 1, repeat: 0, espelharX };
    animacoesCustom[`dano_${dirPt}`] = { frames: [base + 0], frameRate: 1, repeat: 0, espelharX };
    animacoesCustom[`morte_${dirPt}`] = { frames: [3], frameRate: 1, repeat: 0, espelharX: false };
  }
  return animacoesCustom;
}

export const CATALOGO_ROUPAS_LATERAIS_ATIVAS = Object.freeze({
  top: Object.freeze([
    Object.freeze({ id: 'sd_top_adventurer', nome: 'Camisa de Aventureiro', estilo: 'aventureiro', corPadrao: '#d6c5a3', vazio: false }),
    Object.freeze({ id: 'sd_top_pirate', nome: 'Camisa Aberta Pirata', estilo: 'pirata', corPadrao: '#b91c1c', vazio: false }),
    Object.freeze({ id: 'sd_top_sailor', nome: 'Túnica Naval', estilo: 'marinheiro', corPadrao: '#f8fafc', vazio: false }),
    Object.freeze({ id: 'sd_top_none', nome: 'Sem Camisa', estilo: 'nenhum', corPadrao: '#ffffff', vazio: true })
  ]),
  bottom: Object.freeze([
    Object.freeze({ id: 'sd_bottom_adventurer', nome: 'Calça de Aventureiro', estilo: 'aventureiro', corPadrao: '#78350f', vazio: false }),
    Object.freeze({ id: 'sd_bottom_pirate', nome: 'Calça Larga Pirata', estilo: 'pirata', corPadrao: '#1e293b', vazio: false }),
    Object.freeze({ id: 'sd_bottom_sailor', nome: 'Calça Naval', estilo: 'marinheiro', corPadrao: '#1e3a8a', vazio: false }),
    Object.freeze({ id: 'sd_bottom_none', nome: 'Sem Calça', estilo: 'nenhum', corPadrao: '#ffffff', vazio: true })
  ]),
  footwear: Object.freeze([
    Object.freeze({ id: 'sd_boots_adventurer', nome: 'Botas de Couro Dobradas', estilo: 'aventureiro', corPadrao: '#78350f', vazio: false }),
    Object.freeze({ id: 'sd_boots_sailor', nome: 'Botas Navais Pretas', estilo: 'marinheiro', corPadrao: '#1e293b', vazio: false }),
    Object.freeze({ id: 'sd_footwear_none', nome: 'Descalço', estilo: 'nenhum', corPadrao: '#ffffff', vazio: true })
  ])
});

export const ORDEM_CAMADAS_ROUPA_LATERAL = Object.freeze(['bottom', 'footwear', 'top']);

const INDICE_ROUPAS_LATERAIS = new Map();
for (const [cat, lista] of Object.entries(CATALOGO_ROUPAS_LATERAIS_ATIVAS)) {
  for (const item of lista) {
    INDICE_ROUPAS_LATERAIS.set(item.id, { ...item, categoria: cat });
  }
}

export function listarRoupasLateraisPorCategoria(categoria) {
  const lista = CATALOGO_ROUPAS_LATERAIS_ATIVAS[categoria];
  return Array.isArray(lista) ? lista.map((item) => ({ ...item, categoria })) : [];
}

export function obterRoupaLateralPorId(pecaId) {
  if (!pecaId) return null;
  const item = INDICE_ROUPAS_LATERAIS.get(pecaId);
  return item ? { ...item } : null;
}

export function ehRoupaLateralAtiva(pecaId) {
  return Boolean(pecaId && INDICE_ROUPAS_LATERAIS.has(pecaId));
}

export function ehRoupaLateralVazia(pecaId) {
  if (!pecaId) return true;
  const item = INDICE_ROUPAS_LATERAIS.get(pecaId);
  return Boolean(item?.vazio);
}

export function obterRoupaLateralPadraoPorCategoria(categoria) {
  const lista = CATALOGO_ROUPAS_LATERAIS_ATIVAS[categoria];
  return lista?.[0] ? { ...lista[0], categoria } : null;
}

export function validarManifestoRoupasLaterais(manifesto, opcoes = {}) {
  const verificarExistenciaFn =
    typeof opcoes.verificarExistenciaFn === 'function' ? opcoes.verificarExistenciaFn : null;
  const ativos = Array.isArray(manifesto?.assets) ? manifesto.assets : [];
  const aprovados = [];
  const rejeitados = [];
  const idsVistos = new Set();

  for (const asset of ativos) {
    const erros = [];
    if (!asset?.id) erros.push('ID ausente.');
    if (!ehRoupaLateralAtiva(asset?.pecaId) || ehRoupaLateralVazia(asset?.pecaId)) {
      erros.push(`Peça desconhecida ou vazia: "${asset?.pecaId}".`);
    }
    if (!DIRECOES_VALIDAS_EN.has(asset?.direcao)) erros.push(`Direção inválida: "${asset?.direcao}".`);
    if (!ANIMACOES_VALIDAS.has(asset?.animacao)) erros.push(`Animação inválida: "${asset?.animacao}".`);
    if (asset?.dimensoes?.largura !== DIMENSAO_QUADRO_RACIAL || asset?.dimensoes?.altura !== DIMENSAO_QUADRO_RACIAL) {
      erros.push('Dimensões devem ser 128x128.');
    }
    if (asset?.auditoria?.modo !== 'RGBA' || asset?.auditoria?.transparenciaValida !== true || Number(asset?.auditoria?.pixelsSemiTransparentesHaze || 0) > 0) {
      erros.push('Falha na transparência RGBA binária.');
    }
    if (verificarExistenciaFn && asset?.caminhoFisico && !verificarExistenciaFn(asset.caminhoFisico, asset)) {
      erros.push(`Arquivo físico ausente: "${asset.caminhoFisico}".`);
    }

    if (erros.length === 0 && !idsVistos.has(asset.id)) {
      idsVistos.add(asset.id);
      aprovados.push(asset);
    } else {
      rejeitados.push({ id: asset?.id || null, erros });
    }
  }

  return {
    valido: aprovados.length === 80 && rejeitados.length === 0,
    totalInspecionados: ativos.length,
    totalAprovados: aprovados.length,
    totalRejeitados: rejeitados.length,
    aprovados,
    rejeitados
  };
}
