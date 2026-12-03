import { PathfinderAStar } from './PathfinderAStar.js';

export const TERRENOS_COMBATE = Object.freeze({
  CHAO: 0,
  OBSTACULO: 1,
  AGUA: 2,
  GELO: 3,
  SALA_OPE: 4,
  FUMACA: 5,
  CONVES: 6,
  PRANCHA: 7,
  MASTRO: 8,
  CANHAO: 9
});

export const TIPOS_ARENA_NAVAL = Object.freeze([
  'abordagem_naval',
  'fera_marinha',
  'conves_navio'
]);

/**
 * Representa o tabuleiro configurável do combate tático (grid 10x10 por padrão),
 * terrenos, layouts próprios de navios (Convés Único e Abordagem entre Dois Navios),
 * obstáculos, alteração ambiental e cálculo de células válidas.
 */
export class CombatBoard {
  constructor(largura = 10, altura = 10) {
    this.largura = largura;
    this.altura = altura;
    this.grid = [];
    this.tipoEncontro = 'patrulha_marinha';
    this.pathfinder = new PathfinderAStar();
  }

  ehTipoNaval(tipoEncontro = this.tipoEncontro) {
    return TIPOS_ARENA_NAVAL.includes(tipoEncontro);
  }

  gerarArena(tipoEncontro = 'patrulha_marinha', rng = Math.random) {
    this.tipoEncontro = tipoEncontro;
    this.grid = [];
    this.pathfinder = new PathfinderAStar();

    if (tipoEncontro === 'fera_marinha' || tipoEncontro === 'conves_navio') {
      return this.gerarArenaConvesUnico(rng);
    }
    if (tipoEncontro === 'abordagem_naval') {
      return this.gerarArenaAbordagemDoisNavios(rng);
    }

    for (let y = 0; y < this.altura; y++) {
      const linha = [];
      for (let x = 0; x < this.largura; x++) {
        if (y === this.altura - 1 || (x === this.largura - 1 && y >= 6)) {
          linha.push(TERRENOS_COMBATE.AGUA);
        } else if (rng() < 0.08 && x > 1 && x < this.largura - 2 && y > 1 && y < this.altura - 2) {
          linha.push(TERRENOS_COMBATE.OBSTACULO);
        } else {
          linha.push(TERRENOS_COMBATE.CHAO);
        }
      }
      this.grid.push(linha);
    }
    return this.grid;
  }

  /**
   * Arena de Convés Único: casco de navio afilado na proa (direita) e popa (esquerda),
   * cercado por mar aberto, com mastro central, canhões laterais e barris de carga.
   */
  gerarArenaConvesUnico(rng = Math.random) {
    for (let y = 0; y < this.altura; y++) {
      const linha = [];
      for (let x = 0; x < this.largura; x++) {
        const dentroPopa = x >= 1 && x <= 2 && y >= 2 && y <= 7;
        const dentroMeio = x >= 3 && x <= 6 && y >= 1 && y <= 8;
        const dentroProa = (x === 7 && y >= 2 && y <= 7) || (x === 8 && y >= 3 && y <= 6);

        if (dentroPopa || dentroMeio || dentroProa) {
          linha.push(TERRENOS_COMBATE.CONVES);
        } else {
          linha.push(TERRENOS_COMBATE.AGUA);
        }
      }
      this.grid.push(linha);
    }

    // Mastro central e canhões nas amuradas (sem bloquear as rotas centrais do jogador/inimigos)
    if (this.estaDentro(4, 4)) this.grid[4][4] = TERRENOS_COMBATE.MASTRO;
    for (const [cx, cy] of [[3, 1], [5, 1], [3, 8], [5, 8]]) {
      if (this.estaDentro(cx, cy)) this.grid[cy][cx] = TERRENOS_COMBATE.CANHAO;
    }

    // Barris/caixotes opcionais no convés
    const candidatosCaixa = [[3, 3], [5, 6], [6, 2], [4, 7]];
    for (const [bx, by] of candidatosCaixa) {
      if (this.estaDentro(bx, by) && rng() < 0.45) {
        this.grid[by][bx] = TERRENOS_COMBATE.OBSTACULO;
      }
    }
    return this.grid;
  }

  /**
   * Arena de Abordagem Naval: dois navios lado a lado (Navio do Jogador à esquerda,
   * Navio Inimigo à direita) ligados por pranchas de abordagem sobre o mar aberto.
   * Mantém rotas (2,5)->(4,5) e (6,4)->(9,4) livres para compatibilidade tática e knockback ao mar.
   */
  gerarArenaAbordagemDoisNavios(rng = Math.random) {
    for (let y = 0; y < this.altura; y++) {
      const linha = [];
      for (let x = 0; x < this.largura; x++) {
        const ehBordaAgua = x === 0 || x === this.largura - 1 || y === 0 || y === this.altura - 1;
        if (ehBordaAgua) {
          linha.push(TERRENOS_COMBATE.AGUA);
          continue;
        }
        const navioJogador = x >= 1 && x <= 3;
        const navioInimigo = x >= 6 && x <= 8;
        const pranchaAbordagem = (x === 4 || x === 5) && (y === 4 || y === 5 || y === 7);

        if (navioJogador || navioInimigo) {
          linha.push(TERRENOS_COMBATE.CONVES);
        } else if (pranchaAbordagem) {
          linha.push(TERRENOS_COMBATE.PRANCHA);
        } else {
          linha.push(TERRENOS_COMBATE.AGUA);
        }
      }
      this.grid.push(linha);
    }

    // Mastros e canhões nas extremidades dos dois navios (nunca nas linhas de combate y=4..6)
    if (this.estaDentro(2, 2)) this.grid[2][2] = TERRENOS_COMBATE.MASTRO;
    if (this.estaDentro(7, 2)) this.grid[2][7] = TERRENOS_COMBATE.MASTRO;
    for (const [cx, cy] of [[1, 1], [1, 8], [8, 1], [8, 8]]) {
      if (this.estaDentro(cx, cy)) this.grid[cy][cx] = TERRENOS_COMBATE.CANHAO;
    }

    // Um caixote opcional em área segura
    if (this.estaDentro(3, 2) && rng() < 0.5) this.grid[2][3] = TERRENOS_COMBATE.OBSTACULO;
    if (this.estaDentro(6, 7) && rng() < 0.5) this.grid[7][6] = TERRENOS_COMBATE.OBSTACULO;

    return this.grid;
  }

  estaDentro(x, y) {
    return x >= 0 && y >= 0 && x < this.largura && y < this.altura;
  }

  obterTerreno(x, y) {
    if (!this.estaDentro(x, y)) return null;
    return this.grid[y][x];
  }

  ehBloqueioSolido(terreno) {
    return (
      terreno === TERRENOS_COMBATE.OBSTACULO ||
      terreno === TERRENOS_COMBATE.MASTRO ||
      terreno === TERRENOS_COMBATE.CANHAO
    );
  }

  alterarTerrenoArea(centroX, centroY, raio, novoTerreno) {
    const alteradas = [];
    for (let dy = -raio; dy <= raio; dy++) {
      for (let dx = -raio; dx <= raio; dx++) {
        const tx = centroX + dx;
        const ty = centroY + dy;
        if (this.estaDentro(tx, ty) && !this.ehBloqueioSolido(this.grid[ty][tx])) {
          this.grid[ty][tx] = novoTerreno;
          alteradas.push({ x: tx, y: ty, terreno: novoTerreno });
        }
      }
    }
    return alteradas;
  }

  podeUnidadePassar(unidade, x, y, obterUnidadeEm) {
    if (!this.estaDentro(x, y)) return false;
    if (obterUnidadeEm && obterUnidadeEm(x, y)) return false;
    const terreno = this.grid[y][x];
    if (this.ehBloqueioSolido(terreno)) return false;
    if (terreno === TERRENOS_COMBATE.AGUA && unidade.usuarioAkuma) return false;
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
    for (let y = 0; y < this.altura; y++) {
      for (let x = 0; x < this.largura; x++) {
        const dist = Math.abs(x - origem.x) + Math.abs(y - origem.y);
        if ((alcance === 0 || permiteSelf) && x === origem.x && y === origem.y) {
          validas.push({ x, y });
        } else if (dist > 0 && dist <= alcance) {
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
}
