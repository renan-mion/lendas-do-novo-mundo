/**
 * Gerencia a alternância de turnos e recargas de armamentos no combate naval.
 */
export class NavalTurnManager {
  iniciarTurnoJogador(estado) {
    estado.turnoAtual = 'jogador';
    estado.manobraEvasivaAtiva = false;
    this.reduzirRecargas(estado.recargasJogador);
  }

  iniciarTurnoInimigo(estado) {
    estado.turnoAtual = 'inimigo';
    this.reduzirRecargas(estado.recargasInimigos);
  }

  avancarRodada(estado) {
    estado.turnoNumero += 1;
    this.iniciarTurnoJogador(estado);
  }

  reduzirRecargas(mapa) {
    for (const chave of Object.keys(mapa || {})) {
      if (mapa[chave] > 0) {
        mapa[chave] = Math.max(0, mapa[chave] - 1);
      }
    }
  }
}
