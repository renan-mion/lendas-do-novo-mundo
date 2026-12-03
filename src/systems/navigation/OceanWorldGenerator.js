import { TILES_OCEANO } from '../../world/tiles/OceanTileCatalog.js';

/**
 * Gera o mundo marítimo de grande escala (210x130 tiles = 27.300 tiles por padrão)
 * fiel à geografia de One Piece:
 * - Quatro Blues extensos (East, North, West, South Blue)
 * - Red Line nas bordas e faixa central intransponível
 * - Calm Belt norte e sul
 * - Reverse Mountain conectando os quatro mares à Grand Line (Paraíso e Novo Mundo)
 * - Ilhas distantes entre si (12 a 35+ tiles de oceano aberto)
 * - Eventos marítimos espaçados (naufrágios, redemoinhos, navios mercantes, inimigos e criaturas).
 */
export class OceanWorldGenerator {
  constructor(opcoes = {}) {
    this.largura = opcoes.largura || 210;
    this.altura = opcoes.altura || 130;
    this.tamanhoTile = opcoes.tamanhoTile || 32;
  }

  gerar(dadosMundo, rng = Math.random) {
    const dim = dadosMundo?.dimensoesOceano || {};
    const largura = dim.largura || this.largura;
    const altura = dim.altura || this.altura;
    const tamanhoTile = dim.tamanhoTile || this.tamanhoTile;

    const redMin = dim.redLineCentralXMin ?? 102;
    const redMax = dim.redLineCentralXMax ?? 107;
    const calmNMin = dim.calmBeltNorteYMin ?? 50;
    const calmNMax = dim.calmBeltNorteYMax ?? 54;
    const calmSMin = dim.calmBeltSulYMin ?? 74;
    const calmSMax = dim.calmBeltSulYMax ?? 78;
    const revX = dim.reverseMountain?.x ?? 104;
    const revY = dim.reverseMountain?.y ?? 64;

    const matriz = [];

    for (let y = 0; y < altura; y++) {
      const linha = [];
      for (let x = 0; x < largura; x++) {
        // Bordas externas e Red Line Central
        if (x <= 3 || x >= largura - 4 || (x >= redMin && x <= redMax)) {
          if (x >= redMin && x <= redMax && y >= revY - 2 && y <= revY + 2) {
            linha.push(TILES_OCEANO.REVERSE_MOUNTAIN);
          } else {
            linha.push(TILES_OCEANO.RED_LINE);
          }
          continue;
        }

        // Calm Belt Norte e Sul
        if ((y >= calmNMin && y <= calmNMax) || (y >= calmSMin && y <= calmSMax)) {
          linha.push(TILES_OCEANO.CALM_BELT);
          continue;
        }

        // Distribuição espaçada de eventos em alto-mar (evita poluição excessiva em oceano gigante)
        const sorteio = rng();
        if (sorteio < 0.008) {
          linha.push(TILES_OCEANO.NAUFRAGIO);
        } else if (sorteio < 0.014) {
          linha.push(TILES_OCEANO.REDEMOINHO);
        } else if (sorteio < 0.021) {
          linha.push(TILES_OCEANO.NAVIO_INIMIGO);
        } else if (sorteio < 0.027) {
          linha.push(TILES_OCEANO.NAVIO_MERCANTE);
        } else if (sorteio < 0.032) {
          linha.push(TILES_OCEANO.CRIATURA_MARITIMA);
        } else {
          linha.push(TILES_OCEANO.MAR_ABERTO);
        }
      }
      matriz.push(linha);
    }

    // Canais navegáveis de acesso dos 4 Blues até a Reverse Mountain atravessando as entradas
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const rx = revX + dx;
        const ry = revY + dy;
        if (matriz[ry]?.[rx] !== undefined) {
          matriz[ry][rx] = TILES_OCEANO.REVERSE_MOUNTAIN;
        }
      }
    }
    // Passagens estreitas de aproximação a partir do East/North/West/South Blue para a Reverse Mountain
    for (let y = calmNMin - 1; y <= revY; y++) {
      if (matriz[y]?.[redMin - 1] !== undefined) matriz[y][redMin - 1] = TILES_OCEANO.REVERSE_MOUNTAIN;
      if (matriz[y]?.[redMax + 1] !== undefined) matriz[y][redMax + 1] = TILES_OCEANO.REVERSE_MOUNTAIN;
    }
    for (let y = revY; y <= calmSMax + 1; y++) {
      if (matriz[y]?.[redMin - 1] !== undefined) matriz[y][redMin - 1] = TILES_OCEANO.REVERSE_MOUNTAIN;
      if (matriz[y]?.[redMax + 1] !== undefined) matriz[y][redMax + 1] = TILES_OCEANO.REVERSE_MOUNTAIN;
    }

    const ilhasPorCoord = {};
    const ilhasPorId = {};
    (dadosMundo?.ilhas || []).forEach((ilha) => {
      if (matriz[ilha.y] && matriz[ilha.y][ilha.x] !== undefined) {
        // Garante que o entorno imediato da ilha (1 tile) seja mar aberto navegável
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const ny = ilha.y + dy;
            const nx = ilha.x + dx;
            if (matriz[ny]?.[nx] !== undefined && matriz[ny][nx] !== TILES_OCEANO.RED_LINE) {
              matriz[ny][nx] = TILES_OCEANO.MAR_ABERTO;
            }
          }
        }
        matriz[ilha.y][ilha.x] = TILES_OCEANO.ILHA_OCEANO;
        const copia = structuredClone(ilha);
        ilhasPorCoord[`${ilha.x},${ilha.y}`] = copia;
        ilhasPorId[ilha.id] = copia;
      }
    });

    return {
      nome: 'Grande Oceano de Lendas do Novo Mundo',
      largura,
      altura,
      tamanhoTile,
      limitesGeograficos: {
        redMin,
        redMax,
        calmNMin,
        calmNMax,
        calmSMin,
        calmSMax,
        reverseMountain: {
          x: revX,
          y: revY,
          saidaGrandLine: dim.reverseMountain?.saidaGrandLine || { x: 115, y: 64 }
        }
      },
      matriz,
      ilhasPorCoord,
      ilhasPorId
    };
  }
}
