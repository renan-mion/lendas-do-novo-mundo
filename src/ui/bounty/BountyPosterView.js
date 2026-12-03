/**
 * Renderiza o cartaz visual de procurado ("WANTED / PROCURADO") em HTML/CSS
 * exclusivamente a partir dos dados estruturados fornecidos pelo BountyManager / CrewBountyManager.
 */
export class BountyPosterView {
  escaparHtml(texto) {
    return String(texto ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  formatarData(isoString) {
    if (!isoString) return 'Registro inicial';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return String(isoString);
    return d.toLocaleDateString('pt-BR');
  }

  renderizarCartaz(dadosCartaz, compacto = false) {
    if (!dadosCartaz) {
      return '<div class="cartaz-procurado-vazio">Nenhum cartaz emitido ainda.</div>';
    }

    const corRoupa = dadosCartaz.retratoDados?.aparencia?.corRoupa || '#dc2626';
    const corPele = dadosCartaz.retratoDados?.aparencia?.corPele || '#f1c27d';
    const corCabelo = dadosCartaz.retratoDados?.aparencia?.corCabelo || '#0f172a';
    const valorFormatado = (dadosCartaz.recompensa || 0).toLocaleString('pt-BR');
    const dataFmt = this.formatarData(dadosCartaz.ultimaAtualizacao);

    return `
      <article class="cartaz-procurado ${compacto ? 'cartaz-compacto' : ''}" data-bounty-id="${this.escaparHtml(dadosCartaz.alvoId)}">
        <div class="cartaz-topo">${this.escaparHtml(dadosCartaz.cabecalho || 'PROCURADO')}</div>
        <div class="cartaz-retrato" style="background: linear-gradient(180deg, #1e293b 0%, #334155 100%);">
          <div class="cartaz-silhueta" aria-hidden="true">
            <span class="retrato-cabelo" style="background:${this.escaparHtml(corCabelo)};"></span>
            <span class="retrato-rosto" style="background:${this.escaparHtml(corPele)};"></span>
            <span class="retrato-corpo" style="background:${this.escaparHtml(corRoupa)};"></span>
          </div>
        </div>
        <div class="cartaz-subtitulo">${this.escaparHtml(dadosCartaz.subtitulo || 'VIVO OU MORTO')}</div>
        <div class="cartaz-nome">${this.escaparHtml(dadosCartaz.nome)}</div>
        <div class="cartaz-alcunha">${this.escaparHtml(dadosCartaz.alcunha || '')}</div>
        <div class="cartaz-valor">
          <span>${this.escaparHtml(dadosCartaz.moedaSimbolo || '฿')}</span>
          <strong>${valorFormatado}</strong>
        </div>
        <div class="cartaz-rodape">
          <span>Atualizado: ${this.escaparHtml(dataFmt)}</span>
          ${!compacto && dadosCartaz.motivoAtualizacao ? `<small>${this.escaparHtml(dadosCartaz.motivoAtualizacao)}</small>` : ''}
        </div>
      </article>
    `;
  }
}
