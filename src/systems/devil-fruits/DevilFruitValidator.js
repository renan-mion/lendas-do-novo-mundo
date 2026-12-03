/**
 * Validação centralizada de consumo e compatibilidade de Akuma no Mi.
 * Garante que a regra de fruto único por personagem exista em um único lugar.
 */
export class DevilFruitValidator {
  constructor(registry) {
    this.registry = registry;
  }

  validarConsumo(jogador, frutaId) {
    if (!jogador) {
      return { ok: false, motivo: 'Personagem inválido.' };
    }
    const fruta = this.registry.obterFruta(frutaId);
    if (!fruta) {
      return { ok: false, motivo: `Akuma no Mi desconhecida: "${frutaId}".` };
    }
    if (jogador.akumaNoMi) {
      return {
        ok: false,
        motivo: `${jogador.nome} já possui o poder da ${jogador.akumaNoMi.nome}. Consumir uma segunda Akuma no Mi é fatal!`
      };
    }
    const reqNivel = fruta.requisitos?.nivelMinimo || 1;
    if ((jogador.nivel || 1) < reqNivel) {
      return {
        ok: false,
        motivo: `${fruta.nome} requer Nível ${reqNivel} para ser consumida.`
      };
    }
    return { ok: true, motivo: null, fruta };
  }
}
