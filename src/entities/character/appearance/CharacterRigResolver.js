import rigAnchorsData from '../../../data/character/character_rig_anchors.json';
import {
  DIRECOES_PERSONAGEM,
  ESTADOS_ANIMACAO_PERSONAGEM,
  normalizarFormatoCorpoCompativel,
  normalizarGeneroPersonagem
} from './CharacterAppearanceContract.js';

export const MAPA_ALIAS_ANIMACAO_RIG = Object.freeze({
  idle: 'idle',
  parado: 'idle',
  walk: 'walk',
  caminhada: 'walk',
  run: 'run',
  corrida: 'run',
  attack: 'attack',
  ataque: 'attack',
  hurt: 'hurt',
  damage: 'hurt',
  dano: 'hurt',
  cast: 'cast',
  death: 'death',
  morte: 'death'
});

export function normalizarAnimacaoRig(animacao = 'idle') {
  if (typeof animacao !== 'string') return 'idle';
  const chave = animacao.trim().toLowerCase();
  return MAPA_ALIAS_ANIMACAO_RIG[chave] || chave || 'idle';
}

export const PONTOS_ANCORA_OBRIGATORIOS = Object.freeze([
  'cabeca',
  'olhos',
  'rosto',
  'cabelo',
  'ombros',
  'bracoEsquerdo',
  'bracoDireito',
  'maoPrincipal',
  'maoSecundaria',
  'quadril',
  'pes',
  'costas',
  'arma',
  'chapeu',
  'acessorio'
]);

/**
 * Resolvedor de rigs anatômicos e âncoras de posicionamento modular (Etapa 24.1).
 * Combina base do rig + formato corporal + direção + quadro de animação + categoria da peça
 * sem acoplar o sistema a uma única dimensão de spritesheet (64x64 é apenas o padrão inicial).
 */
export class CharacterRigResolver {
  constructor(configCustom = null) {
    this.config = structuredClone(configCustom || rigAnchorsData);
  }

  obterPadraoInicial() {
    return structuredClone(this.config.padraoInicial);
  }

  listarRigs() {
    return Object.values(this.config.rigs || {}).map((r) => structuredClone(r));
  }

  obterRig(rigId = 'humanoide_padrao') {
    const r = this.config.rigs?.[rigId] || this.config.rigs?.humanoide_padrao || null;
    return r ? structuredClone(r) : null;
  }

  possuiRig(rigId) {
    return Boolean(this.config.rigs?.[rigId]);
  }

  /**
   * Resolve a coordenada final (em pixels do quadro do rig) de um ponto de âncora,
   * somando offsets por formato corporal, direção, estado/quadro de animação e categoria da peça.
   */
  resolverAncora({
    rigId = 'humanoide_padrao',
    formatoCorpo = 'padrao',
    genero = null,
    ponto = 'cabeca',
    direcao = 'baixo',
    animacao = 'idle',
    frameIndex = 0,
    categoriaPeca = null
  } = {}) {
    const rig = this.config.rigs?.[rigId] || this.config.rigs?.humanoide_padrao;
    if (!rig) return null;

    const base = rig.ancoras?.[ponto] || rig.ancorasVestuario?.[ponto];
    if (!base) return null;

    const formatoNorm = normalizarFormatoCorpoCompativel(formatoCorpo, 'padrao');
    const animNorm = normalizarAnimacaoRig(animacao);
    const generoNorm = genero ? normalizarGeneroPersonagem(genero, 'masculino') : null;

    const offFormatoRig = rig.offsetsPorFormatoCorpo?.[formatoNorm]?.[ponto];
    const offFormato =
      offFormatoRig ||
      (rig.offsetsPorFormatoCorpo ? [0, 0] : this.config.offsetsPorFormatoCorpo?.[formatoNorm]?.[ponto] || [0, 0]);

    const offGenero =
      generoNorm && rig.offsetsPorGenero?.[generoNorm]?.[formatoNorm]?.[ponto]
        ? rig.offsetsPorGenero[generoNorm][formatoNorm][ponto]
        : [0, 0];

    const offDir = rig.offsetsDirecao?.[direcao]?.[ponto] || [0, 0];

    const animDef = rig.offsetsAnimacao?.[animNorm];
    const porFrame = animDef?.porDirecao?.[direcao] || animDef?.porFrame || [];
    const idxNorm = porFrame.length > 0 ? Math.abs(Math.floor(frameIndex)) % porFrame.length : 0;
    const offFrame = porFrame[idxNorm]?.[ponto] || [0, 0];

    const offCat = categoriaPeca
      ? this.config.offsetsPorCategoriaPeca?.[categoriaPeca]?.[ponto] || [0, 0]
      : [0, 0];

    // Em perfis laterais (`esquerda`/`direita`), offsets X de formato/gênero bilaterais não devem afastar ombros/joelhos do eixo central
    const ehPerfil = direcao === 'esquerda' || direcao === 'direita';
    const fatorXFormato = ehPerfil && rig.offsetsPorFormatoCorpo ? 0 : 1;

    const dxTotal =
      offFormato[0] * fatorXFormato +
      offGenero[0] * fatorXFormato +
      offDir[0] +
      offFrame[0] +
      offCat[0];
    const dyTotal = offFormato[1] + offGenero[1] + offDir[1] + offFrame[1] + offCat[1];

    return {
      rigId: rig.id,
      anatomia: rig.anatomia,
      ponto,
      direcao,
      animacao: animNorm,
      frameIndex: idxNorm,
      quadro: structuredClone(rig.quadro),
      ancoraFisica: structuredClone(rig.ancoraFisica),
      baseX: base.x,
      baseY: base.y,
      offsetX: dxTotal,
      offsetY: dyTotal,
      x: base.x + dxTotal,
      y: base.y + dyTotal,
      zReferencia: base.zReferencia
    };
  }

  validarRig(rigId) {
    const rig = this.config.rigs?.[rigId];
    if (!rig) {
      return { valido: false, erros: [`Rig desconhecido: "${rigId}".`] };
    }
    const erros = [];
    if (!rig.quadro || rig.quadro.largura <= 0 || rig.quadro.altura <= 0) {
      erros.push(`Rig "${rigId}" com dimensões de quadro inválidas.`);
    }
    if (
      !rig.ancoraFisica ||
      typeof rig.ancoraFisica.x !== 'number' ||
      typeof rig.ancoraFisica.y !== 'number'
    ) {
      erros.push(`Rig "${rigId}" sem ancoraFisica válida.`);
    }
    for (const ponto of PONTOS_ANCORA_OBRIGATORIOS) {
      const a = rig.ancoras?.[ponto];
      if (!a || typeof a.x !== 'number' || typeof a.y !== 'number') {
        erros.push(`Rig "${rigId}" sem âncora obrigatória "${ponto}".`);
      } else if (a.x < 0 || a.x > rig.quadro.largura || a.y < 0 || a.y > rig.quadro.altura) {
        erros.push(`Âncora "${ponto}" fora dos limites do quadro em "${rigId}".`);
      }
    }
    for (const dir of DIRECOES_PERSONAGEM) {
      if (!rig.offsetsDirecao?.[dir]) {
        erros.push(`Rig "${rigId}" sem offsetsDirecao para "${dir}".`);
      }
    }
    for (const anim of ESTADOS_ANIMACAO_PERSONAGEM) {
      const animCfg = rig.offsetsAnimacao?.[anim];
      if (!animCfg) {
        erros.push(`Rig "${rigId}" sem offsetsAnimacao para "${anim}".`);
      } else if (!Array.isArray(animCfg.porFrame)) {
        erros.push(`Rig "${rigId}" possui offsetsAnimacao["${anim}"] sem array porFrame válido.`);
      }
    }
    return { valido: erros.length === 0, erros };
  }

  validarTodosRigs() {
    const erros = [];
    const ids = Object.keys(this.config.rigs || {});
    if (ids.length === 0) {
      return { valido: false, totalRigs: 0, erros: ['Nenhum rig registrado em character_rig_anchors.json.'] };
    }
    for (const id of ids) {
      const res = this.validarRig(id);
      if (!res.valido) erros.push(...res.erros);
    }
    return { valido: erros.length === 0, totalRigs: ids.length, erros };
  }
}
