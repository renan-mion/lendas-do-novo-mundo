/**
 * Adaptador de mouse / ponteiro para interação de seleção, grid tático e confirmação.
 */
export class MouseInput {
  constructor(inputManager) {
    this.inputManager = inputManager;
    this.ultimaPosicao = { x: 0, y: 0 };
  }

  registrarClique(x, y, botao = 0) {
    this.ultimaPosicao = { x, y };
    if (botao === 2) {
      this.inputManager.emitirComando('cancelar', { origem: 'mouse', x, y });
    } else {
      this.inputManager.emitirComando('confirmar', { origem: 'mouse', x, y });
    }
  }
}
