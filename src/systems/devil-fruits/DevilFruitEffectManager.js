/**
 * Aplica efeitos passivos permanentes da fruta consumida (atributos, HP, Energia, Defesa, Movimento)
 * sem duplicar bônus ao recarregar o save.
 */
export class DevilFruitEffectManager {
  aplicarEfeitosPassivos(jogador, fruta) {
    if (!Array.isArray(jogador.efeitosPermanentesAkuma)) {
      jogador.efeitosPermanentesAkuma = [];
    }

    const passivos = fruta?.efeitosPassivos || [];
    const aplicadosAgora = [];

    for (const ef of passivos) {
      if (jogador.efeitosPermanentesAkuma.some((ja) => ja.id === ef.id)) {
        continue;
      }

      if (ef.bonusDefesa) jogador.defesa = (jogador.defesa || 10) + ef.bonusDefesa;
      if (ef.bonusMovimento) jogador.movimento = (jogador.movimento || 6) + ef.bonusMovimento;
      if (ef.bonusHpMax) {
        jogador.hpMax += ef.bonusHpMax;
        jogador.hpAtual = Math.min(jogador.hpMax, jogador.hpAtual + ef.bonusHpMax);
      }
      if (ef.bonusEnergiaMax) {
        jogador.energiaMax += ef.bonusEnergiaMax;
        jogador.energiaAtual = Math.min(jogador.energiaMax, jogador.energiaAtual + ef.bonusEnergiaMax);
      }
      if (ef.bonusAtributos && jogador.atributos) {
        for (const [attr, val] of Object.entries(ef.bonusAtributos)) {
          if (typeof jogador.atributos[attr] === 'number') {
            jogador.atributos[attr] += val;
          }
        }
      }

      const registro = structuredClone(ef);
      jogador.efeitosPermanentesAkuma.push(registro);
      aplicadosAgora.push(registro);
    }

    return aplicadosAgora;
  }
}
