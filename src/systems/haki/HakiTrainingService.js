import { HakiTrainerRegistry } from './training/HakiTrainerRegistry.js';
import { HakiTrainingSession } from './training/HakiTrainingSession.js';
import { HakiTrainingResolver } from './training/HakiTrainingResolver.js';
import { HakiTrainingReward } from './training/HakiTrainingReward.js';
import { EVENTOS_HAKI } from './HakiEvents.js';

export class HakiTrainingService {
  constructor(opcoes = {}) {
    this.trainerRegistry = opcoes.trainerRegistry || new HakiTrainerRegistry(opcoes);
    this.resolver = new HakiTrainingResolver(this.trainerRegistry, opcoes.validator);
    this.reward = new HakiTrainingReward(
      opcoes.unlockResolver,
      opcoes.progressionManager,
      opcoes.abilityResolver
    );
    this.bus = opcoes.bus || null;
    this.historicoTreinos = [];
  }

  listarSessoesDisponiveisParaLocal(jogador, contexto = {}) {
    const sessoes = this.trainerRegistry.listarSessoes({ localId: contexto.localId });
    return sessoes.map((sessao) => {
      const avaliacao = this.resolver.avaliarSessao(jogador, sessao, contexto);
      return {
        sessao,
        elegivel: avaliacao.ok,
        motivo: avaliacao.motivo
      };
    });
  }

  listarSessoesPorNpc(jogador, npcId, contexto = {}) {
    const treinador = this.trainerRegistry.obterTreinadorPorNpc(npcId);
    if (!treinador) return [];
    const sessoes = this.trainerRegistry.listarSessoes({ treinadorId: treinador.id });
    return sessoes.map((sessao) => {
      const avaliacao = this.resolver.avaliarSessao(jogador, sessao, contexto);
      return {
        treinador,
        sessao,
        elegivel: avaliacao.ok,
        motivo: avaliacao.motivo
      };
    });
  }

  executarTreinamento(jogador, sessaoId, contexto = {}) {
    const sessao = this.trainerRegistry.obterSessao(sessaoId);
    const avaliacao = this.resolver.avaliarSessao(jogador, sessao, contexto);
    if (!avaliacao.ok) {
      return { ok: false, motivo: avaliacao.motivo };
    }

    this.bus?.emit(EVENTOS_HAKI.HAKI_TREINAMENTO_INICIADO, {
      sessaoId: sessao.id,
      hakiId: sessao.hakiId,
      treinadorId: avaliacao.treinador.id
    });

    jogador.berries = Math.max(0, (jogador.berries || 0) - (sessao.custoBerries || 0));
    jogador.energiaAtual = Math.max(0, (jogador.energiaAtual || 0) - (sessao.custoEnergia || 0));

    const resRecompensa = this.reward.aplicarRecompensa(jogador, sessao, avaliacao.treinador);
    if (!resRecompensa.ok) {
      return resRecompensa;
    }

    const registro = new HakiTrainingSession({
      sessaoId: sessao.id,
      hakiId: sessao.hakiId,
      tipoSessao: sessao.tipoSessao,
      treinadorId: avaliacao.treinador.id,
      custoBerries: sessao.custoBerries,
      custoEnergia: sessao.custoEnergia,
      xpDominioGanho: sessao.xpDominioConcedido,
      xpPersonagemGanho: sessao.xpPersonagemConcedido
    });

    this.historicoTreinos.push(registro.toJSON());

    const msgBase =
      sessao.tipoSessao === 'desbloqueio'
        ? `✨ Você despertou ${resRecompensa.haki.nome} após treinar com ${avaliacao.treinador.nome}!`
        : `📈 Domínio de ${resRecompensa.haki.nome} aprimorado (Nível ${resRecompensa.haki.nivelDominio} • ${resRecompensa.haki.estagioTitulo})!`;

    const msgHabs =
      resRecompensa.habilidadesDesbloqueadas.length > 0
        ? ` Nova(s) técnica(s): ${resRecompensa.habilidadesDesbloqueadas.map((h) => h.nome).join(', ')}.`
        : '';

    this.bus?.emit(EVENTOS_HAKI.HAKI_TREINAMENTO_CONCLUIDO, {
      registro: registro.toJSON(),
      recompensa: resRecompensa,
      mensagem: `${msgBase}${msgHabs}`
    });

    return {
      ok: true,
      registro: registro.toJSON(),
      recompensa: resRecompensa,
      mensagem: `${msgBase}${msgHabs}`
    };
  }

  serializar() {
    return structuredClone(this.historicoTreinos);
  }

  restaurar(lista = []) {
    this.historicoTreinos = Array.isArray(lista) ? structuredClone(lista) : [];
  }
}
