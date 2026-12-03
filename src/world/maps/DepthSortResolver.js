/**
 * Fonte única de verdade para ordenação de profundidade (Y-Sort) baseada na
 * posição física dos pés / base do objeto no mundo — nunca no centro visual do sprite.
 *
 * Permite que:
 * - árvores com copas altas (ex.: 151x203 com colisão 1x1 na base) cubram o personagem
 *   quando ele passa por trás da copa e fiquem atrás quando ele passa na frente do tronco;
 * - construções multi-tile de qualquer altura ordenem corretamente pela fundação/porta;
 * - jogador, NPCs e objetos usem a mesma escala contínua sem conflito de faixa;
 * - sombras de contato no solo ancorem visualmente cada tronco, arbusto, rocha e casa.
 *
 * Escala de profundidade:
 * - 0..2: Terreno base, detalhes de terreno, sombras de base (1.85), objetos baixos (2)
 * - 5..11.99: Entidades e objetos sólidos/altos ordenados por Y da base física
 *   (suporta mapas de até 600 tiles de altura: 5 + 600 * 0.01 = 11.0 < 12)
 * - 12..17: Efeitos ambientais / partículas
 * - 18..21: Primeiro plano (copas aéreas / arcos / neblina)
 * - 22+: Rótulos de UI
 */
export const CAMADAS_PROFUNDIDADE_BASE = Object.freeze({
  TERRENO_BASE: 0,
  DETALHES_TERRENO: 1,
  SOMBRAS_BASE: 1.85,
  OBJETOS_BAIXOS: 2,
  ENTIDADES_BASE: 5,
  OBJETOS_ALTOS: 5,
  EFEITOS: 12,
  PRIMEIRO_PLANO: 18,
  ROTULOS_UI: 22
});

export const FATOR_YSORT_POR_TILE = 0.01;

export class DepthSortResolver {
  constructor(tamanhoTilePadrao = 32) {
    this.tamanhoTilePadrao = tamanhoTilePadrao;
  }

  /**
   * Calcula profundidade Y-Sort a partir da coordenada de tile da base física.
   */
  calcularPorTileBase(tileBaseY, deslocamento = 0) {
    return CAMADAS_PROFUNDIDADE_BASE.ENTIDADES_BASE + tileBaseY * FATOR_YSORT_POR_TILE + deslocamento;
  }

  /**
   * Calcula profundidade Y-Sort a partir da posição Y dos pés em pixels do mundo.
   */
  calcularPorPesPixel(pesWorldY, tamanhoTile = this.tamanhoTilePadrao, deslocamento = 0) {
    const tileEquivalente = (pesWorldY / Math.max(1, tamanhoTile)) - 1;
    return CAMADAS_PROFUNDIDADE_BASE.ENTIDADES_BASE + tileEquivalente * FATOR_YSORT_POR_TILE + deslocamento;
  }

  /**
   * Calcula a base física exata (linha inferior de contato com o terreno) para qualquer pegada.
   */
  calcularBaseFisica({
    tileX,
    tileY,
    larguraTilesColisao = 1,
    alturaTilesColisao = 1,
    baseFisicaOffsetY = 0,
    tamanhoTile = this.tamanhoTilePadrao
  }) {
    const pegadaCentroX = (tileX + larguraTilesColisao / 2) * tamanhoTile;
    const pegadaBaseY = (tileY + alturaTilesColisao) * tamanhoTile + baseFisicaOffsetY;
    const tileBaseY = tileY + alturaTilesColisao - 1 + baseFisicaOffsetY / Math.max(1, tamanhoTile);
    return { pegadaCentroX, pegadaBaseY, tileBaseY };
  }

  /**
   * Calcula posição de tela/mundo e profundidade para um sprite de dimensões arbitrárias
   * ancorado pela base física (pés / tronco / fundação), preservando a área de colisão.
   *
   * Correção Etapa 23.2.1:
   * Quando o Phaser aplica `setOrigin(ancX, ancY)`, o ponto normalizado `(ancX, ancY)` do sprite
   * (que já aponta para a base visível acima do padding transparente de 4px) é posicionado
   * diretamente em `(worldX, worldY)`. Portanto, `worldY` DEVE ser exatamente `pegadaBaseY`,
   * sem subtrair `(1 - ancY) * alturaFinal` (que antes fazia árvores/arbustos flutuarem).
   */
  resolverTransformacaoObjeto({
    tileX,
    tileY,
    larguraTilesColisao = 1,
    alturaTilesColisao = 1,
    larguraPx = 32,
    alturaPx = 32,
    escala = 1,
    ancoragem = { x: 0.5, y: 1.0, baseFisicaOffsetY: 0 },
    tamanhoTile = this.tamanhoTilePadrao,
    deslocamentoProfundidade = 0.002
  }) {
    const ancX = ancoragem?.x ?? 0.5;
    const ancY = ancoragem?.y ?? 1.0;
    const baseOffsetPx = ancoragem?.baseFisicaOffsetY ?? 0;

    const { pegadaCentroX, pegadaBaseY, tileBaseY } = this.calcularBaseFisica({
      tileX,
      tileY,
      larguraTilesColisao,
      alturaTilesColisao,
      baseFisicaOffsetY: baseOffsetPx,
      tamanhoTile
    });

    const larguraFinal = larguraPx * escala;
    const alturaFinal = alturaPx * escala;

    const worldX = pegadaCentroX;
    const worldY = pegadaBaseY;
    const depth = this.calcularPorTileBase(tileBaseY, deslocamentoProfundidade);

    return {
      worldX,
      worldY,
      originX: ancX,
      originY: ancY,
      displayWidth: larguraFinal,
      displayHeight: alturaFinal,
      pegadaBaseY,
      tileBaseY,
      depth
    };
  }

  /**
   * Calcula geometria de sombra elíptica de contato com o solo para integrar
   * troncos, arbustos, rochas e construções visualmente ao terreno.
   */
  calcularSombraBase({
    worldX,
    pegadaBaseY,
    displayWidth = 32,
    displayHeight = 32,
    tipo = 'objeto'
  }) {
    const fatorLargura =
      tipo === 'arvore'
        ? 0.54
        : tipo === 'construcao'
        ? 0.86
        : tipo === 'arbusto'
        ? 0.72
        : 0.66;
    const fatorAltura =
      tipo === 'arvore'
        ? 0.24
        : tipo === 'construcao'
        ? 0.16
        : 0.28;

    const largura = Math.max(12, Math.round(displayWidth * fatorLargura));
    const altura = Math.max(6, Math.min(24, Math.round(Math.min(displayWidth, displayHeight) * fatorAltura)));
    const alpha = tipo === 'construcao' ? 0.24 : tipo === 'arvore' ? 0.26 : 0.2;

    return {
      x: worldX,
      y: pegadaBaseY - Math.round(altura * 0.22),
      largura,
      altura,
      corHex: 0x0f172a,
      alpha,
      depth: CAMADAS_PROFUNDIDADE_BASE.SOMBRAS_BASE
    };
  }
}
