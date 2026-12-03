import { BountyPosterView } from './BountyPosterView.js';
import { CrewBountyListView } from './CrewBountyListView.js';

/**
 * Painel completo do Quadro de Procurados: exibe o cartaz oficial do capitão,
 * os cartazes dos integrantes da tripulação e o histórico de notoriedade.
 */
export class BountyBoardView {
  constructor() {
    this.posterView = new BountyPosterView();
    this.crewListView = new CrewBountyListView(this.posterView);
  }

  renderizarQuadro({ cartazCapitao, cartazesTripulacao = [], historico = [], reacaoMundo = null }) {
    const htmlCapitao = this.posterView.renderizarCartaz(cartazCapitao, false);
    const htmlTripulacao = this.crewListView.renderizarLista(cartazesTripulacao);

    const htmlHistorico =
      historico.length === 0
        ? '<li>Nenhum marco de notoriedade registrado ainda.</li>'
        : historico
            .slice(0, 8)
            .map(
              (h) =>
                `<li><strong>+฿ ${(h.aumento || 0).toLocaleString('pt-BR')}</strong> (${h.alvoNome}) — ${h.motivo}</li>`
            )
            .join('');

    const htmlNotoriedade = reacaoMundo
      ? `<div class="bloco-sub" style="margin-bottom:0.5rem;">
           <strong>Status Mundial:</strong> ${reacaoMundo.tituloNotoriedade}<br/>
           <small>Hostilidade Marinha: ${reacaoMundo.hostilidadeMarinha}/5 • Respeito Pirata: ${reacaoMundo.respeitoPirata}/5 • Caçadores: ${reacaoMundo.interesseCacadores}/5</small>
         </div>`
      : '';

    return `
      <section class="quadro-procurados">
        ${htmlNotoriedade}
        <div class="secao-cartaz-capitao">${htmlCapitao}</div>
        <h4 style="margin:0.5rem 0 0.3rem; color:#f59e0b;">Cartazes da Tripulação</h4>
        ${htmlTripulacao}
        <h4 style="margin:0.6rem 0 0.3rem; color:#f59e0b;">Histórico de Notoriedade</h4>
        <ul class="lista-historico-bounty">${htmlHistorico}</ul>
      </section>
    `;
  }
}
