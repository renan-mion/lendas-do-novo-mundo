import { EVENTOS_ILHA } from './IslandEvents.js';

/**
 * Gerencia o estado dinâmico e persistente de domínio das ilhas:
 * facção controladora atual, status de conquista, mini chefes derrotados,
 * chefe principal derrotado e histórico de disputas (preparado para reconquistas futuras).
 */
export class IslandStateManager {
  constructor(bus = null) {
    this.bus = bus;
    this.estados = new Map();
  }

  obterOuInicializar(definicaoIlha) {
    if (!this.estados.has(definicaoIlha.id)) {
      this.estados.set(definicaoIlha.id, {
        ilhaId: definicaoIlha.id,
        faccaoControladora: definicaoIlha.faccaoDominante,
        faccaoOriginal: definicaoIlha.faccaoDominante,
        conquistada: false,
        conquistadaPorFaccao: null,
        chefePrincipalDerrotado: false,
        miniChefesDerrotados: [],
        reacoesNpcsAtivas: {},
        historicoControle: []
      });
    }
    return this.estados.get(definicaoIlha.id);
  }

  obterEstado(ilhaId) {
    return this.estados.get(ilhaId) || null;
  }

  registrarMiniChefeDerrotado(definicaoIlha, miniChefeId) {
    const st = this.obterOuInicializar(definicaoIlha);
    if (!st.miniChefesDerrotados.includes(miniChefeId)) {
      st.miniChefesDerrotados.push(miniChefeId);
      this.bus?.emit(EVENTOS_ILHA.MINI_CHEFE_ILHA_DERROTADO, {
        ilhaId: definicaoIlha.id,
        miniChefeId
      });
    }
    return st;
  }

  miniChefeFoiDerrotado(ilhaId, miniChefeId) {
    const st = this.estados.get(ilhaId);
    return Boolean(st?.miniChefesDerrotados?.includes(miniChefeId));
  }

  conquistarIlha(definicaoIlha, novaFaccaoControladora, reacoesCalculadas = {}) {
    const st = this.obterOuInicializar(definicaoIlha);
    const anterior = st.faccaoControladora;

    st.chefePrincipalDerrotado = true;
    st.conquistada = true;
    st.conquistadaPorFaccao = novaFaccaoControladora;
    st.faccaoControladora = novaFaccaoControladora;
    st.reacoesNpcsAtivas = structuredClone(reacoesCalculadas);
    st.historicoControle.push({
      de: anterior,
      para: novaFaccaoControladora,
      em: new Date().toISOString()
    });

    this.bus?.emit(EVENTOS_ILHA.CONTROLE_ILHA_ALTERADO, {
      ilhaId: definicaoIlha.id,
      faccaoAnterior: anterior,
      novaFaccao: novaFaccaoControladora
    });
    this.bus?.emit(EVENTOS_ILHA.ILHA_CONQUISTADA, {
      ilhaId: definicaoIlha.id,
      nomeIlha: definicaoIlha.nome,
      faccaoControladora: novaFaccaoControladora,
      reacoesNpcs: st.reacoesNpcsAtivas
    });

    return st;
  }

  serializar() {
    const obj = {};
    for (const [id, st] of this.estados.entries()) {
      obj[id] = structuredClone(st);
    }
    return obj;
  }

  restaurar(dadosSalvos) {
    this.estados.clear();
    if (!dadosSalvos || typeof dadosSalvos !== 'object') return;
    for (const [id, st] of Object.entries(dadosSalvos)) {
      this.estados.set(id, structuredClone(st));
    }
  }
}
