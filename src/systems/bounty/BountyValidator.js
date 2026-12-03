/**
 * Valida valores numéricos, entradas de histórico e dados de cartaz de procurado.
 * Garante que recompensa pela cabeça nunca seja confundida ou descontada como dinheiro.
 */
export class BountyValidator {
  validarValorRecompensa(valor) {
    if (typeof valor !== 'number' || Number.isNaN(valor) || !Number.isFinite(valor) || valor < 0) {
      throw new Error(`Valor de recompensa inválido: ${valor}`);
    }
    return Math.round(valor);
  }

  validarAumento(aumento) {
    const arredondado = this.validarValorRecompensa(aumento);
    if (arredondado <= 0) {
      throw new Error('O aumento da recompensa pela cabeça deve ser maior que zero.');
    }
    return arredondado;
  }

  validarEntradaHistorico(entrada) {
    if (!entrada || typeof entrada !== 'object') {
      throw new Error('Entrada de histórico de recompensa inválida.');
    }
    if (!entrada.motivo || typeof entrada.motivo !== 'string') {
      throw new Error('Entrada de histórico deve conter um motivo descritivo.');
    }
    this.validarValorRecompensa(entrada.valorAnterior ?? 0);
    this.validarValorRecompensa(entrada.valorNovo ?? 0);
    return true;
  }
}
