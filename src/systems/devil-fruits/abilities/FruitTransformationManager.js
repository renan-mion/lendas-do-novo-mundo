import { EVENTOS_AKUMA } from '../DevilFruitEvents.js';

/**
 * Gerencia transformações Zoan (normal, híbrida, animal/desperta),
 * bônus temporários de atributos e sincronização visual com a aparência.
 */
export class FruitTransformationManager {
  constructor(bus = null) {
    this.bus = bus;
  }

  registrarTransformacaoDisponivel(jogador, fruta) {
    if (!fruta?.transformacao) return null;
    jogador.estadoTransformacao = {
      disponivel: true,
      ativa: false,
      formaAtual: 'humana',
      transformacaoId: fruta.transformacao.id,
      nomeForma: fruta.transformacao.nome,
      paletaCores: structuredClone(fruta.transformacao.paletaCores || fruta.paleta_cores || [])
    };
    return jogador.estadoTransformacao;
  }

  alternarTransformacao(jogador) {
    if (!jogador?.akumaNoMi?.transformacao) {
      return { ok: false, motivo: 'A fruta consumida não possui transformação.' };
    }
    if (!jogador.estadoTransformacao) {
      this.registrarTransformacaoDisponivel(jogador, jogador.akumaNoMi);
    }

    const st = jogador.estadoTransformacao;
    st.ativa = !st.ativa;
    st.formaAtual = st.ativa ? 'hibrida' : 'humana';
    jogador.modoZoan = st.ativa;

    this.bus?.emit(EVENTOS_AKUMA.TRANSFORMACAO_ALTERADA, {
      jogadorNome: jogador.nome,
      ativa: st.ativa,
      formaAtual: st.formaAtual,
      paletaCores: st.paletaCores
    });

    return { ok: true, estado: structuredClone(st) };
  }
}
