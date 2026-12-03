import { TIPOS_TILE } from '../tiles/TileCatalog.js';

/**
 * Perfis de escala consistentes por categoria (calibrados para pixel art HD top-down
 * em grid 32x32, preservando proporções originais sem deformação):
 * - Árvores broadleaf: ~72–94px de altura (2.3–2.9 tiles, imponência real sobre o personagem)
 * - Palmeiras costeiras: ~85–101px de altura
 * - Arbustos: ~22–40px
 * - Gramíneas / plantas rasteiras: ~14–28px
 * - Flores: ~16–28px
 * - Rochas: ~16–42px
 */
export const PERFIS_ESCALA_VEGETACAO = Object.freeze({
  arvores_primarias: { min: 0.36, max: 0.44, tipoSombra: 'arvore', camada: 'objetos_altos' },
  arvores_secundarias: { min: 0.36, max: 0.44, tipoSombra: 'arvore', camada: 'objetos_altos' },
  palmeiras: { min: 0.38, max: 0.45, tipoSombra: 'arvore', camada: 'objetos_altos' },
  arbustos: { min: 0.34, max: 0.42, tipoSombra: 'arbusto', camada: 'objetos_altos' },
  plantas_rasteiras: { min: 0.36, max: 0.44, tipoSombra: null, camada: 'objetos_baixos' },
  flores_soltas: { min: 0.40, max: 0.48, tipoSombra: null, camada: 'detalhes_terreno' },
  rochas: { min: 0.36, max: 0.44, tipoSombra: 'rocha', camada: 'objetos_altos' }
});

const GRUPOS_FLORA_COESOS = Object.freeze({
  arvores_primarias: ['tree_broadleaf_01', 'tree_broadleaf_02', 'tree_broadleaf_03'],
  arvores_borda: ['tree_round_medium_01', 'tree_round_small_01', 'sapling_01'],
  arvores_secas: ['tree_dead_01'],
  palmeiras: ['palm_tree_01'],
  arbustos_floresta: [
    'bush_leafy_01',
    'bush_leafy_02',
    'bush_leafy_03',
    'bush_leafy_04',
    'bush_leafy_05',
    'bush_leafy_large_01',
    'bush_dark_round_01',
    'bush_large_01',
    'bush_wide_01'
  ],
  arbustos_campo: [
    'bush_round_01',
    'bush_round_02',
    'bush_round_03',
    'bush_round_04',
    'bush_small_01',
    'bush_small_02'
  ],
  gramineas_campo: [
    'grass_tuft_01',
    'grass_tuft_02',
    'grass_tuft_03',
    'grass_tuft_04',
    'grass_tuft_pair_01',
    'grass_tuft_small_01',
    'plant_leafy_01',
    'plant_leafy_02',
    'plant_leafy_03'
  ],
  gramineas_costa: ['plant_tall_grass_01', 'grass_tall_01', 'grass_tall_02'],
  flores_quentes: ['flower_cream_yellow_01', 'flower_orange_bush_01', 'flower_orange_pair_01', 'flower_white_orange_01'],
  flores_rosadas: ['flower_pink_01', 'flower_pink_cluster_01', 'flower_pink_small_01', 'flower_red_01', 'flower_red_02'],
  rochas_grandes: ['rock_large_01', 'rock_large_02', 'rock_medium_mossy_01', 'rock_with_bush_01'],
  rochas_pequenas: ['rock_small_01', 'rock_small_02', 'rock_small_03', 'rock_small_mossy_01', 'rock_flat_01']
});

/**
 * Compositor de vegetação orgânica e continuidade ambiental (Etapa 23.2.1).
 *
 * Trata a vegetação como um ecossistema contínuo, e não como objetos soltos:
 * - 100% determinístico a partir de `(worldX, worldY, semente)` + `mapaDados` global
 *   (invariante entre fronteiras e ordem de carregamento de chunks).
 * - Nunca modifica `camadas.colisao`, portas, NPCs, POIs ou esconderijos de `AmbushSpotResolver`.
 * - Cria bosques com copas estruturais espaçadas por blue-noise (sem filas retas nem colisões visuais),
 *   bordas graduais com árvores menores e arbustos agrupados junto às árvores, clareiras naturais,
 *   canteiros coesos de flores, margens limpas ao longo dos caminhos e vegetação costeira na areia.
 */
export class OrganicVegetationComposer {
  constructor() {
    this.cacheContexto = new WeakMap();
  }

  hash(x, y, semente = 1, sal = 0) {
    let h =
      (Math.imul(x | 0, 374761393) +
        Math.imul(y | 0, 668265263) +
        Math.imul(semente | 0, 1442695041) +
        Math.imul(sal | 0, 2246822519)) |
      0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }

  ruidoSuave(x, y, semente = 1, escala = 10, sal = 17) {
    const sx = x / escala;
    const sy = y / escala;
    const ix = Math.floor(sx);
    const iy = Math.floor(sy);
    const fx = sx - ix;
    const fy = sy - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = this.hash(ix, iy, semente, sal);
    const b = this.hash(ix + 1, iy, semente, sal);
    const c = this.hash(ix, iy + 1, semente, sal);
    const d = this.hash(ix + 1, iy + 1, semente, sal);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  }

  fbm(x, y, semente, escala = 12, sal = 23) {
    const n1 = this.ruidoSuave(x, y, semente, escala, sal);
    const n2 = this.ruidoSuave(x, y, semente, escala * 0.5, sal + 31) * 0.5;
    return (n1 + n2) / 1.5;
  }

  escolherDaLista(lista, x, y, semente, sal) {
    if (!Array.isArray(lista) || lista.length === 0) return null;
    const idx = Math.floor(this.hash(x, y, semente, sal) * lista.length);
    return lista[idx];
  }

  /**
   * Pré-calcula áreas reservadas (construções, portas, entradas, NPCs, POIs, decorações
   * e elementos curados) em cache WeakMap para consulta O(1) consistente em qualquer chunk.
   */
  obterContextoMapa(mapaDados) {
    if (!mapaDados) return null;
    if (this.cacheContexto.has(mapaDados)) {
      return this.cacheContexto.get(mapaDados);
    }

    const largura = mapaDados.largura || 120;
    const altura = mapaDados.altura || 120;
    const bloqueioArvore = new Uint8Array(largura * altura); // 1 = sem árvores/arbustos grandes
    const bloqueioTotal = new Uint8Array(largura * altura);  // 1 = sem nenhum elemento decorativo

    const marcarDisco = (arr, cx, cy, raio) => {
      const rInt = Math.ceil(raio);
      for (let dy = -rInt; dy <= rInt; dy++) {
        for (let dx = -rInt; dx <= rInt; dx++) {
          const tx = Math.round(cx + dx);
          const ty = Math.round(cy + dy);
          if (tx < 0 || ty < 0 || tx >= largura || ty >= altura) continue;
          if (Math.hypot(dx, dy) <= raio) {
            arr[ty * largura + tx] = 1;
          }
        }
      }
    };

    // Construções multi-tile + margem de respiro e corredor livre na porta
    for (const bld of mapaDados.construcoesMultitile || []) {
      const x0 = bld.x;
      const y0 = bld.y;
      const bw = bld.larguraTiles || 2;
      const bh = bld.alturaTiles || 2;
      for (let py = y0 - 2; py <= y0 + bh + 1; py++) {
        for (let px = x0 - 2; px <= x0 + bw + 1; px++) {
          if (px < 0 || py < 0 || px >= largura || py >= altura) continue;
          bloqueioArvore[py * largura + px] = 1;
          if (px >= x0 - 1 && px <= x0 + bw && py >= y0 - 1 && py <= y0 + bh) {
            bloqueioTotal[py * largura + px] = 1;
          }
        }
      }
      if (bld.porta) {
        marcarDisco(bloqueioTotal, bld.porta.x, bld.porta.y, 1.8);
        marcarDisco(bloqueioArvore, bld.porta.x, bld.porta.y, 2.6);
      }
    }

    for (const ent of mapaDados.entradas || []) {
      if (ent.coordOrigem) {
        marcarDisco(bloqueioTotal, ent.coordOrigem.x, ent.coordOrigem.y, 1.8);
        marcarDisco(bloqueioArvore, ent.coordOrigem.x, ent.coordOrigem.y, 2.8);
      }
    }

    for (const poi of mapaDados.pontosInteresse || []) {
      marcarDisco(bloqueioTotal, poi.x, poi.y, 1.4);
      marcarDisco(bloqueioArvore, poi.x, poi.y, 2.2);
    }

    for (const npc of mapaDados.npcs || []) {
      marcarDisco(bloqueioTotal, npc.x, npc.y, 1.2);
      marcarDisco(bloqueioArvore, npc.x, npc.y, 2.0);
    }

    for (const dec of mapaDados.decoracoes || []) {
      marcarDisco(bloqueioTotal, dec.x, dec.y, 0.9);
      marcarDisco(bloqueioArvore, dec.x, dec.y, 1.5);
    }

    for (const pt of Object.values(mapaDados.pontosEntrada || {})) {
      if (pt && typeof pt.x === 'number' && typeof pt.y === 'number') {
        marcarDisco(bloqueioTotal, pt.x, pt.y, 1.6);
        marcarDisco(bloqueioArvore, pt.x, pt.y, 2.5);
      }
    }

    for (const el of mapaDados.composicaoVisual?.elementos || []) {
      marcarDisco(bloqueioTotal, el.x, el.y, 1.1);
      marcarDisco(bloqueioArvore, el.x, el.y, el.assetId === 'windmill_01' ? 3.2 : 1.8);
    }

    const centroVila = mapaDados.pontosEntrada?.padrao || {
      x: Math.floor(largura / 2),
      y: Math.floor(altura / 2)
    };

    const ctx = { largura, altura, bloqueioArvore, bloqueioTotal, centroVila };
    this.cacheContexto.set(mapaDados, ctx);
    return ctx;
  }

  calcularDistanciaCaminho(terreno, x, y, raioMax = 3) {
    let menor = raioMax + 1;
    for (let dy = -raioMax; dy <= raioMax; dy++) {
      for (let dx = -raioMax; dx <= raioMax; dx++) {
        const t = terreno?.[y + dy]?.[x + dx];
        if (t === TIPOS_TILE.ESTRADA || t === TIPOS_TILE.PONTE || t === TIPOS_TILE.ESCADA) {
          const d = Math.hypot(dx, dy);
          if (d < menor) menor = d;
        }
      }
    }
    return menor;
  }

  contarVizinhosTile(matriz, x, y, tipoTile, raio = 2) {
    let c = 0;
    for (let dy = -raio; dy <= raio; dy++) {
      for (let dx = -raio; dx <= raio; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (matriz?.[y + dy]?.[x + dx] === tipoTile) c += 1;
      }
    }
    return c;
  }

  /**
   * Espaçamento estilo blue-noise (máximo local determinístico na vizinhança de raio r):
   * evita fileiras retas e troncos empilhados em tiles adjacentes, funcionando de forma
   * idêntica em qualquer lado de uma fronteira de chunk.
   */
  ehMaximoLocal(x, y, semente, sal, raio = 1) {
    const meu = this.hash(x, y, semente, sal);
    for (let dy = -raio; dy <= raio; dy++) {
      for (let dx = -raio; dx <= raio; dx++) {
        if (dx === 0 && dy === 0) continue;
        const outro = this.hash(x + dx, y + dy, semente, sal);
        if (outro > meu || (outro === meu && (dy < 0 || (dy === 0 && dx < 0)))) {
          return false;
        }
      }
    }
    return true;
  }

  criarInstancia(assetId, perfilNome, x, y, semente, sal, extra = {}) {
    const perfil = PERFIS_ESCALA_VEGETACAO[perfilNome] || PERFIS_ESCALA_VEGETACAO.arbustos;
    const tEsc = this.hash(x, y, semente, sal + 11);
    const escala = Number((perfil.min + tEsc * (perfil.max - perfil.min)).toFixed(4));
    const flipX = this.hash(x, y, semente, sal + 19) > 0.5;
    const maxOffX = extra.maxOffX ?? (perfilNome.includes('arvore') || perfilNome === 'palmeiras' ? 5 : 6);
    const maxOffY = extra.maxOffY ?? (perfilNome.includes('arvore') || perfilNome === 'palmeiras' ? 4 : 5);
    const offsetX = Math.round((this.hash(x, y, semente, sal + 29) - 0.5) * maxOffX * 2);
    const offsetY = Math.round((this.hash(x, y, semente, sal + 37) - 0.5) * maxOffY * 2);

    return {
      assetId,
      escala,
      flipX,
      offsetX,
      offsetY,
      camada: extra.camada || perfil.camada,
      tipoSombra: extra.tipoSombra !== undefined ? extra.tipoSombra : perfil.tipoSombra,
      origemOrganica: extra.origemOrganica || perfilNome
    };
  }

  /**
   * Composição ecológica completa para a célula (x, y).
   * Retorna 0, 1 ou 2 instâncias visuais coerentes com terreno, vizinhança, densidade
   * da floresta, clareiras, caminhos e áreas reservadas.
   */
  comporCelula(mapaDados, x, y, semente = 1) {
    if (!mapaDados?.camadas?.terreno || mapaDados.ehInterior) return [];

    const { terreno, decoracao, objetosBaixos, objetos } = mapaDados.camadas;
    const t = terreno[y]?.[x];
    if (
      t === undefined ||
      t === TIPOS_TILE.VAZIO ||
      t === TIPOS_TILE.AGUA_PROFUNDA ||
      t === TIPOS_TILE.AGUA_RASA ||
      t === TIPOS_TILE.PONTE ||
      t === TIPOS_TILE.ESCADA ||
      t === TIPOS_TILE.ESTRADA
    ) {
      return [];
    }

    const ctx = this.obterContextoMapa(mapaDados);
    const idx = y * ctx.largura + x;
    const tileObj = objetos?.[y]?.[x] ?? TIPOS_TILE.VAZIO;
    const tileBaixo = objetosBaixos?.[y]?.[x] ?? TIPOS_TILE.VAZIO;
    const tileDecor = decoracao?.[y]?.[x] ?? TIPOS_TILE.VAZIO;

    const resultado = [];

    // 1. HONRAR SEMPRE OS ELEMENTOS LÓGICOS EXISTENTES (colisões de pedra, esconderijos de arbusto/árvore)
    if (tileObj === TIPOS_TILE.PEDRA) {
      const aid = this.escolherDaLista(GRUPOS_FLORA_COESOS.rochas_grandes, x, y, semente, 101);
      resultado.push(this.criarInstancia(aid, 'rochas', x, y, semente, 101, { maxOffX: 3, maxOffY: 2 }));
      return resultado;
    }

    if (tileObj === TIPOS_TILE.ARVORE) {
      const densViz = this.contarVizinhosTile(objetos, x, y, TIPOS_TILE.ARVORE, 2);
      const grupo = densViz >= 3 ? GRUPOS_FLORA_COESOS.arvores_primarias : GRUPOS_FLORA_COESOS.arvores_borda;
      const perfil = densViz >= 3 ? 'arvores_primarias' : 'arvores_secundarias';
      const aid = this.escolherDaLista(grupo, x, y, semente, 107);
      resultado.push(this.criarInstancia(aid, perfil, x, y, semente, 107));
      // Arbusto ou tufo junto à base de parte das árvores para criar continuidade com o solo
      if (this.hash(x, y, semente, 109) > 0.62) {
        const subId = this.escolherDaLista(GRUPOS_FLORA_COESOS.gramineas_campo, x, y, semente, 113);
        resultado.push(
          this.criarInstancia(subId, 'plantas_rasteiras', x, y, semente, 113, {
            camada: 'objetos_baixos',
            maxOffX: 8,
            maxOffY: 4
          })
        );
      }
      return resultado;
    }

    if (tileObj === TIPOS_TILE.PALMEIRA) {
      resultado.push(this.criarInstancia('palm_tree_01', 'palmeiras', x, y, semente, 127));
      return resultado;
    }

    if (tileObj === TIPOS_TILE.ARBUSTO) {
      const pertoArvore = this.contarVizinhosTile(objetos, x, y, TIPOS_TILE.ARVORE, 2) > 0;
      const listaArb = pertoArvore ? GRUPOS_FLORA_COESOS.arbustos_floresta : GRUPOS_FLORA_COESOS.arbustos_campo;
      const aid = this.escolherDaLista(listaArb, x, y, semente, 131);
      resultado.push(this.criarInstancia(aid, 'arbustos', x, y, semente, 131));
      return resultado;
    }

    // Se a célula está dentro de área reservada de construção/porta/NPC/POI/landmark, não poluir
    if (ctx.bloqueioTotal[idx] === 1) {
      return resultado;
    }

    const distCaminho = this.calcularDistanciaCaminho(terreno, x, y, 3);
    const distVila = Math.hypot(x - ctx.centroVila.x, y - ctx.centroVila.y);
    const ehGrama = t === TIPOS_TILE.GRAMA || t === TIPOS_TILE.GRAMA_VARIACAO;
    const ehAreia = t === TIPOS_TILE.AREIA;
    const ehPraia = t === TIPOS_TILE.PRAIA;
    const ehTerra = t === TIPOS_TILE.TERRA;

    // 2. CAMPOS COERENTES DE VEGETAÇÃO (floresta, clareira e canteiros de flores)
    const campoFloresta = this.fbm(x, y, semente, 11, 211);
    const campoClareira = this.fbm(x, y, semente, 8, 257);
    const campoFlores = this.fbm(x, y, semente, 6.5, 313);
    const arvoresProximas = this.contarVizinhosTile(objetos, x, y, TIPOS_TILE.ARVORE, 2);
    const pedrasProximas = this.contarVizinhosTile(objetos, x, y, TIPOS_TILE.PEDRA, 2);

    // 3. VEGETAÇÃO EM GRAMA (Bosques coesos, bordas graduais, arbustos agrupados, prados e flores)
    if (ehGrama) {
      const podeArvore = ctx.bloqueioArvore[idx] === 0 && distCaminho >= 2.2 && distVila >= 9.5;
      const indiceBosque = campoFloresta * 0.85 + Math.min(1, arvoresProximas / 3) * 0.45;
      const emClareira = campoClareira > 0.72;

      // 3a. Estrutura principal de floresta e bosquetes (espaçamento orgânico via blue-noise)
      if (podeArvore && !emClareira && indiceBosque > 0.48 && this.ehMaximoLocal(x, y, semente, 401, 1)) {
        const ehNucleo = indiceBosque > 0.60;
        const listaArv = ehNucleo
          ? GRUPOS_FLORA_COESOS.arvores_primarias
          : pedrasProximas > 0 && this.hash(x, y, semente, 409) < 0.18
          ? GRUPOS_FLORA_COESOS.arvores_secas
          : GRUPOS_FLORA_COESOS.arvores_borda;
        const perfilArv = ehNucleo ? 'arvores_primarias' : 'arvores_secundarias';
        const aid = this.escolherDaLista(listaArv, x, y, semente, 419);
        resultado.push(this.criarInstancia(aid, perfilArv, x, y, semente, 419));
        return resultado;
      }

      // 3b. Arbustos agrupados nas bordas das florestas e ao redor de árvores/pedras
      const podeArbusto = ctx.bloqueioArvore[idx] === 0 && distCaminho >= 1.6;
      if (
        podeArbusto &&
        (indiceBosque > 0.44 || arvoresProximas > 0 || pedrasProximas > 0) &&
        this.hash(x, y, semente, 431) > (arvoresProximas > 0 ? 0.76 : 0.87)
      ) {
        const listaArb = indiceBosque > 0.52 ? GRUPOS_FLORA_COESOS.arbustos_floresta : GRUPOS_FLORA_COESOS.arbustos_campo;
        const aid = this.escolherDaLista(listaArb, x, y, semente, 439);
        resultado.push(this.criarInstancia(aid, 'arbustos', x, y, semente, 439));
        return resultado;
      }

      // 3c. Pequenas rochas com musgo integradas perto de afloramentos rochosos
      if (pedrasProximas > 0 && distCaminho >= 1.5 && this.hash(x, y, semente, 449) > 0.72) {
        const aid = this.escolherDaLista(GRUPOS_FLORA_COESOS.rochas_pequenas, x, y, semente, 457);
        resultado.push(
          this.criarInstancia(aid, 'rochas', x, y, semente, 457, {
            camada: aid === 'rock_flat_01' ? 'detalhes_terreno' : 'objetos_baixos',
            tipoSombra: aid === 'rock_flat_01' ? null : 'rocha'
          })
        );
        return resultado;
      }

      // 3d. Canteiros naturais de flores (agrupados por campoFlores, com paleta coesa por patch)
      if (tileDecor === TIPOS_TILE.FLORES || (campoFlores > 0.69 && this.hash(x, y, semente, 463) > 0.56)) {
        const usaQuente = this.ruidoSuave(x, y, semente, 14, 467) > 0.5;
        const listaFl = usaQuente ? GRUPOS_FLORA_COESOS.flores_quentes : GRUPOS_FLORA_COESOS.flores_rosadas;
        const aid = this.escolherDaLista(listaFl, x, y, semente, 479);
        resultado.push(this.criarInstancia(aid, 'flores_soltas', x, y, semente, 479));
        return resultado;
      }

      // 3e. Gramíneas e plantas rasteiras dando textura viva a clareiras, campos e margens de caminhos
      const limiarTufo = distCaminho <= 1.5 ? 0.80 : emClareira ? 0.72 : 0.78;
      if (tileBaixo === TIPOS_TILE.PLANTAS || this.hash(x, y, semente, 487) > limiarTufo) {
        const aid = this.escolherDaLista(GRUPOS_FLORA_COESOS.gramineas_campo, x, y, semente, 491);
        resultado.push(this.criarInstancia(aid, 'plantas_rasteiras', x, y, semente, 491));
      }
      return resultado;
    }

    // 4. CLAREIRAS DE TERRA (vegetação esparsa nas bordas + pedrinhas)
    if (ehTerra) {
      if (distCaminho >= 1.5 && this.hash(x, y, semente, 503) > 0.88) {
        const aid = this.escolherDaLista(GRUPOS_FLORA_COESOS.rochas_pequenas, x, y, semente, 509);
        resultado.push(
          this.criarInstancia(aid, 'rochas', x, y, semente, 509, {
            camada: 'detalhes_terreno',
            tipoSombra: null
          })
        );
      } else if (tileBaixo === TIPOS_TILE.PLANTAS || this.hash(x, y, semente, 521) > 0.86) {
        const aid = this.escolherDaLista(GRUPOS_FLORA_COESOS.gramineas_campo, x, y, semente, 523);
        resultado.push(this.criarInstancia(aid, 'plantas_rasteiras', x, y, semente, 523));
      }
      return resultado;
    }

    // 5. AREIA E PRAIA (vegetação costeira coerente: palmeiras agrupadas, capim alto e pedras de praia)
    if (ehAreia || ehPraia) {
      const pertoAgua =
        this.contarVizinhosTile(terreno, x, y, TIPOS_TILE.AGUA_RASA, 1) > 0 ||
        this.contarVizinhosTile(terreno, x, y, TIPOS_TILE.AGUA_PROFUNDA, 1) > 0;

      // Palmeiras apenas em areia seca (nunca na linha molhada da água ou sobre caminhos)
      if (
        ehAreia &&
        !pertoAgua &&
        ctx.bloqueioArvore[idx] === 0 &&
        distCaminho >= 2.2 &&
        campoFloresta > 0.53 &&
        this.ehMaximoLocal(x, y, semente, 541, 2)
      ) {
        resultado.push(this.criarInstancia('palm_tree_01', 'palmeiras', x, y, semente, 547));
        return resultado;
      }

      if (ehAreia && !pertoAgua && (tileBaixo === TIPOS_TILE.PLANTAS || this.hash(x, y, semente, 557) > 0.88)) {
        const aid = this.escolherDaLista(GRUPOS_FLORA_COESOS.gramineas_costa, x, y, semente, 563);
        resultado.push(this.criarInstancia(aid, 'plantas_rasteiras', x, y, semente, 563));
        return resultado;
      }

      if (this.hash(x, y, semente, 571) > 0.94) {
        const aid = this.escolherDaLista(GRUPOS_FLORA_COESOS.rochas_pequenas, x, y, semente, 577);
        resultado.push(
          this.criarInstancia(aid, 'rochas', x, y, semente, 577, {
            camada: 'detalhes_terreno',
            tipoSombra: null
          })
        );
      }
    }

    return resultado;
  }
}
