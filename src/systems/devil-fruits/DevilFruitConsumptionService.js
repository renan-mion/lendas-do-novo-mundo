import { EVENTOS_AKUMA } from './DevilFruitEvents.js';

/**
 * Executa o fluxo completo e atômico de consumo de uma Akuma no Mi:
 * valida, remove do inventário (se presente), registra o fruto no personagem,
 * aplica efeitos passivos, concede habilidades, atualiza aparência/transformações
 * e registra fraquezas.
 */
export class DevilFruitConsumptionService {
  constructor({
    registry,
    validator,
    abilityResolver,
    effectManager,
    weaknessManager,
    transformationManager = null,
    inventorySystem = null,
    bus = null
  }) {
    this.registry = registry;
    this.validator = validator;
    this.abilityResolver = abilityResolver;
    this.effectManager = effectManager;
    this.weaknessManager = weaknessManager;
    this.transformationManager = transformationManager;
    this.inventorySystem = inventorySystem;
    this.bus = bus;
  }

  consumir(jogador, frutaId, opcoes = {}) {
    const check = this.validator.validarConsumo(jogador, frutaId);
    if (!check.ok) {
      this.bus?.emit(EVENTOS_AKUMA.FRUTA_CONSUMO_RECUSADO, {
        frutaId,
        motivo: check.motivo
      });
      return check;
    }

    const fruta = structuredClone(check.fruta);

    // Remove o item da mochila caso esteja no inventário do jogador
    const itemInventarioId = opcoes.itemInventarioId || `fruit_item_${fruta.id}`;
    const noInventario = (jogador.inventario || []).find(
      (i) => i.id === itemInventarioId || i.frutaId === fruta.id
    );
    if (noInventario && this.inventorySystem) {
      this.inventorySystem.removerItem(jogador, noInventario.id, 1);
    } else if (noInventario) {
      jogador.inventario = jogador.inventario.filter((i) => i.id !== noInventario.id);
    }

    jogador.akumaNoMi = fruta;
    this.weaknessManager.aplicarFraquezas(jogador, fruta);
    const efeitosAplicados = this.effectManager.aplicarEfeitosPassivos(jogador, fruta);
    const habilidadesConcedidas = this.abilityResolver.concederHabilidadesDaFruta(jogador, fruta);

    if (fruta.transformacao && this.transformationManager) {
      this.transformationManager.registrarTransformacaoDisponivel(jogador, fruta);
    }

    this.bus?.emit(EVENTOS_AKUMA.FRUTA_CONSUMIDA, {
      frutaId: fruta.id,
      nome: fruta.nome,
      categoria: fruta.categoria,
      raridade: fruta.raridade,
      habilidadesConcedidas,
      efeitosAplicados
    });

    return {
      ok: true,
      fruta,
      habilidadesConcedidas,
      efeitosAplicados,
      mensagem: `🍎 ${jogador.nome} consumiu a ${fruta.nome} e despertou seus poderes!`
    };
  }
}
