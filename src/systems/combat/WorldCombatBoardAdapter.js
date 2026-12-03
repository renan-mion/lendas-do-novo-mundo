import { TERRENOS_COMBATE } from './CombatBoard.js';
import { TIPOS_TILE } from '../../world/tiles/TileCatalog.js';
import { PathfinderAStar } from './PathfinderAStar.js';

/**
 * Adapta o mapa real de exploração (mapaDados + collisionManager) à interface
 * utilizada pelo TacticalCombatEngine, DamageAndAbilitySystem e EnemyAISystem.
 * Mantém uma camada efêmera de alterações elementais temporárias (gelo, fumaça, sala Ope)
 * sem modificar permanentemente o mapa de exploração.
 */
export class WorldCombatBoardAdapter {
  constructor(mapaDados, collisionManager = null, centroCombate = { x: 60, y: 60 }, raioArena = 9) {
    this.mapa = mapaDados;
    this.collisionManager = collisionManager;
    this.largura = mapaDados?.largura || 120;
    this.altura = mapaDados?.altura || 120;
    this.centroCombate = { ...centroCombate };
    this.raioArena = raioArena;
    this.pathfinder = new PathfinderAStar();
    this.terrenosTemporarios = new Map();
    this.grid = [];
  }

  gerarArena() {
    this.terrenosTemporarios.clear();
    return this.grid;
  }

  estaDentro(x, y) {
    if (x < 0 || y < 0 || x >= this.largura || y >= this.altura) return false;
    // Mantém o confronto tático enquadrado ao redor da área do encontro
    const distX = Math.abs(x - this.centroCombate.x);
    const distY = Math.abs(y - this.centroCombate.y);
    return distX <= this.raioArena && distY <= this.raioArena;
  }

  obterTerreno(x, y) {
    if (!this.estaDentro(x, y)) return TERRENOS_COMBATE.OBSTACULO;
    const chave = `${x},${y}`;
    if (this.terrenosTemporarios.has(chave)) {
      return this.terrenosTemporarios.get(chave);
    }

    const tileTerreno = this.mapa?.camadas?.terreno?.[y]?.[x];
    if (tileTerreno === TIPOS_TILE.AGUA_PROFUNDA || tileTerreno === TIPOS_TILE.AGUA_RASA) {
      return TERRENOS_COMBATE.AGUA;
    }

    const bloqueadoColisao = this.mapa?.camadas?.colisao?.[y]?.[x] === 1;
    if (bloqueadoColisao) {
      return TERRENOS_COMBATE.OBSTACULO;
    }

    return TERRENOS_COMBATE.CHAO;
  }

  alterarTerrenoArea(centroX, centroY, raio, novoTerreno) {
    const alteradas = [];
    for (let dy = -raio; dy <= raio; dy++) {
      for (let dx = -raio; dx <= raio; dx++) {
        const tx = centroX + dx;
        const ty = centroY + dy;
        if (this.estaDentro(tx, ty) && this.obterTerreno(tx, ty) !== TERRENOS_COMBATE.OBSTACULO) {
          this.terrenosTemporarios.set(`${tx},${ty}`, novoTerreno);
          alteradas.push({ x: tx, y: ty, terreno: novoTerreno });
        }
      }
    }
    return alteradas;
  }

  podeUnidadePassar(unidade, x, y, obterUnidadeEm) {
    if (!this.estaDentro(x, y)) return false;
    const terreno = this.obterTerreno(x, y);
    if (terreno === TERRENOS_COMBATE.OBSTACULO) return false;
    if (terreno === TERRENOS_COMBATE.AGUA && unidade?.usuarioAkuma) return false;
    if (terreno === TERRENOS_COMBATE.AGUA && !unidade?.podeNadar) return false;
    if (obterUnidadeEm && obterUnidadeEm(x, y)) return false;
    return true;
  }

  calcularCelulasMovimento(unidade, obterUnidadeEm) {
    return this.pathfinder.calcularCelulasAlcancaveis({
      origemX: unidade.x,
      origemY: unidade.y,
      alcance: unidade.movimentoRestante,
      podePassarFn: (nx, ny) => this.podeUnidadePassar(unidade, nx, ny, obterUnidadeEm)
    });
  }

  encontrarCaminhoMovimento(unidade, destinoX, destinoY, obterUnidadeEm) {
    return this.pathfinder.encontrarCaminho({
      origemX: unidade.x,
      origemY: unidade.y,
      destinoX,
      destinoY,
      maxPassos: unidade.movimentoRestante,
      podePassarFn: (nx, ny) => this.podeUnidadePassar(unidade, nx, ny, obterUnidadeEm)
    });
  }

  calcularCelulasAlcance(origem, alcance, permiteSelf = false) {
    const validas = [];
    const r = Math.max(0, Math.floor(alcance || 0));
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = origem.x + dx;
        const y = origem.y + dy;
        if (!this.estaDentro(x, y)) continue;
        const dist = Math.abs(dx) + Math.abs(dy);
        if ((r === 0 || permiteSelf) && dx === 0 && dy === 0) {
          validas.push({ x, y });
        } else if (dist > 0 && dist <= r) {
          validas.push({ x, y });
        }
      }
    }
    return validas;
  }

  obterAlvosNaArea(origem, alvoX, alvoY, padrao, unidadesVivas) {
    const inimigos = unidadesVivas.filter((u) => u.lado !== origem.lado && u.hpAtual > 0);

    if (padrao === 'ao_redor' || padrao === 'cone') {
      return inimigos.filter((u) => Math.abs(u.x - alvoX) <= 1 && Math.abs(u.y - alvoY) <= 1);
    }

    if (padrao === 'linha') {
      const dx = Math.sign(alvoX - origem.x);
      const dy = Math.sign(alvoY - origem.y);
      const pontos = [];
      for (let i = 1; i <= 5; i++) {
        pontos.push({ x: origem.x + dx * i, y: origem.y + dy * i });
      }
      return inimigos.filter((u) => pontos.some((p) => p.x === u.x && p.y === u.y));
    }

    const unico = inimigos.find((u) => u.x === alvoX && u.y === alvoY);
    return unico ? [unico] : [];
  }

  limparTemporarios() {
    this.terrenosTemporarios.clear();
  }
}
