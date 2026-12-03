import { HakiManager } from './HakiManager.js';

/**
 * Fachada compatível com consumidores anteriores, delegando todas as operações
 * para o HakiManager modular da Etapa 15.
 */
export class HakiSystem {
  constructor(catalogoHaki = [], bus = null) {
    this.manager = new HakiManager({
      tipos: Array.isArray(catalogoHaki) && catalogoHaki.length > 0 ? catalogoHaki : undefined,
      bus
    });
    this.catalogo = this.manager.listarTipos();
  }

  listarTipos() {
    return this.manager.listarTipos();
  }

  obterDefinicao(hakiId) {
    return this.manager.obterDefinicao(hakiId);
  }

  despertarHaki(jogador, hakiId, contexto = {}) {
    if (hakiId === 'haki_rei') {
      return this.manager.unlockResolver.desbloquear(jogador, hakiId, {
        viaDespertarRei: true,
        ...contexto
      });
    }
    return this.manager.despertarPorTreinamento(jogador, hakiId, contexto.origem || 'treinamento');
  }

  evoluirHaki(jogador, hakiId, xp = 50) {
    const res = this.manager.evoluirHaki(jogador, hakiId, xp);
    return res.ok ? res.haki : null;
  }

  calcularModificadoresCombate(unidade) {
    return this.manager.calcularModificadoresCombate(unidade);
  }
}
