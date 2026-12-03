/**
 * Executa o preparo de receitas culinárias no navio, em cozinhas ou fogueiras,
 * consumindo ingredientes do inventário e produzindo alimentos preparados.
 */
export class FoodPreparationService {
  constructor(foodRegistry, inventorySystem = null) {
    this.foodRegistry = foodRegistry;
    this.inventorySystem = inventorySystem;
  }

  podePreparar(jogador, receita, receitasDesbloqueadas, contexto = {}) {
    if (!jogador || !receita) {
      return { ok: false, motivo: 'Receita inválida.' };
    }

    if (!receita.desbloqueadaPorPadrao && !receitasDesbloqueadas.has(receita.id)) {
      return { ok: false, motivo: `A receita '${receita.nome}' ainda não foi desbloqueada.` };
    }

    if ((jogador.nivel || 1) < (receita.requisitoNivel || 1)) {
      return { ok: false, motivo: `Requer Nível ${receita.requisitoNivel} para preparar.` };
    }

    const local = contexto.localPreparo || 'navio';
    if (
      Array.isArray(receita.locaisPermitidos) &&
      receita.locaisPermitidos.length > 0 &&
      !receita.locaisPermitidos.includes(local)
    ) {
      return {
        ok: false,
        motivo: `Esta receita só pode ser preparada em: ${receita.locaisPermitidos.join(', ')}.`
      };
    }

    const inv = jogador.inventario || [];
    for (const req of receita.ingredientes || []) {
      const noInv = inv.find((i) => i.id === req.itemId);
      const qtdAtual = noInv?.quantidade || 0;
      if (qtdAtual < req.quantidade) {
        const defIng = this.foodRegistry.obterIngrediente(req.itemId);
        return {
          ok: false,
          motivo: `Ingrediente insuficiente: ${defIng?.nome || req.itemId} (${qtdAtual}/${req.quantidade}).`
        };
      }
    }

    return { ok: true, motivo: null };
  }

  preparar(jogador, receitaId, receitasDesbloqueadas, contexto = {}) {
    const receita = this.foodRegistry.obterReceita(receitaId);
    const check = this.podePreparar(jogador, receita, receitasDesbloqueadas, contexto);
    if (!check.ok) {
      return { ok: false, motivo: check.motivo };
    }

    for (const req of receita.ingredientes || []) {
      if (this.inventorySystem) {
        this.inventorySystem.removerItem(jogador, req.itemId, req.quantidade);
      } else {
        const idx = jogador.inventario.findIndex((i) => i.id === req.itemId);
        if (idx >= 0) {
          jogador.inventario[idx].quantidade -= req.quantidade;
          if (jogador.inventario[idx].quantidade <= 0) jogador.inventario.splice(idx, 1);
        }
      }
    }

    const pratoDef = this.foodRegistry.obterAlimentoPreparado(receita.resultadoId);
    const qtdProduzida = receita.quantidadeResultado || 1;
    if (pratoDef) {
      if (this.inventorySystem) {
        this.inventorySystem.adicionarItem(jogador, pratoDef, qtdProduzida);
      } else {
        const ex = jogador.inventario.find((i) => i.id === pratoDef.id);
        if (ex) ex.quantidade += qtdProduzida;
        else jogador.inventario.push({ ...structuredClone(pratoDef), quantidade: qtdProduzida });
      }
    }

    return {
      ok: true,
      receita,
      prato: pratoDef,
      quantidade: qtdProduzida,
      mensagem: `🍳 Você preparou ${qtdProduzida}x ${pratoDef?.nome || receita.nome}!`
    };
  }
}
