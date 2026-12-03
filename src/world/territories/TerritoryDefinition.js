/**
 * Representa a definição estrutural de uma região/território dentro de uma ilha,
 * vinculada a áreas de tiles do mapa (compatível com chunks e mapas grandes).
 */
export class TerritoryDefinition {
  constructor(dados, ilhaId) {
    if (!dados?.id || !dados?.nome) {
      throw new Error('TerritoryDefinition requer id e nome.');
    }
    this.id = dados.id;
    this.ilhaId = ilhaId;
    this.nome = dados.nome;
    this.tipo = dados.tipo || 'vila';
    this.areaTiles = structuredClone(dados.areaTiles || { xMin: 0, yMin: 0, xMax: 27, yMax: 27 });
    this.faccaoControladoraInicial = dados.faccaoControladora || 'neutra';
    this.miniChefeId = dados.miniChefeId || null;
    this.gruposInimigos = structuredClone(dados.gruposInimigos || []);
    this.npcs = structuredClone(dados.npcs || []);
    this.missoes = structuredClone(dados.missoes || []);
    this.pontosInteresse = structuredClone(dados.pontosInteresse || []);
    this.estruturasControladas = structuredClone(dados.estruturasControladas || []);
  }

  contemCoordenada(tileX, tileY) {
    const a = this.areaTiles;
    return tileX >= a.xMin && tileX <= a.xMax && tileY >= a.yMin && tileY <= a.yMax;
  }
}
