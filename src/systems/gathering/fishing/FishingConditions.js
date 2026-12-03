/**
 * Valida condições ambientais, recursos e requisitos de cada ponto de pesca.
 */
export class FishingConditions {
  avaliarCondicoes(jogador, ponto, contexto = {}) {
    if (!jogador || !ponto) {
      return { ok: false, motivo: 'Ponto de pesca inválido.' };
    }

    const custoEnergia = ponto.custoEnergia ?? 5;
    if ((jogador.energiaAtual ?? 0) < custoEnergia) {
      return {
        ok: false,
        motivo: `Energia insuficiente para pescar (requer ${custoEnergia} Energia).`
      };
    }

    const climaAtual =
      typeof contexto.clima === 'string'
        ? contexto.clima
        : contexto.clima?.id || 'ceu_limpo';

    if (
      Array.isArray(ponto.climasPermitidos) &&
      ponto.climasPermitidos.length > 0 &&
      !ponto.climasPermitidos.includes(climaAtual)
    ) {
      return {
        ok: false,
        motivo: `As condições climáticas (${climaAtual}) impedem a pesca segura neste local.`
      };
    }

    const inventario = jogador.inventario || [];
    for (const itemReq of ponto.itensNecessarios || []) {
      const possui = inventario.some((i) => i.id === itemReq && (i.quantidade || 0) > 0);
      if (!possui) {
        return {
          ok: false,
          motivo: `Item necessário ausente para este ponto de pesca: ${itemReq}.`
        };
      }
    }

    return { ok: true, motivo: null };
  }
}
