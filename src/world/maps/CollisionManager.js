/**
 * Gerencia verificação de colisão baseada na camada de colisão do mapa,
 * limites do mundo e ocupação dinâmica por NPCs ou entidades sólidas.
 */
export class CollisionManager {
  constructor(mapaDados) {
    this.mapa = mapaDados;
    this.ocupantesDinamicos = new Map();
  }

  registrarOcupante(id, tileX, tileY) {
    this.ocupantesDinamicos.set(id, { x: tileX, y: tileY });
  }

  removerOcupante(id) {
    this.ocupantesDinamicos.delete(id);
  }

  estaDentroDosLimites(tileX, tileY) {
    return (
      tileX >= 0 &&
      tileY >= 0 &&
      tileX < this.mapa.largura &&
      tileY < this.mapa.altura
    );
  }

  ehBloqueadoPorMapa(tileX, tileY) {
    if (!this.estaDentroDosLimites(tileX, tileY)) {
      return true;
    }
    return this.mapa.camadas.colisao[tileY][tileX] === 1;
  }

  ehBloqueadoPorEntidade(tileX, tileY, ignorarId = null) {
    for (const [id, pos] of this.ocupantesDinamicos.entries()) {
      if (id !== ignorarId && pos.x === tileX && pos.y === tileY) {
        return true;
      }
    }
    return false;
  }

  podeMoverPara(tileX, tileY, ignorarId = null) {
    if (this.ehBloqueadoPorMapa(tileX, tileY)) {
      return false;
    }
    if (this.ehBloqueadoPorEntidade(tileX, tileY, ignorarId)) {
      return false;
    }
    return true;
  }
}
