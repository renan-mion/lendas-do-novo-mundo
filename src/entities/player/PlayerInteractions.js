/**
 * Módulo de interação do jogador.
 * Delega a resolução de ações para o InteractionManager sem acoplar
 * regras de edifícios ou NPCs dentro do controlador de movimento.
 */
export class PlayerInteractions {
  constructor(interactionManager) {
    this.interactionManager = interactionManager;
  }

  sincronizarAlvo(tileX, tileY, direcao) {
    return this.interactionManager.atualizarAlvoProximo(tileX, tileY, direcao);
  }

  executarInteracao() {
    return this.interactionManager.interagir();
  }
}
