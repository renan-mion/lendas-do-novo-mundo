/**
 * Calcula recompensas escalonadas pela categoria da ilha para mini chefes,
 * chefe principal e conquista territorial completa.
 */
export class BossRewardResolver {
  constructor(sizeResolver) {
    this.sizeResolver = sizeResolver;
  }

  calcularRecompensaMiniChefe(miniChefe, definicaoIlha) {
    const params = this.sizeResolver.calcularParametrosDificuldade(
      definicaoIlha.categoriaTamanho,
      miniChefe.nivel || 1
    );
    const base = miniChefe.recompensas || { xp: 60, berries: 1000, fama: 15 };
    return {
      xp: Math.round((base.xp || 60) * params.multiplicadorRecompensas),
      berries: Math.round((base.berries || 1000) * params.multiplicadorRecompensas),
      fama: Math.round((base.fama || 15) * params.multiplicadorRecompensas),
      itemId: base.itemId || null
    };
  }

  calcularRecompensaConquistaIlha(definicaoIlha) {
    const params = this.sizeResolver.calcularParametrosDificuldade(
      definicaoIlha.categoriaTamanho,
      definicaoIlha.nivelChefe
    );
    const rec = definicaoIlha.recompensasConquista || params.recompensasBase;
    return {
      xp: Math.round((rec.xp || params.recompensasBase.xp) * params.multiplicadorRecompensas),
      berries: Math.round((rec.berries || params.recompensasBase.berries) * params.multiplicadorRecompensas),
      fama: Math.round((rec.fama || params.recompensasBase.fama) * params.multiplicadorRecompensas),
      desbloqueiaMissoes: structuredClone(rec.desbloqueiaMissoes || [])
    };
  }
}
