/**
 * Calcula aumentos graduais e balanceados da recompensa pela cabeça do capitão
 * considerando categoria da ilha, nível do chefe, dificuldade, território,
 * ações realizadas e recompensas anteriores.
 */
export class BountyCalculator {
  constructor(rules) {
    this.rules = rules;
  }

  calcularAumentoPorConquista(contexto = {}) {
    const {
      categoriaTamanho = 'ilhota',
      nivelChefe = 1,
      dificuldadeGeral = 'iniciante',
      mar = 'east_blue',
      tipoAcao = 'conquista_ilha',
      suportesDerrotados = 0,
      recompensaAtual = 0
    } = contexto;

    const baseCategoria = this.rules.obterBaseCategoriaIlha(categoriaTamanho);
    const fatorNivel = 1 + Math.max(0, nivelChefe - 1) * (this.rules.config.multiplicadorNivelChefe ?? 0.04);
    const multDificuldade = this.rules.obterMultiplicadorDificuldade(dificuldadeGeral);
    const multTerritorio = this.rules.obterMultiplicadorTerritorio(mar);
    const multAcao = this.rules.obterBonusAcao(tipoAcao);
    const multSuportes = 1 + Math.max(0, suportesDerrotados) * 0.08;
    const fatorAnterior = this.rules.obterFatorProgressaoRecompensa(recompensaAtual);

    const bruto =
      baseCategoria *
      fatorNivel *
      multDificuldade *
      multTerritorio *
      multAcao *
      multSuportes *
      fatorAnterior;

    // Arredonda para múltiplos limpos de 100.000 Berries (estilo cartazes de One Piece)
    const arredondado = Math.max(100000, Math.round(bruto / 100000) * 100000);

    if (recompensaAtual === 0) {
      return Math.max(this.rules.obterPrimeiraRecompensaMinima(), arredondado);
    }
    return arredondado;
  }

  calcularAumentoPorAcaoNotoria(contexto = {}) {
    const {
      tipoAcao = 'evento_notorio',
      nivelJogador = 1,
      mar = 'east_blue',
      recompensaAtual = 0
    } = contexto;

    const base = 600000 + nivelJogador * 150000;
    const multAcao = this.rules.obterBonusAcao(tipoAcao);
    const multTerritorio = this.rules.obterMultiplicadorTerritorio(mar);
    const fatorAnterior = this.rules.obterFatorProgressaoRecompensa(recompensaAtual);

    const bruto = base * multAcao * multTerritorio * fatorAnterior;
    const arredondado = Math.max(100000, Math.round(bruto / 100000) * 100000);
    if (recompensaAtual === 0 && String(tipoAcao).startsWith('ataque_')) {
      return Math.max(this.rules.obterPrimeiraRecompensaMinima(), arredondado);
    }
    return arredondado;
  }
}
