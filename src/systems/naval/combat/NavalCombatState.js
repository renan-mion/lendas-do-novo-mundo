/**
 * Representa o estado completo de uma batalha naval entre o navio do jogador
 * e uma ou mais embarcações inimigas.
 */
export class NavalCombatState {
  constructor({
    navioJogador,
    naviosInimigos = [],
    patrulha = null,
    distanciaInicial = 3,
    clima = null,
    regiao = 'East Blue'
  }) {
    this.id = `naval_battle_${Date.now()}`;
    this.navioJogador = navioJogador;
    this.naviosInimigos = naviosInimigos;
    this.patrulha = patrulha;
    this.distancia = Math.max(1, Math.min(6, Math.round(distanciaInicial)));
    this.clima = clima;
    this.regiao = regiao;

    this.turnoNumero = 1;
    this.turnoAtual = 'jogador';
    this.manobraEvasivaAtiva = false;
    this.recargasJogador = {};
    this.recargasInimigos = {};
    this.logs = [];
    this.encerrado = false;
    this.resultado = null;
  }

  obterInimigosVivos() {
    return this.naviosInimigos.filter((n) => (n.cascoAtual ?? 0) > 0);
  }

  registrarLog(mensagem) {
    this.logs.push(mensagem);
    return mensagem;
  }

  toJSON() {
    return {
      id: this.id,
      turnoNumero: this.turnoNumero,
      turnoAtual: this.turnoAtual,
      distancia: this.distancia,
      regiao: this.regiao,
      manobraEvasivaAtiva: this.manobraEvasivaAtiva,
      navioJogador: structuredClone(this.navioJogador),
      naviosInimigos: structuredClone(this.naviosInimigos),
      patrulha: this.patrulha
        ? {
            id: this.patrulha.id,
            nome: this.patrulha.nome,
            comandante: structuredClone(this.patrulha.comandante),
            nivelInimigos: this.patrulha.nivelInimigos,
            comportamento: this.patrulha.comportamento
          }
        : null,
      encerrado: this.encerrado,
      resultado: this.resultado,
      logs: [...this.logs]
    };
  }
}
