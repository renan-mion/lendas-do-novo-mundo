/**
 * Executa técnicas de Akuma no Mi tanto em combate (delegando ao DamageAndAbilitySystem)
 * quanto em situações de exploração (ex: congelar passagem de água, iluminar/queimar obstáculos).
 */
export class FruitAbilityExecutor {
  constructor(abilityRegistry, abilityValidator, transformationManager = null) {
    this.abilityRegistry = abilityRegistry;
    this.abilityValidator = abilityValidator;
    this.transformationManager = transformationManager;
    this.recargas = new Map();
  }

  executarEmCombate(usuario, habilidadeId, alvoX, alvoY, damageAndAbilitySystem, unidades, obterUnidadeEm) {
    const chaveRecarga = `${usuario.id || 'jogador'}:${habilidadeId}`;
    const turnos = this.recargas.get(chaveRecarga) || 0;
    const check = this.abilityValidator.validarUso(usuario, habilidadeId, { [habilidadeId]: turnos });
    if (!check.ok) {
      return { sucesso: false, logs: [check.motivo] };
    }

    const res = damageAndAbilitySystem.executarPoder(
      usuario,
      check.habilidade,
      alvoX,
      alvoY,
      unidades,
      obterUnidadeEm
    );

    if (res.sucesso && check.habilidade.recargaTurnos) {
      this.recargas.set(chaveRecarga, check.habilidade.recargaTurnos);
    }
    return res;
  }

  executarNaExploracao(jogador, habilidadeId) {
    const check = this.abilityValidator.validarUso(jogador, habilidadeId);
    if (!check.ok) {
      return { ok: false, mensagem: check.motivo };
    }

    const custoExploracao = Math.max(5, Math.floor((check.habilidade.custo_energia || 10) / 2));
    if (jogador.energiaAtual < custoExploracao) {
      return { ok: false, mensagem: 'Energia insuficiente para usar este poder na exploração.' };
    }

    jogador.energiaAtual -= custoExploracao;
    return {
      ok: true,
      habilidade: check.habilidade,
      efeitoVisual: check.habilidade.efeito_visual,
      paletaCores: check.habilidade.paleta_cores,
      mensagem: `✨ ${jogador.nome} canalizou ${check.habilidade.nome} no ambiente (-${custoExploracao} Energia)!`
    };
  }

  avancarTurnoRecargas() {
    for (const [k, v] of this.recargas.entries()) {
      if (v <= 1) this.recargas.delete(k);
      else this.recargas.set(k, v - 1);
    }
  }
}
