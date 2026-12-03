/**
 * Regras e modificadores de detecção marítima por região, clima,
 * características da embarcação e recompensa (Bounty) do capitão.
 */
export class DetectionRules {
  obterModificadorClima(clima) {
    const id = typeof clima === 'string' ? clima : clima?.id || 'ceu_limpo';
    if (id === 'nevoeiro_denso') return 0.55;
    if (id === 'tempestade') return 0.7;
    if (id === 'vento_favoravel') return 1.05;
    return 1.0;
  }

  obterModificadorEmbarcacao(navioJogador) {
    let fator = 1.0;
    const especiais = navioJogador?.caracteristicasEspeciais || [];
    if (especiais.includes('baixa_assinatura_visual')) fator *= 0.85;
    if (especiais.includes('casco_revestido_kairoseki')) fator *= 0.9;
    if (navioJogador?.tipo === 'fragata' || navioJogador?.tipo === 'couracado') {
      fator *= 1.25;
    }
    return fator;
  }

  obterBonusNotoriedade(recompensaCapitao = 0) {
    if (recompensaCapitao <= 0) return 0;
    if (recompensaCapitao >= 50000000) return 0.28;
    if (recompensaCapitao >= 15000000) return 0.2;
    if (recompensaCapitao >= 5000000) return 0.12;
    return 0.05;
  }
}
