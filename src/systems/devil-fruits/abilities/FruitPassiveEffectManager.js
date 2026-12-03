/**
 * Consulta e verifica efeitos passivos permanentes concedidos pela Akuma no Mi
 * (resistência elemental, imunidades, bônus de atributos e mobilidade).
 */
export class FruitPassiveEffectManager {
  listarPassivosAtivos(jogador) {
    return structuredClone(jogador?.efeitosPermanentesAkuma || []);
  }

  possuiPassivo(jogador, passivoId) {
    return (jogador?.efeitosPermanentesAkuma || []).some((e) => e.id === passivoId);
  }
}
