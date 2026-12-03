import {
  DIRECOES_PERSONAGEM,
  FORMATOS_CORPO_PERMITIDOS
} from '../appearance/CharacterAppearanceContract.js';
import { ORDEM_CAMADAS_MODULARES } from '../appearance/CharacterLayerComposer.js';

export const VERSAO_CONTRATO_PRESET = 1;

export const CATEGORIAS_PRESET = Object.freeze([
  'protagonista',
  'npc_comum',
  'npc_importante',
  'inimigo_comum',
  'inimigo_especial',
  'chefe'
]);

export const ESTADOS_CONVERSAO_PERSONAGEM = Object.freeze({
  LEGADO: 'legado',
  PREPARADO: 'preparado',
  PARCIAL: 'parcial',
  MODULAR: 'modular'
});

export const ESTADOS_ANIMACAO_PRESET = Object.freeze([
  'parado',
  'caminhada',
  'corrida',
  'ataque',
  'dano',
  'morte'
]);

const FALLBACK_POR_ESTADO_ANIMACAO = Object.freeze({
  parado: 'procedural_frame_base',
  caminhada: 'procedural_walk_3x4',
  corrida: 'fallback_caminhada_acelerada',
  ataque: 'fallback_direcional_frames_reais',
  dano: 'fallback_recuo_direcional',
  morte: 'fallback_rotacao_90'
});

const CAMADAS_VALIDAS_SET = new Set(ORDEM_CAMADAS_MODULARES);

/**
 * Normaliza e avalia as configurações de animação declaradas em um preset,
 * sem nunca fabricar frames artificiais nem marcar animações inexistentes como disponíveis.
 */
export function avaliarAnimacoesPreset(configAnimacoes = null) {
  const entrada = configAnimacoes && typeof configAnimacoes === 'object' ? configAnimacoes : {};
  const direcoesBase = Array.isArray(entrada.direcoesSuportadas) && entrada.direcoesSuportadas.length > 0
    ? entrada.direcoesSuportadas.filter((d) => DIRECOES_PERSONAGEM.includes(d))
    : [...DIRECOES_PERSONAGEM];

  const estadosEntrada = entrada.estados || {};
  const estadosNormalizados = {};
  const disponiveis = [];
  const incompletas = [];
  const fallbacksSelecionados = {};

  for (const estado of ESTADOS_ANIMACAO_PRESET) {
    const raw = estadosEntrada[estado] || {};
    const direcoes = Array.isArray(raw.direcoes)
      ? raw.direcoes.filter((d) => DIRECOES_PERSONAGEM.includes(d))
      : [...direcoesBase];
    const framesReais = Number.isInteger(raw.frames) && raw.frames > 0 ? raw.frames : 0;
    const disponivelReal = Boolean(raw.disponivel) && framesReais > 0 && direcoes.length > 0;
    const completa4Dir = disponivelReal && direcoes.length === DIRECOES_PERSONAGEM.length;

    const fallback = !disponivelReal
      ? raw.origemFrames || FALLBACK_POR_ESTADO_ANIMACAO[estado]
      : !completa4Dir
      ? 'fallback_direcao_espelhamento_ou_baixo'
      : null;

    estadosNormalizados[estado] = {
      disponivel: disponivelReal,
      completa: completa4Dir,
      frames: framesReais,
      direcoes,
      origemFrames: raw.origemFrames || (disponivelReal ? 'declarado' : fallback),
      fallback
    };

    if (disponivelReal && completa4Dir) {
      disponiveis.push(estado);
    } else {
      incompletas.push(estado);
      fallbacksSelecionados[estado] = fallback;
    }
  }

  return {
    sistema: entrada.sistema || 'CharacterDirectionalAnimator',
    direcoesSuportadas: direcoesBase,
    estados: estadosNormalizados,
    animacoesDisponiveis: disponiveis,
    animacoesIncompletas: incompletas,
    fallbacksSelecionados
  };
}

/**
 * Valida a integridade estrutural de um preset modular (independentemente do disco de PNGs).
 */
export function validarEstruturaPreset(preset) {
  const erros = [];
  if (!preset || typeof preset !== 'object') {
    return { valido: false, erros: ['Preset ausente ou inválido.'] };
  }
  if (!preset.id || typeof preset.id !== 'string' || !preset.id.trim()) {
    erros.push('Preset deve possuir um identificador único (id) não vazio.');
  }
  if (!preset.nome || typeof preset.nome !== 'string' || !preset.nome.trim()) {
    erros.push(`Preset "${preset.id || '?'}" deve possuir nome válido.`);
  }
  if (!CATEGORIAS_PRESET.includes(preset.categoria)) {
    erros.push(`Categoria inválida em "${preset.id}": "${preset.categoria}".`);
  }
  if (!preset.racaId || typeof preset.racaId !== 'string') {
    erros.push(`Preset "${preset.id}" deve declarar racaId.`);
  }
  if (!preset.rigId || typeof preset.rigId !== 'string') {
    erros.push(`Preset "${preset.id}" deve declarar rigId.`);
  }
  if (!FORMATOS_CORPO_PERMITIDOS.includes(preset.formatoCorpo)) {
    erros.push(`formatoCorpo inválido em "${preset.id}": "${preset.formatoCorpo}".`);
  }
  if (!preset.pecasPorCamada || typeof preset.pecasPorCamada !== 'object') {
    erros.push(`Preset "${preset.id}" deve declarar pecasPorCamada.`);
  } else {
    for (const camada of Object.keys(preset.pecasPorCamada)) {
      if (!CAMADAS_VALIDAS_SET.has(camada)) {
        erros.push(`Camada desconhecida "${camada}" em preset "${preset.id}".`);
      }
    }
  }
  if (!preset.cores || typeof preset.cores !== 'object' || !preset.cores.corPeleId) {
    erros.push(`Preset "${preset.id}" deve declarar cores com corPeleId.`);
  }
  if (!preset.configuracaoAnimacoes || typeof preset.configuracaoAnimacoes !== 'object') {
    erros.push(`Preset "${preset.id}" deve declarar configuracaoAnimacoes.`);
  }
  return { valido: erros.length === 0, erros };
}

/**
 * Congela recursivamente um modelo de preset para garantir imutabilidade estrita no registro.
 */
export function congelarProfundamente(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const valor of Object.values(obj)) {
    if (valor && typeof valor === 'object' && !Object.isFrozen(valor)) {
      congelarProfundamente(valor);
    }
  }
  return obj;
}
