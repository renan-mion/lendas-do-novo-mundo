import { TIPOS_TILE } from '../../world/tiles/TileCatalog.js';

/**
 * Localiza pontos de cobertura coerentes no mapa ao redor do jogador
 * (arbustos, árvores/vegetação densa, becos/paredes ou trás de construções)
 * e define o tipo de animação de entrada correspondente.
 */
export class AmbushSpotResolver {
  encontrarPontoCobertura(mapaDados, jogadorX, jogadorY, raioBusca = 4) {
    if (!mapaDados?.camadas) {
      return {
        x: Math.max(1, jogadorX + 2),
        y: jogadorY,
        tipoCobertura: 'cobertura_geral',
        animacaoEntrada: 'aproximacao_cobertura'
      };
    }

    const { terreno, objetos, objetosBaixos, colisao } = mapaDados.camadas;
    const candidatos = [];

    for (let dy = -raioBusca; dy <= raioBusca; dy++) {
      for (let dx = -raioBusca; dx <= raioBusca; dx++) {
        const dist = Math.hypot(dx, dy);
        if (dist < 1.5 || dist > raioBusca) continue;

        const tx = jogadorX + dx;
        const ty = jogadorY + dy;
        if (tx < 1 || ty < 1 || tx >= mapaDados.largura - 1 || ty >= mapaDados.altura - 1) {
          continue;
        }

        const tileObj = objetos?.[ty]?.[tx] ?? TIPOS_TILE.VAZIO;
        const tileBaixo = objetosBaixos?.[ty]?.[tx] ?? TIPOS_TILE.VAZIO;
        const tileTer = terreno?.[ty]?.[tx] ?? TIPOS_TILE.VAZIO;

        if (tileObj === TIPOS_TILE.ARBUSTO || tileBaixo === TIPOS_TILE.PLANTAS) {
          candidatos.push({
            x: tx,
            y: ty,
            dist,
            prioridade: 3,
            tipoCobertura: 'arbusto',
            animacaoEntrada: 'salto_arbusto'
          });
        } else if (tileObj === TIPOS_TILE.ARVORE || tileObj === TIPOS_TILE.PALMEIRA || tileObj === TIPOS_TILE.TRONCO) {
          candidatos.push({
            x: tx,
            y: ty,
            dist,
            prioridade: 2,
            tipoCobertura: 'vegetacao_densa',
            animacaoEntrada: 'salto_arbusto'
          });
        } else if (
          tileObj === TIPOS_TILE.PEDRA ||
          tileObj === TIPOS_TILE.CERCA ||
          tileTer === TIPOS_TILE.ESTRADA
        ) {
          // Verifica se há parede ou construção adjacente formando beco/esquina
          const temParedeVizinha = [
            [tx + 1, ty],
            [tx - 1, ty],
            [tx, ty + 1],
            [tx, ty - 1]
          ].some(([vx, vy]) => (colisao?.[vy]?.[vx] ?? 0) === 1);

          if (temParedeVizinha && (colisao?.[ty]?.[tx] ?? 0) === 0) {
            candidatos.push({
              x: tx,
              y: ty,
              dist,
              prioridade: 2,
              tipoCobertura: 'beco_construcao',
              animacaoEntrada: 'corrida_beco'
            });
          }
        }
      }
    }

    // Verifica também atrás de construções multi-tile próximas
    for (const bld of mapaDados.construcoesMultitile || []) {
      const bx = bld.x;
      const by = Math.max(1, bld.y - 1);
      const dist = Math.hypot(bx - jogadorX, by - jogadorY);
      if (dist >= 1.5 && dist <= raioBusca + 1) {
        candidatos.push({
          x: bx,
          y: by,
          dist,
          prioridade: 3,
          tipoCobertura: 'atras_construcao',
          animacaoEntrada: 'entrada_construcao'
        });
      }
    }

    if (candidatos.length > 0) {
      candidatos.sort((a, b) => b.prioridade - a.prioridade || a.dist - b.dist);
      return candidatos[0];
    }

    return {
      x: Math.max(1, Math.min(mapaDados.largura - 2, jogadorX + 2)),
      y: jogadorY,
      dist: 2,
      tipoCobertura: 'cobertura_geral',
      animacaoEntrada: 'aproximacao_cobertura'
    };
  }
}
