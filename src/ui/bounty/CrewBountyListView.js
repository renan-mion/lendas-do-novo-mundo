import { BountyPosterView } from './BountyPosterView.js';

/**
 * Renderiza a lista de cartazes e recompensas individuais dos integrantes da tripulação.
 */
export class CrewBountyListView {
  constructor(posterView = new BountyPosterView()) {
    this.posterView = posterView;
  }

  renderizarLista(cartazesTripulacao = []) {
    if (!Array.isArray(cartazesTripulacao) || cartazesTripulacao.length === 0) {
      return '<p class="texto-suave-bounty">Nenhum integrante da tripulação possui cartaz ativo.</p>';
    }

    const itensHtml = cartazesTripulacao
      .map((cartaz) => this.posterView.renderizarCartaz(cartaz, true))
      .join('');

    return `
      <div class="grade-cartazes-tripulacao">
        ${itensHtml}
      </div>
    `;
  }
}
