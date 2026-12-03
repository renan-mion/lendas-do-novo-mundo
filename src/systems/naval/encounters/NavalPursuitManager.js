/**
 * Gerencia perseguições marítimas: aproximação por turno,
 * testes de evasão/fuga durante a perseguição e alcance de engajamento.
 */
export class NavalPursuitManager {
  calcularChanceFuga({
    navioJogador,
    navioInimigo,
    distancia = 3,
    clima = null,
    bonusManobra = 0
  }) {
    const velJogador = navioJogador?.velocidadeEfetiva || navioJogador?.velocidadeBase || 150;
    const velInimigo = navioInimigo?.velocidadeEfetiva || navioInimigo?.velocidadeBase || 145;

    const pctCascoJogador =
      (navioJogador?.cascoAtual ?? 100) / Math.max(1, navioJogador?.cascoMax ?? 100);
    const penalidadeDano = pctCascoJogador < 0.4 ? -0.15 : pctCascoJogador < 0.7 ? -0.05 : 0;

    const diffVel = (velJogador - velInimigo) / 250;
    const bonusDist = Math.min(0.25, Math.max(0, (distancia - 1) * 0.06));

    const climaId = typeof clima === 'string' ? clima : clima?.id || 'ceu_limpo';
    const modClima =
      climaId === 'nevoeiro_denso'
        ? 0.14
        : climaId === 'vento_favoravel'
        ? 0.08
        : climaId === 'tempestade'
        ? -0.08
        : 0;

    const chance = 0.35 + diffVel + bonusDist + penalidadeDano + modClima + bonusManobra;
    return Number(Math.max(0.08, Math.min(0.88, chance)).toFixed(4));
  }

  avancarTurnoPerseguicao(encontro, navioJogador, navioInimigo, opcoes = {}) {
    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    encontro.turnosPerseguicao += 1;

    if (opcoes.tentarFugir) {
      const chanceFuga = this.calcularChanceFuga({
        navioJogador,
        navioInimigo,
        distancia: encontro.distancia,
        clima: opcoes.clima,
        bonusManobra: opcoes.bonusManobra || 0
      });

      if (rng() < chanceFuga) {
        return {
          escapou: true,
          alcancado: false,
          chanceFuga,
          distancia: encontro.distancia,
          mensagem: 'Você aproveitou as correntes e despistou a patrulha da Marinha!'
        };
      }
    }

    const velJog = navioJogador?.velocidadeEfetiva || navioJogador?.velocidadeBase || 150;
    const velIni = navioInimigo?.velocidadeEfetiva || navioInimigo?.velocidadeBase || 145;
    const fechamento = velIni >= velJog ? 2 : 1;
    encontro.distancia = Math.max(1, encontro.distancia - fechamento);

    const alcancado = encontro.distancia <= 1;
    return {
      escapou: false,
      alcancado,
      distancia: encontro.distancia,
      mensagem: alcancado
        ? `${encontro.patrulha.nome} emparelhou os canhões e iniciou combate naval!`
        : `A perseguição continua! Distância reduzida para ${encontro.distancia} milha(s).`
    };
  }
}
