import tropicalFooshaTheme from '../../data/world/visual_themes/tropical_foosha_theme.json';
import { TIPOS_TILE } from '../tiles/TileCatalog.js';

const MAPA_TILE_PARA_CHAVE_TERRENO = Object.freeze({
  [TIPOS_TILE.GRAMA]: 'grama',
  [TIPOS_TILE.GRAMA_VARIACAO]: 'grama_variacao',
  [TIPOS_TILE.FLORES]: 'flores',
  [TIPOS_TILE.TERRA]: 'terra',
  [TIPOS_TILE.ESTRADA]: 'estrada',
  [TIPOS_TILE.AREIA]: 'areia',
  [TIPOS_TILE.PRAIA]: 'praia',
  [TIPOS_TILE.AGUA_RASA]: 'agua_rasa',
  [TIPOS_TILE.AGUA_PROFUNDA]: 'agua_profunda'
});

const MAPA_TILE_PARA_GRUPO_ORGANICO = Object.freeze({
  [TIPOS_TILE.ARVORE]: { grupo: 'arvores_floresta', camada: 'objetos_altos' },
  [TIPOS_TILE.PALMEIRA]: { grupo: 'palmeiras_costa', camada: 'objetos_altos' },
  [TIPOS_TILE.ARBUSTO]: { grupo: 'arbustos', camada: 'objetos_baixos' },
  [TIPOS_TILE.PLANTAS]: { grupo: 'plantas_rasteiras', camada: 'objetos_baixos' },
  [TIPOS_TILE.FLORES]: { grupo: 'flores_soltas', camada: 'detalhes_terreno' },
  [TIPOS_TILE.PEDRA]: { grupo: 'rochas', camada: 'objetos_altos' }
});

/**
 * Resolvedor de perfis visuais de mapas (Etapas 23.1 & 23.2).
 *
 * Separa completamente os dados lógicos do mapa (colisão, entradas, POIs, NPCs, regiões)
 * da camada visual de assets PNG definitivos:
 * - Seleção determinística e espacialmente coerente (clusters orgânicos, sem aparência quadriculada)
 * - Recorte interno (inset) para eliminar emendas e bordas arredondadas dos tiles ~120x120 no grid 32x32
 * - Transições orgânicas entre grama, terra, areia e água com base na vizinhança
 * - Resolução de árvores, palmeiras, arbustos, flores, rochas, construções e decorações curadas.
 */
export class MapVisualProfileResolver {
  constructor(assetRegistry = null, temasCustom = {}) {
    this.assetRegistry = assetRegistry;
    this.temas = new Map();
    this.registrarTema(tropicalFooshaTheme);

    for (const tema of Object.values(temasCustom || {})) {
      if (tema?.id) this.registrarTema(tema);
    }
  }

  registrarTema(tema) {
    if (!tema?.id) return false;
    this.temas.set(tema.id, structuredClone(tema));
    return true;
  }

  obterTema(temaId) {
    const t = this.temas.get(temaId);
    return t ? structuredClone(t) : null;
  }

  /**
   * Retorna o tema visual ativo para um mapa exterior.
   * Interiores (ehInterior === true) NUNCA recebem o tema exterior.
   */
  obterTemaParaMapa(mapaDados) {
    if (!mapaDados || mapaDados.ehInterior || !mapaDados.visualThemeId) return null;
    return this.temas.get(mapaDados.visualThemeId) || null;
  }

  listarTemas() {
    return [...this.temas.values()].map((t) => structuredClone(t));
  }

  hashDeterministico(x, y, semente = 1, sal = 0) {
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

  ruidoSuave(x, y, semente = 1, escala = 5, sal = 13) {
    const sx = x / escala;
    const sy = y / escala;
    const ix = Math.floor(sx);
    const iy = Math.floor(sy);
    const fx = sx - ix;
    const fy = sy - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = this.hashDeterministico(ix, iy, semente, sal);
    const b = this.hashDeterministico(ix + 1, iy, semente, sal);
    const c = this.hashDeterministico(ix, iy + 1, semente, sal);
    const d = this.hashDeterministico(ix + 1, iy + 1, semente, sal);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  }

  escolherPonderado(lista, x, y, semente = 1, sal = 17, usarCluster = false) {
    if (!Array.isArray(lista) || lista.length === 0) return null;
    const soma = lista.reduce((acc, item) => acc + (item.peso || 1), 0);
    const val = usarCluster
      ? this.ruidoSuave(x, y, semente, 4.5, sal) * 0.65 + this.hashDeterministico(x, y, semente, sal + 7) * 0.35
      : this.hashDeterministico(x, y, semente, sal);
    let cursor = Math.min(0.9999, Math.max(0, val)) * soma;
    for (const item of lista) {
      cursor -= item.peso || 1;
      if (cursor <= 0) return item;
    }
    return lista[0];
  }

  listarAssetIdsDoTema(temaId) {
    const tema = this.temas.get(temaId);
    if (!tema) return [];
    const ids = new Set();

    const coletarLista = (arr) => {
      for (const el of arr || []) {
        if (typeof el === 'string') ids.add(el);
        else if (el?.assetId) ids.add(el.assetId);
      }
    };

    for (const lista of Object.values(tema.terrenos || {})) coletarLista(lista);
    for (const lista of Object.values(tema.transicoes || {})) coletarLista(lista);
    for (const lista of Object.values(tema.vegetacao || {})) coletarLista(lista);
    coletarLista(tema.rochas || []);
    for (const bld of Object.values(tema.construcoes || {})) {
      if (bld?.assetId) ids.add(bld.assetId);
    }
    for (const val of Object.values(tema.nautico || {})) {
      if (typeof val === 'string') ids.add(val);
    }
    for (const lista of Object.values(tema.objetosVila || {})) coletarLista(lista);

    return [...ids].sort();
  }

  listarAssetIdsParaMapa(mapaDados) {
    const tema = this.obterTemaParaMapa(mapaDados);
    if (!tema) return [];
    const ids = new Set(this.listarAssetIdsDoTema(tema.id));

    const comp = mapaDados.composicaoVisual;
    if (comp) {
      for (const cfg of Object.values(comp.construcoes || {})) {
        if (cfg?.assetId) ids.add(cfg.assetId);
      }
      for (const lista of Object.values(comp.decoracoesPorChave || {})) {
        for (const aid of lista || []) ids.add(aid);
      }
      for (const el of comp.elementos || []) {
        if (el?.assetId) ids.add(el.assetId);
      }
    }
    return [...ids].sort();
  }

  validarTemaComRegistry(temaId, registry = this.assetRegistry) {
    const ids = this.listarAssetIdsDoTema(temaId);
    if (!registry) {
      return { valido: false, totalReferenciados: ids.length, ausentes: ids, naoDefinitivos: [] };
    }
    const ausentes = [];
    const naoDefinitivos = [];

    for (const id of ids) {
      const reg = registry.obter(id);
      if (!reg) {
        ausentes.push(id);
      } else if (reg.statusArte !== 'definitivo') {
        naoDefinitivos.push({ id, statusArte: reg.statusArte });
      }
    }

    return {
      valido: ausentes.length === 0 && naoDefinitivos.length === 0,
      totalReferenciados: ids.length,
      ausentes,
      naoDefinitivos
    };
  }

  calcularDimensoesNaGrade(metadadosAsset, opcoes = {}) {
    const tamTile = opcoes.tamanhoTile || 32;
    const w = metadadosAsset?.dimensoes?.largura || tamTile;
    const h = metadadosAsset?.dimensoes?.altura || tamTile;
    const pad = metadadosAsset?.padding ?? 0;
    const tipoAsset = metadadosAsset?.tipoAsset || 'object';

    if (tipoAsset === 'tile_repeatable') {
      const utilW = Math.max(1, w - pad * 2);
      const utilH = Math.max(1, h - pad * 2);
      const fatorW = tamTile / utilW;
      const fatorH = tamTile / utilH;
      return {
        displayWidth: Math.ceil(w * fatorW),
        displayHeight: Math.ceil(h * fatorH),
        escalaX: Number(fatorW.toFixed(4)),
        escalaY: Number(fatorH.toFixed(4))
      };
    }

    const escalaBase =
      opcoes.escalaExplicita ??
      metadadosAsset?.escalaGridBase32 ??
      opcoes.escalaPadraoTema ??
      metadadosAsset?.escala ??
      1;
    const multVariacao = opcoes.multiplicadorVariacao ?? 1;
    const escalaFinal = escalaBase * multVariacao;

    return {
      displayWidth: Math.max(8, Math.round(w * escalaFinal)),
      displayHeight: Math.max(8, Math.round(h * escalaFinal)),
      escalaX: Number(escalaFinal.toFixed(4)),
      escalaY: Number(escalaFinal.toFixed(4))
    };
  }

  /**
   * Calcula recorte interno (inset de 8px para remover 4px de margem transparente + 4px de canto
   * arredondado do atlas) e escala contínua com 1px de segurança para eliminar emendas entre tiles.
   */
  calcularCropEScalaTerreno(metadadosAsset, tamanhoTile = 32) {
    const w = metadadosAsset?.dimensoes?.largura || 120;
    const h = metadadosAsset?.dimensoes?.altura || 120;
    const pad = metadadosAsset?.padding ?? 4;
    const insetX = Math.min(Math.floor(w * 0.14), pad + 4);
    const insetY = Math.min(Math.floor(h * 0.14), pad + 4);
    const cropW = Math.max(16, w - insetX * 2);
    const cropH = Math.max(16, h - insetY * 2);
    const escalaX = (tamanhoTile + 1) / cropW;
    const escalaY = (tamanhoTile + 1) / cropH;

    return {
      cropX: insetX,
      cropY: insetY,
      cropW,
      cropH,
      escalaX: Number(escalaX.toFixed(4)),
      escalaY: Number(escalaY.toFixed(4))
    };
  }

  estaEmZonaPracaPedra(x, y, zonas = []) {
    for (const z of zonas || []) {
      if (x >= z.xMin && x <= z.xMax && y >= z.yMin && y <= z.yMax) {
        return true;
      }
    }
    return false;
  }

  resolverTerrenoTile(temaId, tipoTile, x, y, semente = 1, opcoes = {}) {
    const tema = this.temas.get(temaId);
    if (!tema) return null;
    const chave = MAPA_TILE_PARA_CHAVE_TERRENO[tipoTile];
    if (!chave) return null;

    let lista = tema.terrenos?.[chave];
    if (tipoTile === TIPOS_TILE.ESTRADA && Array.isArray(opcoes.zonasPracaPedra) && opcoes.zonasPracaPedra.length > 0) {
      const naPraca = this.estaEmZonaPracaPedra(x, y, opcoes.zonasPracaPedra);
      if (naPraca) {
        lista = [{ assetId: 'stone_cobble_01', peso: 90 }, { assetId: 'dirt_plain_01', peso: 10 }];
      } else {
        lista = [{ assetId: 'dirt_plain_01', peso: 86 }, { assetId: 'stone_cobble_01', peso: 14 }];
      }
    }

    const escolhido = this.escolherPonderado(lista, x, y, semente, 19, true);
    if (!escolhido) return null;

    const permiteFlipY = ['grama', 'grama_variacao', 'areia', 'praia', 'terra', 'agua_rasa', 'agua_profunda'].includes(chave);
    return {
      assetId: escolhido.assetId,
      chaveTerreno: chave,
      flipX: this.hashDeterministico(x, y, semente, 41) > 0.5,
      flipY: permiteFlipY && this.hashDeterministico(x, y, semente, 47) > 0.5
    };
  }

  resolverTransicaoVizinhos(temaId, matrizTerreno, x, y, semente = 1) {
    const tema = this.temas.get(temaId);
    if (!tema || !Array.isArray(matrizTerreno)) return null;

    const atual = matrizTerreno[y]?.[x];
    if (atual === undefined) return null;

    const norte = matrizTerreno[y - 1]?.[x];
    const sul = matrizTerreno[y + 1]?.[x];
    const oeste = matrizTerreno[y]?.[x - 1];
    const leste = matrizTerreno[y]?.[x + 1];
    const vizinhos = [norte, sul, oeste, leste];

    const ehGrama = atual === TIPOS_TILE.GRAMA || atual === TIPOS_TILE.GRAMA_VARIACAO;
    const ehAreiaOuPraia = atual === TIPOS_TILE.AREIA || atual === TIPOS_TILE.PRAIA;

    let chaveTrans = null;
    if (ehGrama && vizinhos.some((v) => v === TIPOS_TILE.AREIA || v === TIPOS_TILE.PRAIA)) {
      chaveTrans = 'grama_para_areia';
    } else if (ehGrama && vizinhos.some((v) => v === TIPOS_TILE.TERRA || v === TIPOS_TILE.ESTRADA)) {
      chaveTrans = 'grama_para_terra';
    } else if (ehAreiaOuPraia && vizinhos.some((v) => v === TIPOS_TILE.AGUA_RASA || v === TIPOS_TILE.AGUA_PROFUNDA)) {
      chaveTrans = 'areia_para_agua';
    }

    if (!chaveTrans) return null;

    let lista = tema.transicoes?.[chaveTrans] || [];
    if (chaveTrans === 'areia_para_agua') {
      const aguaHorizontal =
        leste === TIPOS_TILE.AGUA_RASA ||
        leste === TIPOS_TILE.AGUA_PROFUNDA ||
        oeste === TIPOS_TILE.AGUA_RASA ||
        oeste === TIPOS_TILE.AGUA_PROFUNDA;
      if (aguaHorizontal && y % 3 === 0) {
        lista = [
          { assetId: 'transition_sand_water_shore_01', peso: 40 },
          { assetId: 'water_shore_strip_01', peso: 20 },
          { assetId: 'water_shore_strip_02', peso: 20 },
          { assetId: 'water_shore_strip_03', peso: 20 }
        ];
      } else {
        lista = [{ assetId: 'water_wave_edge_01', peso: 100 }];
      }
    }

    const escolhido = this.escolherPonderado(lista, x, y, semente, 53);
    if (!escolhido) return null;

    return {
      assetId: escolhido.assetId,
      tipoTransicao: chaveTrans,
      flipX: oeste === TIPOS_TILE.AGUA_RASA || oeste === TIPOS_TILE.AGUA_PROFUNDA
        ? true
        : this.hashDeterministico(x, y, semente, 61) > 0.5,
      alpha: chaveTrans === 'areia_para_agua' ? 0.92 : 0.85
    };
  }

  resolverObjetoTile(temaId, tipoTile, x, y, semente = 1) {
    const info = MAPA_TILE_PARA_GRUPO_ORGANICO[tipoTile];
    if (!info) return null;
    const elem = this.resolverElementoOrganico(temaId, info.grupo, x, y, semente);
    if (!elem) return null;
    return {
      ...elem,
      camada: elem.assetId === 'rock_flat_01' ? 'objetos_baixos' : info.camada
    };
  }

  resolverElementoOrganico(temaId, grupo, x, y, semente = 1) {
    const tema = this.temas.get(temaId);
    if (!tema) return null;

    const lista = grupo === 'rochas' ? tema.rochas : tema.vegetacao?.[grupo];
    const escolhido = this.escolherPonderado(lista, x, y, semente, 79);
    if (!escolhido) return null;

    let multEscala = 1;
    if (Array.isArray(escolhido.variacaoEscala) && escolhido.variacaoEscala.length === 2) {
      const [minE, maxE] = escolhido.variacaoEscala;
      multEscala = Number((minE + this.hashDeterministico(x, y, semente, 83) * (maxE - minE)).toFixed(3));
    }

    const flipX = Boolean(escolhido.permiteEspelhar && this.hashDeterministico(x, y, semente, 89) > 0.5);
    const offsetX = Math.round((this.hashDeterministico(x, y, semente, 97) - 0.5) * 8);
    const offsetY = Math.round((this.hashDeterministico(x, y, semente, 101) - 0.5) * 6);

    return {
      assetId: escolhido.assetId,
      grupo,
      escalaMultiplicador: multEscala,
      escalaEfetiva: Number(((tema.escalaGridBase32 ?? 0.286) * multEscala).toFixed(4)),
      flipX,
      offsetX,
      offsetY
    };
  }

  resolverConstrucaoVisual(mapaDados, bld) {
    if (!mapaDados || mapaDados.ehInterior || !bld?.id) return null;
    const cfg = mapaDados.composicaoVisual?.construcoes?.[bld.id];
    if (!cfg?.assetId) return null;
    return structuredClone(cfg);
  }

  resolverDecoracaoVisual(mapaDados, dec, semente = 1) {
    if (!mapaDados || mapaDados.ehInterior || !dec?.chave) return null;
    const lista = mapaDados.composicaoVisual?.decoracoesPorChave?.[dec.chave];
    if (!Array.isArray(lista) || lista.length === 0) return null;
    const idx = Math.floor(this.hashDeterministico(dec.x || 0, dec.y || 0, semente, 131) * lista.length);
    return {
      assetId: lista[idx],
      escala: mapaDados.composicaoVisual?.escalaDecoracoes ?? 0.31
    };
  }
}
