/**
 * Encapsula as regras de propriedade, domínio territorial e reações de NPCs
 * quando uma região ou ilha inteira muda de controle.
 */
export class TerritoryOwnershipService {
  libertarRegiao(territoryState, novaFaccao) {
    const anterior = territoryState.faccaoControladora;
    territoryState.faccaoControladora = novaFaccao;
    territoryState.libertada = true;
    territoryState.miniChefeDerrotado = true;
    return { anterior, atual: novaFaccao };
  }

  transferirDominioIlha(estadosRegioes, novaFaccao) {
    const alteradas = [];
    for (const st of estadosRegioes) {
      if (st.faccaoControladora !== novaFaccao) {
        const anterior = st.faccaoControladora;
        st.faccaoControladora = novaFaccao;
        st.libertada = true;
        alteradas.push({ regiaoId: st.regiaoId, anterior, atual: novaFaccao });
      }
    }
    return alteradas;
  }

  avaliarReacoesNpcs(definicaoIlha, novaFaccao) {
    const reacoes = {};
    const mapaReacoes = definicaoIlha?.reacoesNpcs || {};

    for (const [npcId, perfis] of Object.entries(mapaReacoes)) {
      if (perfis.apoiador && novaFaccao === 'pirata') {
        reacoes[npcId] = { postura: 'apoiador', dialogoAtualizado: perfis.apoiador };
      } else if (perfis.cauteloso) {
        reacoes[npcId] = { postura: 'cauteloso', dialogoAtualizado: perfis.cauteloso };
      }
    }
    return reacoes;
  }
}
