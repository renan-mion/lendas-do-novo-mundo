import { TIPOS_TILE, INFO_TILES } from '../tiles/TileCatalog.js';

const TILES_AGUA = new Set([TIPOS_TILE.AGUA_PROFUNDA, TIPOS_TILE.AGUA_RASA]);
const TILES_PRAIA_AREIA = new Set([TIPOS_TILE.PRAIA, TIPOS_TILE.AREIA]);
const TILES_NAVEGAVEIS_NAVIO = new Set([
  TIPOS_TILE.AGUA_PROFUNDA,
  TIPOS_TILE.AGUA_RASA,
  TIPOS_TILE.PORTO
]);
const TILES_PISO_INTERIOR = new Set([
  TIPOS_TILE.PISO_MADEIRA,
  TIPOS_TILE.PORTA_INTERIOR,
  TIPOS_TILE.TERRA
]);

/**
 * Resolve propriedades geográficas de qualquer coordenada do mapa de forma
 * totalmente independente da renderização visual.
 * Fornece metadados confiáveis sobre terreno, navegabilidade a pé e por embarcação,
 * colisão, construção e áreas de interesse.
 */
export class TerrainGeographyResolver {
  ehDentroConstrucaoSolida(mapaDados, x, y) {
    for (const bld of mapaDados?.construcoesMultitile || []) {
      const dentroX = x >= bld.x && x < bld.x + (bld.larguraTiles || 1);
      const dentroY = y >= bld.y && y < bld.y + (bld.alturaTiles || 1);
      if (dentroX && dentroY) {
        const ehPorta = bld.porta && bld.porta.x === x && bld.porta.y === y;
        if (!ehPorta) return true;
      }
    }
    return false;
  }

  pertenceAreaInteresse(mapaDados, x, y) {
    for (const poi of mapaDados?.pontosInteresse || []) {
      if (Math.abs(poi.x - x) <= 1 && Math.abs(poi.y - y) <= 1) {
        return true;
      }
    }
    for (const ent of mapaDados?.entradas || []) {
      if (ent.coordOrigem && ent.coordOrigem.x === x && ent.coordOrigem.y === y) {
        return true;
      }
    }
    for (const bld of mapaDados?.construcoesMultitile || []) {
      if (
        x >= bld.x &&
        x < bld.x + (bld.larguraTiles || 1) &&
        y >= bld.y &&
        y < bld.y + (bld.alturaTiles || 1)
      ) {
        return true;
      }
    }
    return false;
  }

  analisarCelula(mapaDados, x, y) {
    const dentroDosLimites =
      Boolean(mapaDados) &&
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      x >= 0 &&
      y >= 0 &&
      x < mapaDados.largura &&
      y < mapaDados.altura;

    if (!dentroDosLimites) {
      return {
        x,
        y,
        dentroDosLimites: false,
        tipoTile: TIPOS_TILE.VAZIO,
        nomeTerreno: 'Fora dos Limites',
        categoria: 'fora_limites',
        ehAgua: false,
        ehAguaProfunda: false,
        ehAguaRasa: false,
        ehPraiaOuAreia: false,
        ehTerraSeca: false,
        ehDentroConstrucaoSolida: false,
        caminhavelAPe: false,
        navegavelEmbarcacao: false,
        permiteConstrucao: false,
        possuiColisao: true,
        pertenceAreaInteresse: false
      };
    }

    const tileTerreno = mapaDados.camadas?.terreno?.[y]?.[x] ?? TIPOS_TILE.VAZIO;
    const tileObj = mapaDados.camadas?.objetos?.[y]?.[x] ?? TIPOS_TILE.VAZIO;
    const colisaoMapa = mapaDados.camadas?.colisao?.[y]?.[x] === 1;
    const infoTerreno = INFO_TILES[tileTerreno] || INFO_TILES[TIPOS_TILE.VAZIO];
    const infoObj = tileObj !== TIPOS_TILE.VAZIO ? INFO_TILES[tileObj] : null;

    const ehAguaProfunda = tileTerreno === TIPOS_TILE.AGUA_PROFUNDA;
    const ehAguaRasa = tileTerreno === TIPOS_TILE.AGUA_RASA;
    const ehAgua = TILES_AGUA.has(tileTerreno);
    const ehPraiaOuAreia = TILES_PRAIA_AREIA.has(tileTerreno);
    const ehDentroConstrucaoSolida = this.ehDentroConstrucaoSolida(mapaDados, x, y);

    const possuiColisao =
      colisaoMapa ||
      ehAguaProfunda ||
      ehDentroConstrucaoSolida ||
      Boolean(infoTerreno?.solido) ||
      Boolean(infoObj?.solido);

    const ehTerraSeca = mapaDados.ehInterior
      ? TILES_PISO_INTERIOR.has(tileTerreno) && !possuiColisao
      : !ehAgua && tileTerreno !== TIPOS_TILE.VAZIO && !ehDentroConstrucaoSolida;

    const caminhavelAPe = !possuiColisao && !ehAgua && tileTerreno !== TIPOS_TILE.VAZIO;
    const navegavelEmbarcacao =
      !mapaDados.ehInterior &&
      (TILES_NAVEGAVEIS_NAVIO.has(tileTerreno) || tileObj === TIPOS_TILE.PORTO);

    const permiteConstrucao =
      !mapaDados.ehInterior &&
      ehTerraSeca &&
      !possuiColisao &&
      tileTerreno !== TIPOS_TILE.ESTRADA &&
      tileTerreno !== TIPOS_TILE.PONTE &&
      tileTerreno !== TIPOS_TILE.ESCADA &&
      tileObj === TIPOS_TILE.VAZIO;

    return {
      x,
      y,
      dentroDosLimites: true,
      tipoTile: tileTerreno,
      tipoObjeto: tileObj,
      nomeTerreno: infoTerreno?.nome || 'Desconhecido',
      categoria: infoTerreno?.categoria || 'desconhecido',
      ehAgua,
      ehAguaProfunda,
      ehAguaRasa,
      ehPraiaOuAreia,
      ehTerraSeca,
      ehDentroConstrucaoSolida,
      caminhavelAPe,
      navegavelEmbarcacao,
      permiteConstrucao,
      possuiColisao,
      pertenceAreaInteresse: this.pertenceAreaInteresse(mapaDados, x, y)
    };
  }

  gerarResumoGeografico(mapaDados) {
    let totalTiles = 0;
    let tilesAguaProfunda = 0;
    let tilesAguaRasa = 0;
    let tilesPraiaAreia = 0;
    let tilesTerraSeca = 0;
    let tilesCaminhaveisAPe = 0;

    for (let y = 0; y < (mapaDados?.altura || 0); y++) {
      for (let x = 0; x < (mapaDados?.largura || 0); x++) {
        totalTiles += 1;
        const cell = this.analisarCelula(mapaDados, x, y);
        if (cell.ehAguaProfunda) tilesAguaProfunda += 1;
        else if (cell.ehAguaRasa) tilesAguaRasa += 1;
        if (cell.ehPraiaOuAreia) tilesPraiaAreia += 1;
        if (cell.ehTerraSeca) tilesTerraSeca += 1;
        if (cell.caminhavelAPe) tilesCaminhaveisAPe += 1;
      }
    }

    const denom = Math.max(1, totalTiles);
    return {
      largura: mapaDados?.largura || 0,
      altura: mapaDados?.altura || 0,
      totalTiles,
      tilesAguaProfunda,
      tilesAguaRasa,
      tilesPraiaAreia,
      tilesTerraSeca,
      tilesCaminhaveisAPe,
      percentualTerraSeca: Number(((tilesTerraSeca / denom) * 100).toFixed(2)),
      percentualAguaProfunda: Number(((tilesAguaProfunda / denom) * 100).toFixed(2)),
      percentualCaminhavel: Number(((tilesCaminhaveisAPe / denom) * 100).toFixed(2))
    };
  }
}
