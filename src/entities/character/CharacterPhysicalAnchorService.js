import { CharacterRigResolver } from './appearance/CharacterRigResolver.js';
import { RaceAppearanceResolver } from './appearance/RaceAppearanceResolver.js';
import { DepthSortResolver } from '../../world/maps/DepthSortResolver.js';

const DELTAS_DIRECAO = Object.freeze({
  cima: { dx: 0, dy: -1 },
  baixo: { dx: 0, dy: 1 },
  esquerda: { dx: -1, dy: 0 },
  direita: { dx: 1, dy: 0 }
});

/**
 * Configuração padrão de referência para spritesheets procedurais legados (32x32).
 * No ProceduralTextureFactory, a linha da sola dos pés fica em y=30 (sombra em y=28..31).
 */
export const PERFIL_VISUAL_PROCEDURAL_32 = Object.freeze({
  modoVisual: 'procedural',
  quadro: Object.freeze({ largura: 32, altura: 32 }),
  linhaPesPx: 30,
  ancoraFisica: Object.freeze({ x: 0.5, y: 0.9375 }),
  escalaRender: 1,
  alturaCabecaPx: 26
});

/**
 * Serviço compartilhado de ancoragem física para personagens (Jogador, NPCs e unidades em combate).
 *
 * Separa rigorosamente a posição física no mundo (pés / colisão / interação / Y-Sort)
 * da representação visual do sprite (origem, dimensões do quadro, formato corporal e rig):
 * - A posição física dos pés é sempre `(tileX + 0.5) * tamanhoTile, (tileY + 1) * tamanhoTile`.
 * - A área de colisão permanece sempre 1x1 tile (`tamanhoTile x tamanhoTile`), independente do tamanho do sprite.
 * - Trocar de direção, animação, formato corporal ou alternar entre spritesheet procedural (32x32)
 *   e modular (64x64, 64x72, 96x96) NUNCA desloca a posição física do personagem.
 */
export class CharacterPhysicalAnchorService {
  constructor(opcoes = {}) {
    this.tamanhoTilePadrao = opcoes.tamanhoTile || 32;
    this.rigResolver = opcoes.rigResolver || new CharacterRigResolver();
    this.raceResolver = opcoes.raceResolver || new RaceAppearanceResolver();
    this.depthResolver = opcoes.depthResolver || new DepthSortResolver(this.tamanhoTilePadrao);
  }

  /**
   * Resolve o perfil físico-visual (rig, formato corporal, origem do sprite e escala)
   * a partir da aparência do personagem e dos metadados opcionais do spritesheet.
   */
  resolverPerfilPersonagem({
    aparencia = null,
    racaId = null,
    rigId = null,
    formatoCorpo = null,
    modoVisual = 'procedural',
    frameWidth = null,
    frameHeight = null,
    escalaRender = null,
    ancoraFisica = null
  } = {}) {
    const racaEfetiva =
      racaId ||
      aparencia?.anatomia?.racaId ||
      aparencia?.racaId ||
      'humano';

    const defRacial = this.raceResolver.obterDefinicaoRacial(racaEfetiva);
    const rigIdResolvido =
      rigId ||
      aparencia?.anatomia?.rigId ||
      defRacial?.rigId ||
      'humanoide_padrao';

    const rigValido = this.rigResolver.possuiRig(rigIdResolvido);
    const rig = this.rigResolver.obterRig(rigValido ? rigIdResolvido : 'humanoide_padrao');
    const formatoEfetivo =
      formatoCorpo ||
      aparencia?.anatomia?.formatoCorpo ||
      aparencia?.formatoCorpo ||
      defRacial?.formatoCorpo ||
      'padrao';

    const ehModular = modoVisual === 'modular';
    const quadroBase = ehModular ? rig.quadro : PERFIL_VISUAL_PROCEDURAL_32.quadro;
    const quadro = {
      largura: frameWidth || quadroBase.largura,
      altura: frameHeight || quadroBase.altura
    };

    const ancoraBase = ehModular
      ? rig.ancoraFisica
      : PERFIL_VISUAL_PROCEDURAL_32.ancoraFisica;
    const ancoraEfetiva = {
      x: ancoraFisica?.x ?? ancoraBase.x,
      y: ancoraFisica?.y ?? ancoraBase.y
    };

    const escalaEfetiva =
      typeof escalaRender === 'number' && escalaRender > 0
        ? escalaRender
        : ehModular
        ? rig.escalaRender ?? 0.75
        : PERFIL_VISUAL_PROCEDURAL_32.escalaRender;

    const linhaPesPx = ehModular
      ? rig.linhaPesPx ?? Math.round(quadro.altura * ancoraEfetiva.y)
      : Math.round(quadro.altura * ancoraEfetiva.y);

    return {
      racaId: racaEfetiva,
      rigId: rig.id,
      rigOriginalSolicitado: rigIdResolvido,
      usouFallbackRig: !rigValido,
      formatoCorpo: formatoEfetivo,
      modoVisual: ehModular ? 'modular' : 'procedural',
      quadro,
      linhaPesPx,
      ancoraFisica: ancoraEfetiva,
      escalaRender: escalaEfetiva
    };
  }

  /**
   * Calcula a posição física imutável de um personagem no tile `(tileX, tileY)`.
   * A posição dos pés, o centro de colisão e a hitbox 1x1 independem do visual.
   */
  calcularPosicaoFisica(tileX, tileY, tamanhoTile = this.tamanhoTilePadrao) {
    const tam = tamanhoTile || this.tamanhoTilePadrao;
    const base = this.depthResolver.calcularBaseFisica({
      tileX,
      tileY,
      larguraTilesColisao: 1,
      alturaTilesColisao: 1,
      baseFisicaOffsetY: 0,
      tamanhoTile: tam
    });

    return {
      tileX,
      tileY,
      tamanhoTile: tam,
      peMundoX: base.pegadaCentroX,
      peMundoY: base.pegadaBaseY,
      centroColisao: {
        x: tileX * tam + tam / 2,
        y: tileY * tam + tam / 2
      },
      areaFisica: {
        x: tileX * tam,
        y: tileY * tam,
        largura: tam,
        altura: tam
      }
    };
  }

  /**
   * Calcula a coordenada física e visual do ponto de interação à frente do personagem.
   */
  calcularPontoInteracao(tileX, tileY, direcao = 'baixo', tamanhoTile = this.tamanhoTilePadrao) {
    const tam = tamanhoTile || this.tamanhoTilePadrao;
    const delta = DELTAS_DIRECAO[direcao] || { dx: 0, dy: 0 };
    const alvoTileX = tileX + delta.dx;
    const alvoTileY = tileY + delta.dy;
    return {
      tileX: alvoTileX,
      tileY: alvoTileY,
      worldX: alvoTileX * tam + tam / 2,
      worldY: alvoTileY * tam + tam / 2
    };
  }

  /**
   * Calcula profundidade Y-Sort pela base física (pés) na mesma escala de árvores e construções.
   */
  calcularProfundidadeYSort(tileY, deslocamento = 0.004) {
    return this.depthResolver.calcularPorTileBase(tileY, deslocamento);
  }

  /**
   * Calcula a transformação visual completa para aplicar ao sprite Phaser sem alterar
   * a posição física no mundo.
   */
  calcularTransformacaoSprite(tileX, tileY, perfil, opcoes = {}) {
    const tam = opcoes.tamanhoTile || this.tamanhoTilePadrao;
    const fisica = this.calcularPosicaoFisica(tileX, tileY, tam);
    const p = perfil || this.resolverPerfilPersonagem();
    const deslocProf = opcoes.deslocamentoProfundidade ?? 0.004;

    return {
      fisica,
      worldX: fisica.peMundoX,
      worldY: fisica.peMundoY,
      originX: p.ancoraFisica.x,
      originY: p.ancoraFisica.y,
      scaleX: p.escalaRender,
      scaleY: p.escalaRender,
      displayWidth: Math.round(p.quadro.largura * p.escalaRender),
      displayHeight: Math.round(p.quadro.altura * p.escalaRender),
      depth: this.calcularProfundidadeYSort(tileY, deslocProf)
    };
  }

  /**
   * Aplica posição pelos pés, origem, escala e profundidade de forma segura no sprite Phaser.
   * Funciona mesmo em mocks parciais de teste que não implementem setOrigin ou setScale.
   */
  aplicarNoSprite(sprite, tileX, tileY, perfil, opcoes = {}) {
    const transf = this.calcularTransformacaoSprite(tileX, tileY, perfil, opcoes);
    if (!sprite) return transf;

    sprite.setOrigin?.(transf.originX, transf.originY);
    sprite.setScale?.(transf.scaleX, transf.scaleY);

    if (typeof sprite.setPosition === 'function') {
      sprite.setPosition(transf.worldX, transf.worldY);
    }
    if ('x' in sprite || typeof sprite.setPosition !== 'function') {
      sprite.x = transf.worldX;
      sprite.y = transf.worldY;
    }

    sprite.setDepth?.(transf.depth);
    sprite.setData?.('usaAncoraPes', true);
    sprite.setData?.('perfilFisico', perfil);
    return transf;
  }

  /**
   * Converte qualquer ponto de âncora do rig (`arma`, `maoPrincipal`, `maoSecundaria`,
   * `cabeca`, `olhos`, `costas`, `chapeu`, `acessorio`, `pes`) em coordenadas reais de mundo `(x, y)`
   * relativas à base física dos pés, respeitando formato corporal, direção, animação e frame.
   */
  resolverAncoraNoMundo({
    tileX,
    tileY,
    perfil,
    ponto = 'arma',
    direcao = 'baixo',
    animacao = 'idle',
    frameIndex = 0,
    categoriaPeca = null,
    tamanhoTile = this.tamanhoTilePadrao
  } = {}) {
    const p = perfil || this.resolverPerfilPersonagem();
    const fisica = this.calcularPosicaoFisica(tileX, tileY, tamanhoTile);

    const ancRig = this.rigResolver.resolverAncora({
      rigId: p.rigId,
      formatoCorpo: p.formatoCorpo,
      ponto,
      direcao,
      animacao,
      frameIndex,
      categoriaPeca
    });

    if (!ancRig) {
      return {
        ponto,
        direcao,
        animacao,
        frameIndex,
        worldX: fisica.peMundoX,
        worldY: fisica.peMundoY,
        offsetRelativoPesX: 0,
        offsetRelativoPesY: 0,
        zReferencia: 'body',
        fallback: true
      };
    }

    const rig = this.rigResolver.obterRig(p.rigId);
    const pesBase = rig?.ancoras?.pes || { x: rig.quadro.largura * 0.5, y: rig.linhaPesPx };

    // Converte deslocamento relativo aos pés no espaço do rig para o espaço de mundo atual
    const fatorEscala =
      p.modoVisual === 'modular'
        ? p.escalaRender
        : (p.quadro.altura * p.escalaRender) / Math.max(1, rig.quadro.altura);

    const relX = (ancRig.x - pesBase.x) * fatorEscala;
    const relY = (ancRig.y - pesBase.y) * fatorEscala;

    return {
      ponto,
      rigId: p.rigId,
      formatoCorpo: p.formatoCorpo,
      direcao,
      animacao,
      frameIndex: ancRig.frameIndex,
      worldX: Number((fisica.peMundoX + relX).toFixed(2)),
      worldY: Number((fisica.peMundoY + relY).toFixed(2)),
      offsetRelativoPesX: Number(relX.toFixed(2)),
      offsetRelativoPesY: Number(relY.toFixed(2)),
      zReferencia: ancRig.zReferencia,
      fallback: false
    };
  }

  /**
   * Calcula a posição segura acima da cabeça do personagem para balões de diálogo (💬),
   * barras de HP e textos flutuantes, adaptando-se automaticamente ao rig e formato corporal.
   */
  calcularPosicaoIndicadorTopo({
    tileX,
    tileY,
    perfil,
    margemAcimaCabecaPx = 8,
    tamanhoTile = this.tamanhoTilePadrao
  } = {}) {
    const p = perfil || this.resolverPerfilPersonagem();
    const fisica = this.calcularPosicaoFisica(tileX, tileY, tamanhoTile);
    const ancChapeu = this.resolverAncoraNoMundo({
      tileX,
      tileY,
      perfil: p,
      ponto: 'chapeu',
      direcao: 'baixo',
      animacao: 'idle',
      frameIndex: 0,
      tamanhoTile
    });

    const alturaMinima = p.modoVisual === 'modular' ? 32 : 24;
    const topoY = Math.min(
      fisica.peMundoY - alturaMinima,
      ancChapeu.worldY - margemAcimaCabecaPx
    );

    return {
      x: fisica.peMundoX,
      y: Math.round(topoY)
    };
  }
}
