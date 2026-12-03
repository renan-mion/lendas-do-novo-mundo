/**
 * Registra e verifica fraquezas e restrições decorrentes de uma Akuma no Mi
 * (impossibilidade de nadar, vulnerabilidade à água profunda e Kairoseki).
 */
export class DevilFruitWeaknessManager {
  aplicarFraquezas(jogador, fruta) {
    jogador.podeNadar = false;
    const fraquezas = Array.isArray(fruta?.fraquezas)
      ? [...fruta.fraquezas]
      : ['agua_profunda', 'kairoseki'];
    jogador.fraquezasAkuma = [...new Set([...(jogador.fraquezasAkuma || []), ...fraquezas])];
    return jogador.fraquezasAkuma;
  }

  possuiFraquezaAgua(jogador) {
    return Boolean(jogador?.akumaNoMi) || jogador?.podeNadar === false;
  }
}
