/**
 * Avalia patrulhas próximas ao jogador no mapa marítimo.
 */
export class PatrolDetectionService {
  constructor(routeResolver) {
    this.routeResolver = routeResolver;
  }

  listarPatrulhasNoAlcance(patrulhasAtivas = [], posicaoJogador, margemExtra = 2) {
    return patrulhasAtivas
      .filter((p) => !p.derrotada)
      .map((patrulha) => {
        const distancia = this.routeResolver.calcularDistancia(patrulha.posicao, posicaoJogador);
        return {
          patrulha,
          distancia: Number(distancia.toFixed(2)),
          dentroAlcance: distancia <= (patrulha.distanciaDeteccao || 4) + margemExtra
        };
      })
      .filter((item) => item.dentroAlcance)
      .sort((a, b) => a.distancia - b.distancia);
  }
}
