import { TIPOS_TILE, INFO_TILES, MAPA_TIPO_POI_TILE } from '../tiles/TileCatalog.js';
import { IslandSizeResolver } from '../islands/IslandSizeResolver.js';
import { TerrainGeographyResolver } from './TerrainGeographyResolver.js';
import { SpawnValidator } from './SpawnValidator.js';
import { ProceduralAssetSelector } from './ProceduralAssetSelector.js';

/**
 * Constrói mapas de ilhas e regiões em grande escala (120x120 até 400x400+ tiles)
 * com:
 * - Ruído suave coerente (value noise / fBm) para terrenos orgânicos sem aparência quadriculada
 * - Florestas densas e coesas com bordas naturais, sub-bosque (arbustos/plantas) e clareiras
 * - Pedras agrupadas apenas em zonas rochosas/encostas (sem poluir caminhos e vilas)
 * - Regra de colisão fluida: apenas pedras, construções sólidas e água profunda bloqueiam
 * - Estradas amplas (2 tiles) conectando vila, pontos de interesse e acesso costeiro.
 */
export class IslandMapGenerator {
  constructor(
    sizeResolver = new IslandSizeResolver(),
    geographyResolver = new TerrainGeographyResolver(),
    spawnValidator = null,
    assetSelector = null
  ) {
    this.sizeResolver = sizeResolver;
    this.geographyResolver = geographyResolver;
    this.spawnValidator = spawnValidator || new SpawnValidator(this.geographyResolver);
    this.assetSelector = assetSelector || new ProceduralAssetSelector();
  }

  resolverDimensoes(configIlha = {}) {
    if (typeof configIlha.largura === 'number' && typeof configIlha.altura === 'number') {
      return { largura: configIlha.largura, altura: configIlha.altura };
    }
    const cat = configIlha.categoriaTamanho
      ? this.sizeResolver.obterCategoria(configIlha.categoriaTamanho)
      : this.sizeResolver.inferirCategoriaPorNivel(configIlha.nivel_recomendado || 1);

    return {
      largura: cat.larguraMapa || 120,
      altura: cat.alturaMapa || 120
    };
  }

  hash2D(ix, iy, semente) {
    const n = Math.sin(ix * 127.1 + iy * 311.7 + semente * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  ruidoSuave2D(x, y, semente) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;

    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);

    const a = this.hash2D(ix, iy, semente);
    const b = this.hash2D(ix + 1, iy, semente);
    const c = this.hash2D(ix, iy + 1, semente);
    const d = this.hash2D(ix + 1, iy + 1, semente);

    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  }

  fbm2D(x, y, semente, escala = 14) {
    const n1 = this.ruidoSuave2D(x / escala, y / escala, semente);
    const n2 = this.ruidoSuave2D(x / (escala * 0.5), y / (escala * 0.5), semente + 31) * 0.5;
    const n3 = this.ruidoSuave2D(x / (escala * 0.25), y / (escala * 0.25), semente + 67) * 0.25;
    return (n1 + n2 + n3) / 1.75;
  }

  construir(configIlha = {}) {
    const { largura, altura } = this.resolverDimensoes(configIlha);
    const tamanhoTile = configIlha.tamanhoTile || 32;
    const centroX = Math.floor(largura / 2);
    const centroY = Math.floor(altura / 2);
    const bioma = configIlha.bioma || 'tropical';

    const terreno = this.criarMatriz(largura, altura, TIPOS_TILE.GRAMA);
    const decoracao = this.criarMatriz(largura, altura, TIPOS_TILE.VAZIO);
    const objetosBaixos = this.criarMatriz(largura, altura, TIPOS_TILE.VAZIO);
    const objetos = this.criarMatriz(largura, altura, TIPOS_TILE.VAZIO);
    const primeiroPlano = this.criarMatriz(largura, altura, TIPOS_TILE.VAZIO);
    const colisao = this.criarMatriz(largura, altura, 0);

    const semente = (configIlha.nome || 'ilha')
      .split('')
      .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

    const raioBase = Math.min(largura, altura) * 0.46;
    const faixaAguaRasa = Math.max(2.0, raioBase * 0.07);
    const faixaPraia = Math.max(2.0, raioBase * 0.06);
    const faixaAreia = Math.max(2.8, raioBase * 0.08);
    const raioVilaSegura = Math.max(9, Math.min(13, Math.floor(raioBase * 0.22)));

    // Centros orgânicos de grandes bosques (norte-oeste, norte-leste e sudoeste)
    const bosques = [
      { cx: centroX - Math.floor(raioBase * 0.42), cy: centroY - Math.floor(raioBase * 0.44), r: raioBase * 0.34 },
      { cx: centroX + Math.floor(raioBase * 0.4), cy: centroY - Math.floor(raioBase * 0.42), r: raioBase * 0.32 },
      { cx: centroX - Math.floor(raioBase * 0.46), cy: centroY + Math.floor(raioBase * 0.34), r: raioBase * 0.28 }
    ];

    // Afloramento rochoso coeso na encosta nordeste / montanha (longe das estradas e vila)
    const zonaRochosa = {
      cx: centroX + Math.floor(raioBase * 0.32),
      cy: centroY - Math.floor(raioBase * 0.56),
      r: Math.max(6, raioBase * 0.16)
    };

    for (let y = 0; y < altura; y++) {
      for (let x = 0; x < largura; x++) {
        const naBordaExterna = x <= 1 || y <= 1 || x >= largura - 2 || y >= altura - 2;
        const dist = Math.hypot(x - centroX, y - centroY);

        // Costa orgânica usando ruído coerente
        const ruidaCosta = (this.fbm2D(x, y, semente, 18) - 0.5) * 11.0;
        const raioEfetivo = dist + ruidaCosta;

        if (naBordaExterna || raioEfetivo > raioBase) {
          terreno[y][x] = TIPOS_TILE.AGUA_PROFUNDA;
          colisao[y][x] = 1;
          continue;
        }
        if (raioEfetivo > raioBase - faixaAguaRasa) {
          terreno[y][x] = TIPOS_TILE.AGUA_RASA;
          continue;
        }
        if (raioEfetivo > raioBase - faixaAguaRasa - faixaPraia) {
          terreno[y][x] = TIPOS_TILE.PRAIA;
          continue;
        }
        if (raioEfetivo > raioBase - faixaAguaRasa - faixaPraia - faixaAreia) {
          terreno[y][x] = TIPOS_TILE.AREIA;
          const nAreia = this.fbm2D(x, y, semente + 91, 9);
          const dHash = this.hash2D(x, y, semente + 19);
          // Palmeiras agrupadas naturalmente nas dunas (não bloqueiam a exploração)
          if (bioma === 'tropical' && nAreia > 0.62 && dHash > 0.78 && Math.abs(x - centroX) > 4) {
            objetos[y][x] = TIPOS_TILE.PALMEIRA;
            colisao[y][x] = 0;
          } else if (nAreia > 0.55 && dHash < 0.12) {
            objetosBaixos[y][x] = TIPOS_TILE.PLANTAS;
          }
          continue;
        }

        // Terreno interior coeso (agrupamentos suaves de grama, variação e clareiras de terra)
        const nTerreno = this.fbm2D(x, y, semente + 13, 16);
        const nDetalhe = this.hash2D(x, y, semente + 57);

        if (nTerreno > 0.56) {
          terreno[y][x] = TIPOS_TILE.GRAMA_VARIACAO;
        } else if (nTerreno < 0.29 && dist > raioVilaSegura) {
          terreno[y][x] = TIPOS_TILE.TERRA;
        } else {
          terreno[y][x] = TIPOS_TILE.GRAMA;
        }

        // Flores em canteiros naturais suaves
        const nFlores = this.fbm2D(x, y, semente + 109, 10);
        if (nFlores > 0.68 && nDetalhe > 0.55 && dist < raioBase * 0.76) {
          decoracao[y][x] = TIPOS_TILE.FLORES;
        }

        // Fora da praça central da vila, distribui florestas coesas e zona rochosa contextual
        if (dist <= raioVilaSegura) {
          continue;
        }

        // 1. Afloramento rochoso coeso (único local com pedras sólidas naturais)
        const distRocha = Math.hypot(x - zonaRochosa.cx, y - zonaRochosa.cy);
        const nRocha = this.fbm2D(x, y, semente + 211, 7);
        if (distRocha < zonaRochosa.r && nRocha > 0.62 && nDetalhe > 0.58) {
          objetos[y][x] = TIPOS_TILE.PEDRA;
          colisao[y][x] = 1;
          continue;
        }

        // 2. Florestas coesas com bordas orgânicas e clareiras naturais (sem bloquear o personagem)
        let influenciaFloresta = 0;
        for (const bosque of bosques) {
          const dB = Math.hypot(x - bosque.cx, y - bosque.cy);
          if (dB < bosque.r) {
            influenciaFloresta = Math.max(influenciaFloresta, 1 - dB / bosque.r);
          }
        }

        const nFloresta = this.fbm2D(x, y, semente + 149, 12);
        const nClareira = this.fbm2D(x, y, semente + 307, 8);
        const densidade = influenciaFloresta * 0.72 + (nFloresta - 0.35) * 0.65;

        // Pequenas clareiras naturais onde nClareira > 0.74
        if (densidade > 0.42 && nClareira <= 0.74) {
          if (densidade > 0.56) {
            // Núcleo denso da floresta: árvores coesas
            if (nDetalhe > 0.32) {
              objetos[y][x] = TIPOS_TILE.ARVORE;
              colisao[y][x] = 0;
            } else if (nDetalhe < 0.14) {
              objetosBaixos[y][x] = TIPOS_TILE.PLANTAS;
            }
          } else {
            // Borda de transição suave entre floresta e campo: arbustos (esconderijos) e samambaias
            if (nDetalhe > 0.62) {
              objetos[y][x] = TIPOS_TILE.ARBUSTO;
              colisao[y][x] = 0;
            } else if (nDetalhe < 0.35) {
              objetosBaixos[y][x] = TIPOS_TILE.PLANTAS;
            }
          }
        }
      }
    }

    const pontosInteresse = this.normalizarPontosInteresse(configIlha, centroX, centroY, raioBase);
    const construcoesMultitile = Array.isArray(configIlha.construcoesMultitile)
      ? structuredClone(configIlha.construcoesMultitile)
      : [];
    const decoracoes = Array.isArray(configIlha.decoracoes)
      ? structuredClone(configIlha.decoracoes)
      : [];
    const entradas = this.normalizarEntradas(configIlha, pontosInteresse);

    this.aplicarEstradasEEstruturaVila(
      terreno,
      decoracao,
      objetosBaixos,
      objetos,
      colisao,
      pontosInteresse,
      construcoesMultitile,
      decoracoes,
      centroX,
      centroY,
      raioBase
    );

    const mapaEstruturado = {
      id: configIlha.id || 'ilha_origem',
      ehInterior: false,
      nome: configIlha.nome || 'Vila Foosha (Ilha Dawn)',
      mar: configIlha.mar || 'east_blue',
      bioma,
      nivelRecomendado: configIlha.nivel_recomendado || 1,
      largura,
      altura,
      tamanhoTile,
      tileset: configIlha.tileset || { chave: 'tileset_tropical_hd', larguraTile: 32, alturaTile: 32 },
      camadas: {
        terreno,
        decoracao,
        objetosBaixos,
        objetos,
        primeiroPlano,
        colisao
      },
      construcoesMultitile,
      decoracoes,
      tipoMapa: configIlha.tipoMapa || 'procedural',
      visualThemeId: configIlha.visualThemeId || null,
      composicaoVisual: configIlha.composicaoVisual
        ? structuredClone(configIlha.composicaoVisual)
        : null,
      objetosCenario: Array.isArray(configIlha.objetosCenario)
        ? structuredClone(configIlha.objetosCenario)
        : [],
      arquiteturaVisual: {
        versao: 2,
        tileBase: tamanhoTile,
        bioma,
        semente
      },
      entradas,
      pontosInteresse,
      pontosEntrada: configIlha.pontosEntrada
        ? structuredClone(configIlha.pontosEntrada)
        : { padrao: { x: centroX, y: centroY } },
      pontosSaida: configIlha.pontosSaida ? structuredClone(configIlha.pontosSaida) : [],
      npcs: Array.isArray(configIlha.npcs) ? structuredClone(configIlha.npcs) : []
    };

    for (const [chaveEntrada, coord] of Object.entries(mapaEstruturado.pontosEntrada)) {
      const seguro = this.spawnValidator.resolverSpawnSeguro(mapaEstruturado, coord);
      mapaEstruturado.pontosEntrada[chaveEntrada] = { x: seguro.x, y: seguro.y };
    }

    mapaEstruturado.geografia = this.geographyResolver.gerarResumoGeografico(mapaEstruturado);
    return mapaEstruturado;
  }

  criarMatriz(largura, altura, valorInicial) {
    return Array.from({ length: altura }, () => Array(largura).fill(valorInicial));
  }

  normalizarPontosInteresse(configIlha, centroX, centroY, raioBase = 48) {
    if (Array.isArray(configIlha.pontosInteresse) && configIlha.pontosInteresse.length > 0) {
      return structuredClone(configIlha.pontosInteresse);
    }

    const deslocVila = Math.max(5, Math.min(12, Math.floor(raioBase * 0.18)));
    const deslocPorto = Math.max(12, Math.floor(raioBase * 0.55));
    const deslocBosque = Math.max(14, Math.floor(raioBase * 0.52));

    return [
      {
        id: 'poi_taverna_padrao',
        tipo: 'taverna',
        nome: `Taverna Âncora de ${(configIlha.nome || 'Ilha').split('(')[0].trim()}`,
        x: centroX - deslocVila,
        y: centroY - 3,
        interacao: { tipo: 'edificio', subtipo: 'taverna', atividadeUnicaId: 'taverna_rumores', xpUnico: 30, custoDescanso: 500 }
      },
      {
        id: 'poi_dojo_padrao',
        tipo: 'dojo',
        nome: `Dojo Vento Cortante`,
        x: centroX + deslocVila,
        y: centroY - 3,
        interacao: { tipo: 'edificio', subtipo: 'dojo', atividadeUnicaId: 'dojo_treino', xpUnico: 45, custoEnergiaTreino: 15, recuperacaoMeditacao: 20 }
      },
      {
        id: 'poi_loja_padrao',
        tipo: 'loja',
        nome: `Empório Mercantil da Costa`,
        x: centroX - Math.max(3, Math.floor(deslocVila * 0.6)),
        y: centroY + 4,
        interacao: { tipo: 'loja', subtipo: 'loja' }
      },
      {
        id: 'poi_marinha_padrao',
        tipo: 'base_marinha',
        nome: 'Forte Costeiro da Marinha',
        x: centroX,
        y: centroY - deslocBosque,
        interacao: { tipo: 'edificio', subtipo: 'base_marinha', encontroPirata: 'patrulha_marinha', encontroMarinheiro: 'bando_pirata', suprimentosOficiais: 35 }
      },
      {
        id: 'poi_porto_padrao',
        tipo: 'porto',
        nome: `Cais de ${(configIlha.nome || 'Ilha').split('(')[0].trim()}`,
        x: centroX,
        y: centroY + deslocPorto,
        interacao: {
          tipo: 'porto',
          subtipo: 'porto',
          custoSuprimentos: 800,
          qtdSuprimentos: 40,
          destinoOceano:
            typeof configIlha.x === 'number' && typeof configIlha.y === 'number'
              ? { x: configIlha.x, y: configIlha.y }
              : null
        }
      },
      {
        id: 'poi_tesouro_oculto_leste',
        tipo: 'bau_tesouro',
        nome: 'Arca Oculta da Clareira Leste',
        x: centroX + deslocBosque,
        y: centroY + 2,
        interacao: { tipo: 'bau_tesouro', subtipo: 'bau_tesouro', recompensaBerries: 1200, recompensaItemId: 'carne_assada' }
      }
    ];
  }

  normalizarEntradas(configIlha, pontosInteresse) {
    if (Array.isArray(configIlha.entradas) && configIlha.entradas.length > 0) {
      return structuredClone(configIlha.entradas);
    }

    const mapaId = configIlha.id || 'ilha_origem';
    const entradasAuto = [];
    for (const poi of pontosInteresse) {
      if (['taverna', 'loja', 'casa', 'caverna', 'dojo', 'hospedaria'].includes(poi.tipo)) {
        entradasAuto.push({
          id: `ent_${mapaId}_${poi.id}`,
          mapaOrigem: mapaId,
          coordOrigem: { x: poi.x, y: poi.y },
          mapaDestino: `${mapaId}_int_${poi.id}`,
          tipoInterior: poi.tipo,
          nomeDestino: `Interior: ${poi.nome}`,
          coordDestino: { x: 8, y: 10 },
          rotulo: `Entrar em ${poi.nome}`,
          efeitoTransicao: 'fade'
        });
      }
    }
    return entradasAuto;
  }

  aplicarEstradasEEstruturaVila(
    terreno,
    decoracao,
    objetosBaixos,
    objetos,
    colisao,
    pontosInteresse,
    construcoesMultitile,
    decoracoes,
    centroX,
    centroY,
    raioBase = 48
  ) {
    // Praça central ampla da vila (sem obstáculos bloqueando a circulação)
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        this.limparCelulaParaCaminho(terreno, decoracao, objetosBaixos, objetos, colisao, centroX + dx, centroY + dy);
      }
    }

    // Estradas amplas (largura de 2 tiles) conectando centro da vila a todos os POIs e trilhas alternativas
    for (let i = 0; i < pontosInteresse.length; i++) {
      const poi = pontosInteresse[i];
      this.tracarTrilhaLarga(terreno, decoracao, objetosBaixos, objetos, colisao, centroX, centroY, poi.x, poi.y, 2);
      if (i > 0 && i % 2 === 0) {
        const anterior = pontosInteresse[i - 1];
        this.tracarTrilhaLarga(terreno, decoracao, objetosBaixos, objetos, colisao, anterior.x, anterior.y, poi.x, poi.y, 1);
      }
      // Garante área livre ao redor de cada ponto de interesse
      this.limparAreaAoRedor(objetos, colisao, poi.x, poi.y, 1);
      if (poi.tipo === 'caverna' && objetos[poi.y]?.[poi.x] !== undefined) {
        objetos[poi.y][poi.x] = TIPOS_TILE.ENTRADA_CAVERNA;
        colisao[poi.y][poi.x] = 0;
      }
    }

    // Trilha costeira larga ligando a vila à praia sul e à costa leste
    const praiaSulY = Math.min(terreno.length - 6, Math.floor(centroY + raioBase * 0.78));
    this.tracarTrilhaLarga(terreno, decoracao, objetosBaixos, objetos, colisao, centroX, centroY, centroX, praiaSulY, 2);

    if (terreno[centroY - 5]?.[centroX] !== undefined) {
      terreno[centroY - 5][centroX] = TIPOS_TILE.ESCADA;
    }
    if (terreno[centroY + 6]?.[centroX] !== undefined) {
      terreno[centroY + 6][centroX] = TIPOS_TILE.PONTE;
      terreno[centroY + 7][centroX] = TIPOS_TILE.PONTE;
    }

    // Construções multi-tile com perímetro externo livre de pedras/obstáculos e porta sempre aberta
    if (construcoesMultitile.length > 0) {
      for (const bld of construcoesMultitile) {
        // Limpa 1 tile ao redor da construção para circulação confortável
        for (let py = bld.y - 1; py <= bld.y + bld.alturaTiles; py++) {
          for (let px = bld.x - 1; px <= bld.x + bld.larguraTiles; px++) {
            if (colisao[py]?.[px] !== undefined && terreno[py][px] !== TIPOS_TILE.AGUA_PROFUNDA) {
              objetos[py][px] = TIPOS_TILE.VAZIO;
              colisao[py][px] = 0;
            }
          }
        }
        // Aplica colisão apenas às paredes da construção (exceto a porta)
        for (let by = 0; by < bld.alturaTiles; by++) {
          for (let bx = 0; bx < bld.larguraTiles; bx++) {
            const tx = bld.x + bx;
            const ty = bld.y + by;
            if (!colisao[ty] || colisao[ty][tx] === undefined) continue;
            decoracao[ty][tx] = TIPOS_TILE.VAZIO;
            objetosBaixos[ty][tx] = TIPOS_TILE.VAZIO;
            objetos[ty][tx] = TIPOS_TILE.VAZIO;

            const ehPorta = bld.porta && bld.porta.x === tx && bld.porta.y === ty;
            colisao[ty][tx] = ehPorta ? 0 : 1;
            if (ehPorta) {
              terreno[ty][tx] = TIPOS_TILE.ESTRADA;
            }
          }
        }
      }
    } else {
      for (const poi of pontosInteresse) {
        if (!objetos[poi.y] || objetos[poi.y][poi.x] === undefined) continue;
        const tilePoi = MAPA_TIPO_POI_TILE[poi.tipo] ?? TIPOS_TILE.TAVERNA;
        objetos[poi.y][poi.x] = tilePoi;
        colisao[poi.y][poi.x] = INFO_TILES[tilePoi]?.solido ? 1 : 0;
      }
    }

    for (const dec of decoracoes) {
      if (colisao[dec.y]?.[dec.x] !== undefined) {
        decoracao[dec.y][dec.x] = TIPOS_TILE.VAZIO;
        objetosBaixos[dec.y][dec.x] = TIPOS_TILE.VAZIO;
        objetos[dec.y][dec.x] = TIPOS_TILE.VAZIO;
        colisao[dec.y][dec.x] = dec.solido ? 1 : 0;
      }
    }
  }

  limparAreaAoRedor(objetos, colisao, cx, cy, raio = 1) {
    for (let dy = -raio; dy <= raio; dy++) {
      for (let dx = -raio; dx <= raio; dx++) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (objetos[ty]?.[tx] === TIPOS_TILE.PEDRA) {
          objetos[ty][tx] = TIPOS_TILE.VAZIO;
          colisao[ty][tx] = 0;
        }
      }
    }
  }

  limparCelulaParaCaminho(terreno, decoracao, objetosBaixos, objetos, colisao, x, y) {
    if (!terreno[y] || terreno[y][x] === undefined) return;
    if (terreno[y][x] === TIPOS_TILE.AGUA_PROFUNDA || terreno[y][x] === TIPOS_TILE.AGUA_RASA) {
      return;
    }
    terreno[y][x] = TIPOS_TILE.ESTRADA;
    decoracao[y][x] = TIPOS_TILE.VAZIO;
    objetosBaixos[y][x] = TIPOS_TILE.VAZIO;
    objetos[y][x] = TIPOS_TILE.VAZIO;
    colisao[y][x] = 0;
  }

  tracarTrilhaLarga(terreno, decoracao, objetosBaixos, objetos, colisao, x0, y0, x1, y1, larguraTrilha = 2) {
    let cx = x0;
    let cy = y0;

    const pintar = (tx, ty) => {
      this.limparCelulaParaCaminho(terreno, decoracao, objetosBaixos, objetos, colisao, tx, ty);
      if (larguraTrilha >= 2) {
        this.limparCelulaParaCaminho(terreno, decoracao, objetosBaixos, objetos, colisao, tx + 1, ty);
      }
    };

    while (cx !== x1) {
      pintar(cx, cy);
      cx += Math.sign(x1 - cx);
    }

    while (cy !== y1) {
      pintar(cx, cy);
      cy += Math.sign(y1 - cy);
    }
    pintar(x1, y1);
  }
}
