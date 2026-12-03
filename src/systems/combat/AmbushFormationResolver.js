import { SpawnValidator } from '../../world/maps/SpawnValidator.js';
import { PathfinderAStar } from './PathfinderAStar.js';

/**
 * Posiciona inimigos ao redor do jogador no mapa real de exploração durante emboscadas:
 * - Preserva exatamente a posição (jogadorX, jogadorY)
 * - Distribui múltiplos inimigos em direções distintas (norte, sul, leste, oeste e diagonais)
 * - Garante terreno caminhável sem colisão com construções, pedras, água ou outras entidades
 * - Confirma que cada posição é alcançável a partir do jogador via A*.
 */
export class AmbushFormationResolver {
  constructor(spawnValidator = new SpawnValidator(), pathfinder = new PathfinderAStar()) {
    this.spawnValidator = spawnValidator;
    this.pathfinder = pathfinder;
  }

  posicionarInimigosAoRedor({
    mapaDados,
    collisionManager = null,
    jogadorX,
    jogadorY,
    inimigos = [],
    raioMin = 2,
    raioMax = 5
  }) {
    const ocupadas = new Set([`${jogadorX},${jogadorY}`]);
    const quadrantes = [
      { sx: 1, sy: -1 },  // Nordeste
      { sx: -1, sy: 1 },  // Sudoeste
      { sx: 1, sy: 1 },   // Sudeste
      { sx: -1, sy: -1 }, // Noroeste
      { sx: 1, sy: 0 },   // Leste
      { sx: -1, sy: 0 },  // Oeste
      { sx: 0, sy: -1 },  // Norte
      { sx: 0, sy: 1 }    // Sul
    ];

    const podePassar = (tx, ty) => {
      const check = this.spawnValidator.validarSpawnTerrestre(mapaDados, tx, ty, collisionManager);
      return check.valido;
    };

    return inimigos.map((inimigo, idx) => {
      const pref = quadrantes[idx % quadrantes.length];
      const escolhido = this.buscarSlotAlcancavel({
        mapaDados,
        collisionManager,
        jogadorX,
        jogadorY,
        ocupadas,
        pref,
        raioMin,
        raioMax,
        podePassar
      });

      if (escolhido) {
        ocupadas.add(`${escolhido.x},${escolhido.y}`);
        return {
          ...structuredClone(inimigo),
          x: escolhido.x,
          y: escolhido.y,
          origemEntrada: this.calcularOrigemEntrada(mapaDados, escolhido.x, escolhido.y, jogadorX, jogadorY)
        };
      }

      // Fallback seguro em anel amplo
      const fallback = this.spawnValidator.buscarPosicaoTerrestreProxima(
        mapaDados,
        jogadorX + (idx % 2 === 0 ? 2 : -2),
        jogadorY + (idx % 2 === 0 ? -1 : 1),
        collisionManager,
        10
      );
      const fx = fallback ? fallback.x : jogadorX + 1;
      const fy = fallback ? fallback.y : jogadorY;
      ocupadas.add(`${fx},${fy}`);

      return {
        ...structuredClone(inimigo),
        x: fx,
        y: fy,
        origemEntrada: { x: fx, y: Math.max(1, fy - 2) }
      };
    });
  }

  buscarSlotAlcancavel({
    mapaDados,
    collisionManager,
    jogadorX,
    jogadorY,
    ocupadas,
    pref,
    raioMin,
    raioMax,
    podePassar
  }) {
    const candidatos = [];

    for (let dy = -raioMax; dy <= raioMax; dy++) {
      for (let dx = -raioMax; dx <= raioMax; dx++) {
        const dist = Math.hypot(dx, dy);
        if (dist < raioMin || dist > raioMax) continue;

        const tx = jogadorX + dx;
        const ty = jogadorY + dy;
        const k = `${tx},${ty}`;
        if (ocupadas.has(k)) continue;

        const valid = this.spawnValidator.validarSpawnTerrestre(mapaDados, tx, ty, collisionManager);
        if (!valid.valido) continue;

        // Pontua preferência direcional para espalhar os inimigos naturalmente
        const alinhamento =
          (pref.sx !== 0 && Math.sign(dx) === pref.sx ? 2 : 0) +
          (pref.sy !== 0 && Math.sign(dy) === pref.sy ? 2 : 0);

        candidatos.push({
          x: tx,
          y: ty,
          dist,
          score: alinhamento * 10 - Math.abs(dist - 3)
        });
      }
    }

    candidatos.sort((a, b) => b.score - a.score);

    for (const cand of candidatos) {
      const caminho = this.pathfinder.encontrarCaminho({
        origemX: jogadorX,
        origemY: jogadorY,
        destinoX: cand.x,
        destinoY: cand.y,
        maxPassos: raioMax * 2 + 2,
        podePassarFn: podePassar
      });
      if (caminho && caminho.length > 0) {
        return cand;
      }
    }

    return null;
  }

  calcularOrigemEntrada(mapaDados, alvoX, alvoY, jogadorX, jogadorY) {
    const dx = Math.sign(alvoX - jogadorX) || 1;
    const dy = Math.sign(alvoY - jogadorY);
    const ox = Math.max(1, Math.min((mapaDados?.largura || 120) - 2, alvoX + dx * 2));
    const oy = Math.max(1, Math.min((mapaDados?.altura || 120) - 2, alvoY + dy * 2));
    return { x: ox, y: oy };
  }
}
