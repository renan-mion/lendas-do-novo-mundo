import { INFO_TILES_OCEANO } from '../../../world/tiles/OceanTileCatalog.js';

/**
 * Calcula pontos de patrulhamento marítimo navegáveis e deslocamento de patrulhas.
 */
export class PatrolRouteResolver {
  gerarRotaPatrulha(mapaOceano, origemX, origemY, raio = 3) {
    const pontos = [{ x: origemX, y: origemY }];
    const candidatos = [
      { x: origemX + raio, y: origemY },
      { x: origemX + raio, y: origemY + raio },
      { x: origemX, y: origemY + raio },
      { x: origemX - raio, y: origemY }
    ];

    for (const pt of candidatos) {
      if (this.tileNavegavel(mapaOceano, pt.x, pt.y)) {
        pontos.push(pt);
      }
    }
    return pontos;
  }

  tileNavegavel(mapaOceano, x, y) {
    if (!mapaOceano?.matriz) return true;
    if (x < 0 || y < 0 || x >= mapaOceano.largura || y >= mapaOceano.altura) return false;
    const tipo = mapaOceano.matriz[y][x];
    return Boolean(INFO_TILES_OCEANO[tipo]?.navegavel);
  }

  calcularDistancia(posA, posB) {
    return Math.hypot((posA?.x || 0) - (posB?.x || 0), (posA?.y || 0) - (posB?.y || 0));
  }

  avancarPassoRumoAoAlvo(patrulha, destino, mapaOceano = null) {
    if (!patrulha?.posicao || !destino) return patrulha?.posicao;
    const dx = Math.sign(destino.x - patrulha.posicao.x);
    const dy = Math.sign(destino.y - patrulha.posicao.y);
    const candidatos = [
      { x: patrulha.posicao.x + dx, y: patrulha.posicao.y + dy },
      { x: patrulha.posicao.x + dx, y: patrulha.posicao.y },
      { x: patrulha.posicao.x, y: patrulha.posicao.y + dy }
    ];

    for (const cand of candidatos) {
      if (cand.x === patrulha.posicao.x && cand.y === patrulha.posicao.y) continue;
      if (this.tileNavegavel(mapaOceano, cand.x, cand.y)) {
        patrulha.posicao = { x: cand.x, y: cand.y };
        return patrulha.posicao;
      }
    }
    return patrulha.posicao;
  }
}
