/**
 * Calcula recompensas e saques navais configurados por modelo de embarcação e dificuldade,
 * integrando dinheiro (Berries), materiais, equipamentos, suprimentos, itens especiais e Bounty.
 */
export class NavalVictoryResolver {
  gerarRecompensasVitoria(estado, contexto = {}) {
    const rng = typeof contexto.rng === 'function' ? contexto.rng : Math.random;
    const dificuldadeMult =
      estado.regiao?.startsWith('Grand Line')
        ? 1.5
        : estado.regiao === 'Calm Belt'
        ? 1.35
        : 1.0;

    let berriesTotal = 0;
    let suprimentosTotal = 0;
    let xpTotal = 0;
    const materiais = [];
    const itens = [];
    const equipamentos = [];
    const itensEspeciais = [];

    for (const navio of estado.naviosInimigos || []) {
      const saque = navio.saqueBase || {};
      const bMin = saque.berriesMin ?? 400;
      const bMax = saque.berriesMax ?? 900;
      const bSorteado = Math.round((bMin + rng() * (bMax - bMin)) * dificuldadeMult);
      berriesTotal += bSorteado;
      suprimentosTotal += saque.suprimentos ?? 15;
      xpTotal += Math.round((navio.nivelRecomendado || 1) * 35 * dificuldadeMult);

      for (const mat of saque.materiais || []) {
        const existente = materiais.find((m) => m.id === mat.id);
        if (existente) {
          existente.quantidade += mat.quantidade || 1;
        } else {
          materiais.push({ ...structuredClone(mat), quantidade: mat.quantidade || 1 });
        }
      }

      for (const itemId of saque.itens || []) {
        itens.push(itemId);
      }

      if (saque.equipamentoPossivel && rng() < 0.45) {
        equipamentos.push(saque.equipamentoPossivel);
      }

      if (saque.itemEspecial && rng() < 0.35) {
        itensEspeciais.push(saque.itemEspecial);
      }
    }

    return {
      berries: berriesTotal,
      suprimentos: suprimentosTotal,
      xp: xpTotal,
      materiais,
      itens,
      equipamentos,
      itensEspeciais,
      patrulhaId: estado.patrulha?.id || null,
      patrulhaNome: estado.patrulha?.nome || 'Navio Hostil',
      nivelPatrulha: estado.patrulha?.nivelInimigos || 1
    };
  }
}
