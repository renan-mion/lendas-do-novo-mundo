/**
 * Gerencia o consumo individual de alimentos pelo capitão ou tripulantes,
 * aplicando recuperação de recursos e efeitos temporários com limite de acúmulo.
 */
export class FoodConsumptionService {
  constructor(foodRegistry, nutritionResolver, inventorySystem = null) {
    this.foodRegistry = foodRegistry;
    this.nutritionResolver = nutritionResolver;
    this.inventorySystem = inventorySystem;
  }

  consumir(jogador, itemId, opcoes = {}) {
    const noInv = (jogador?.inventario || []).find((i) => i.id === itemId);
    if (!noInv || (noInv.quantidade || 0) <= 0) {
      return { ok: false, motivo: 'Alimento não encontrado no estoque.' };
    }

    const beneficios = this.nutritionResolver.calcularBeneficios(
      itemId,
      opcoes.tamanhoTripulacao || 1
    );
    if (!beneficios) {
      return { ok: false, motivo: 'Item alimentar desconhecido.' };
    }

    if (this.inventorySystem) {
      this.inventorySystem.removerItem(jogador, itemId, 1);
    } else {
      noInv.quantidade -= 1;
      if (noInv.quantidade <= 0) {
        jogador.inventario = jogador.inventario.filter((i) => i.id !== itemId);
      }
    }

    jogador.hpAtual = Math.min(jogador.hpMax, (jogador.hpAtual || 0) + beneficios.hp);
    jogador.energiaAtual = Math.min(
      jogador.energiaMax,
      (jogador.energiaAtual || 0) + beneficios.energia
    );
    jogador.suprimentos = Math.min(
      100,
      (jogador.suprimentos || 0) + beneficios.suprimentosTripulacao
    );

    let efeitoAplicado = null;
    if (beneficios.efeitoTemporario) {
      efeitoAplicado = this.aplicarEfeitoTemporario(jogador, beneficios.efeitoTemporario);
    }

    return {
      ok: true,
      beneficios,
      efeitoAplicado,
      mensagem: `🍽️ ${beneficios.nome} consumido! (+${beneficios.hp} HP, +${beneficios.energia} Energia, +${beneficios.suprimentosTripulacao}% Suprimentos)`
    };
  }

  /**
   * Aplica efeito temporário de atributo sem permitir empilhamento infinito:
   * um novo alimento substitui/renova o efeito ativo anterior.
   */
  aplicarEfeitoTemporario(jogador, novoEfeito) {
    if (!Array.isArray(jogador.efeitosAlimentaresAtivos)) {
      jogador.efeitosAlimentaresAtivos = [];
    }

    // Remove efeito alimentar anterior para evitar acúmulo infinito de bônus
    for (const antigo of jogador.efeitosAlimentaresAtivos) {
      if (antigo.atributo && jogador.atributos?.[antigo.atributo] !== undefined) {
        jogador.atributos[antigo.atributo] -= antigo.bonus || 0;
      }
    }
    jogador.efeitosAlimentaresAtivos = [];

    const instancia = {
      ...structuredClone(novoEfeito),
      turnosRestantes: novoEfeito.duracaoTurnos || 3
    };
    if (instancia.atributo && jogador.atributos?.[instancia.atributo] !== undefined) {
      jogador.atributos[instancia.atributo] += instancia.bonus || 0;
    }
    jogador.efeitosAlimentaresAtivos.push(instancia);
    return instancia;
  }

  avancarTurnoEfeitos(jogador) {
    if (!Array.isArray(jogador?.efeitosAlimentaresAtivos) || jogador.efeitosAlimentaresAtivos.length === 0) {
      return [];
    }

    const expirados = [];
    const ativos = [];
    for (const ef of jogador.efeitosAlimentaresAtivos) {
      ef.turnosRestantes -= 1;
      if (ef.turnosRestantes <= 0) {
        if (ef.atributo && jogador.atributos?.[ef.atributo] !== undefined) {
          jogador.atributos[ef.atributo] -= ef.bonus || 0;
        }
        expirados.push(ef);
      } else {
        ativos.push(ef);
      }
    }
    jogador.efeitosAlimentaresAtivos = ativos;
    return expirados;
  }
}
