import { AbilityIconFactory } from '../../rendering/assets/AbilityIconFactory.js';

export const ESTADOS_VISUAL_HABILIDADE = Object.freeze({
  DISPONIVEL: 'disponivel',
  SELECIONADA: 'selecionada',
  RECARGA: 'recarga',
  SEM_RECURSOS: 'sem_recursos',
  BLOQUEADA: 'bloqueada'
});

/**
 * Renderiza grade/barra tática de habilidades com ícones Pixel Art HD próprios,
 * custo de energia, contador de recarga, tooltip descritivo e estados visuais distintos.
 */
export class AbilityBarView {
  constructor(iconFactory = new AbilityIconFactory()) {
    this.iconFactory = iconFactory;
  }

  resolverEstadoVisual(item, estadoCombate = {}) {
    if (item.bloqueada) {
      return ESTADOS_VISUAL_HABILIDADE.BLOQUEADA;
    }
    if ((item.recargaRestante || 0) > 0) {
      return ESTADOS_VISUAL_HABILIDADE.RECARGA;
    }
    const custo = item.custoEnergia ?? 0;
    const energiaAtual = estadoCombate.energiaAtual ?? 0;
    if (custo > 0 && energiaAtual < custo) {
      return ESTADOS_VISUAL_HABILIDADE.SEM_RECURSOS;
    }
    if (estadoCombate.acaoSelecionadaId && estadoCombate.acaoSelecionadaId === item.id) {
      return ESTADOS_VISUAL_HABILIDADE.SELECIONADA;
    }
    return ESTADOS_VISUAL_HABILIDADE.DISPONIVEL;
  }

  renderizarGrade(container, itensHabilidades = [], estadoCombate = {}, onSelecionar = null) {
    if (!container) return;
    container.innerHTML = '';

    const grade = document.createElement('div');
    grade.className = 'grade-habilidades-combate';

    for (const item of itensHabilidades) {
      const estadoVisual = this.resolverEstadoVisual(item, estadoCombate);
      const interativo =
        estadoVisual === ESTADOS_VISUAL_HABILIDADE.DISPONIVEL ||
        estadoVisual === ESTADOS_VISUAL_HABILIDADE.SELECIONADA;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `card-habilidade-tatica estado-${estadoVisual}`;
      card.dataset.abilityId = item.id;
      card.dataset.abilityState = estadoVisual;
      card.disabled = !interativo;
      card.title = `${item.nome} — ${item.descricao || ''}`;

      const iconUrl = this.iconFactory.gerarDataUrl(item.id, 32);
      const custo = item.custoEnergia ?? 0;

      let mascaraHtml = '';
      if (estadoVisual === ESTADOS_VISUAL_HABILIDADE.RECARGA) {
        mascaraHtml = `<span class="mascara-habilidade mascara-recarga" aria-label="Em recarga">${item.recargaRestante}T</span>`;
      } else if (estadoVisual === ESTADOS_VISUAL_HABILIDADE.SEM_RECURSOS) {
        mascaraHtml = `<span class="mascara-habilidade mascara-sem-energia" aria-label="Energia insuficiente">-${custo} EN</span>`;
      } else if (estadoVisual === ESTADOS_VISUAL_HABILIDADE.BLOQUEADA) {
        mascaraHtml = `<span class="mascara-habilidade mascara-bloqueada" aria-label="Habilidade bloqueada">${item.requisitoTexto || 'BLOQ'}</span>`;
      }

      card.innerHTML = `
        <div class="slot-icone-habilidade">
          <img src="${iconUrl}" alt="${item.nome}" class="img-icone-pixel" width="32" height="32" />
          ${mascaraHtml}
        </div>
        <div class="info-habilidade-tatica">
          <span class="nome-habilidade-tatica">${item.nome}</span>
          <small class="meta-habilidade-tatica">${custo > 0 ? `${custo} EN` : 'Livre'}${item.alcance ? ` • Alc.${item.alcance}` : ''}</small>
        </div>
      `;

      if (interativo && typeof onSelecionar === 'function') {
        card.addEventListener('click', () => onSelecionar(item));
      }

      grade.appendChild(card);
    }

    container.appendChild(grade);
  }
}
