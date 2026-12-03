/**
 * Seleciona alvos válidos e verifica alcance de armamentos e abordagem.
 */
export class NavalTargetResolver {
  obterAlvoValido(estado, alvoId = null) {
    const vivos = estado.obterInimigosVivos();
    if (vivos.length === 0) return null;
    if (alvoId) {
      const encontrado = vivos.find((n) => n.id === alvoId);
      if (encontrado) return encontrado;
    }
    return vivos[0];
  }

  estaNoAlcanceArma(arma, distancia) {
    const alcance = arma?.alcance ?? 4;
    return distancia <= alcance;
  }

  podeAbordar(estado, alvo) {
    if (!alvo || (alvo.cascoAtual ?? 0) <= 0) {
      return { ok: false, motivo: 'Alvo inválido ou já naufragado.' };
    }
    if ((estado.navioJogador?.cascoAtual ?? 0) <= 0) {
      return { ok: false, motivo: 'Seu navio está incapacitado para abordagem.' };
    }
    if (estado.distancia > 1) {
      return {
        ok: false,
        motivo: `Distância atual (${estado.distancia} milhas) muito longa para abordagem. Aproxime-se até 1 milha.`
      };
    }
    return { ok: true, motivo: null };
  }
}
