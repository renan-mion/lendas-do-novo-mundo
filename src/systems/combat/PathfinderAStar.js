/**
 * Algoritmo A* e busca de alcance em largura (BFS) para movimentação tática
 * sobre o mapa real de exploração ou sobre o tabuleiro de combate.
 * Contorna construções, pedras, água proibida e entidades ocupantes.
 */
export class PathfinderAStar {
  encontrarCaminho({
    origemX,
    origemY,
    destinoX,
    destinoY,
    podePassarFn,
    maxPassos = 12,
    permitirDestinoOcupado = false
  }) {
    if (origemX === destinoX && origemY === destinoY) {
      return [];
    }

    const chave = (x, y) => `${x},${y}`;
    const heuristica = (x, y) => Math.abs(x - destinoX) + Math.abs(y - destinoY);

    if (heuristica(origemX, origemY) > maxPassos) {
      return null;
    }

    const abertos = [{ x: origemX, y: origemY, g: 0, f: heuristica(origemX, origemY) }];
    const veioDe = new Map();
    const custoG = new Map([[chave(origemX, origemY), 0]]);
    const fechados = new Set();
    const direcoes = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 }
    ];

    while (abertos.length > 0) {
      abertos.sort((a, b) => a.f - b.f || a.g - b.g);
      const atual = abertos.shift();
      const kAtual = chave(atual.x, atual.y);

      if (atual.x === destinoX && atual.y === destinoY) {
        const caminho = [];
        let cursor = kAtual;
        while (veioDe.has(cursor)) {
          const [cx, cy] = cursor.split(',').map(Number);
          caminho.unshift({ x: cx, y: cy });
          cursor = veioDe.get(cursor);
        }
        return caminho;
      }

      fechados.add(kAtual);
      if (atual.g >= maxPassos) continue;

      for (const { dx, dy } of direcoes) {
        const nx = atual.x + dx;
        const ny = atual.y + dy;
        const kViz = chave(nx, ny);
        if (fechados.has(kViz)) continue;

        const ehDestino = nx === destinoX && ny === destinoY;
        const passavel =
          ehDestino && permitirDestinoOcupado
            ? true
            : Boolean(podePassarFn(nx, ny));
        if (!passavel) continue;

        const novoG = atual.g + 1;
        if (novoG > maxPassos) continue;

        const antigoG = custoG.get(kViz);
        if (antigoG === undefined || novoG < antigoG) {
          custoG.set(kViz, novoG);
          veioDe.set(kViz, kAtual);
          abertos.push({
            x: nx,
            y: ny,
            g: novoG,
            f: novoG + heuristica(nx, ny)
          });
        }
      }
    }

    return null;
  }

  calcularCelulasAlcancaveis({ origemX, origemY, alcance, podePassarFn }) {
    const limite = Math.max(0, Math.floor(alcance || 0));
    if (limite === 0) return [];

    const chave = (x, y) => `${x},${y}`;
    const visitados = new Map([[chave(origemX, origemY), 0]]);
    const fila = [{ x: origemX, y: origemY, dist: 0 }];
    const resultado = [];
    const direcoes = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 }
    ];

    while (fila.length > 0) {
      const atual = fila.shift();
      if (atual.dist >= limite) continue;

      for (const { dx, dy } of direcoes) {
        const nx = atual.x + dx;
        const ny = atual.y + dy;
        const k = chave(nx, ny);
        if (visitados.has(k)) continue;
        if (!podePassarFn(nx, ny)) continue;

        const novaDist = atual.dist + 1;
        visitados.set(k, novaDist);
        resultado.push({ x: nx, y: ny, custo: novaDist });
        fila.push({ x: nx, y: ny, dist: novaDist });
      }
    }

    return resultado;
  }
}
