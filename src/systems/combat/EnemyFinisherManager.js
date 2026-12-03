export const DECISOES_FINALIZACAO = Object.freeze({
  MATAR: 'matar',
  DEIXAR_FUGIR: 'deixar_fugir',
  DEIXAR_INCONSCIENTE: 'deixar_inconsciente'
});

/**
 * Gerencia as decisões pós-vitória sobre inimigos derrotados em combate:
 * - Matar (corpo imóvel com detalhe estilizado discreto)
 * - Deixar fugir (animação de fuga e saída da área, podendo gerar relato futuro)
 * - Deixar inconsciente (caído com indicador Zzz..., sem sangue)
 *
 * Impede finalizar o mesmo inimigo mais de uma vez e registra consequências persistentes
 * integradas aos sistemas existentes (Reputação, Notoriedade/Bounty e histórico de sobreviventes).
 */
export class EnemyFinisherManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.reputationSystem = opcoes.reputationSystem || null;
    this.bountyManager = opcoes.bountyManager || null;

    this.registroDecisoes = [];
    this.inimigosFinalizadosIds = new Set();
    this.sobreviventesFugitivos = [];
  }

  vincularServicos({ reputationSystem, bountyManager }) {
    if (reputationSystem) this.reputationSystem = reputationSystem;
    if (bountyManager) this.bountyManager = bountyManager;
  }

  jaFoiFinalizado(inimigoUid) {
    return this.inimigosFinalizadosIds.has(inimigoUid);
  }

  aplicarDecisao(inimigo, decisao, contexto = {}) {
    if (!inimigo) {
      return { ok: false, motivo: 'Inimigo inválido.' };
    }

    if (!Object.values(DECISOES_FINALIZACAO).includes(decisao)) {
      return { ok: false, motivo: `Decisão de finalização inválida: ${decisao}.` };
    }

    const uid = contexto.chaveUnica || `${contexto.combateId || 'cmb'}:${inimigo.id}`;
    if (this.inimigosFinalizadosIds.has(uid)) {
      return { ok: false, motivo: `${inimigo.nome} já recebeu uma decisão de finalização.` };
    }

    this.inimigosFinalizadosIds.add(uid);
    inimigo.estadoFinal = decisao;

    const entrada = {
      uid,
      inimigoId: inimigo.id,
      nome: inimigo.nome,
      faccaoInimigo: inimigo.faccao || (contexto.tipoEncontro === 'patrulha_marinha' ? 'marinheiro' : 'pirata'),
      decisao,
      ilhaId: contexto.ilhaId || null,
      x: inimigo.x,
      y: inimigo.y,
      registradoEm: new Date().toISOString()
    };

    this.registroDecisoes.push(entrada);

    const jogador = contexto.jogador || null;
    const faccaoJogador = jogador?.faccao || 'pirata';

    if (decisao === DECISOES_FINALIZACAO.MATAR) {
      if (this.reputationSystem) {
        this.reputationSystem.registrarFeito(
          faccaoJogador,
          4,
          `Eliminou ${inimigo.nome} sem piedade`
        );
      }
      if (jogador && faccaoJogador === 'pirata' && this.bountyManager && entrada.faccaoInimigo === 'marinheiro') {
        this.bountyManager.registrarEventoNotorio(jogador, {
          tipoEvento: 'evento_notorio',
          motivo: `Eliminou oficial/soldado da Marinha (${inimigo.nome})`
        });
      }
    } else if (decisao === DECISOES_FINALIZACAO.DEIXAR_FUGIR) {
      this.sobreviventesFugitivos.push({
        uid,
        inimigoId: inimigo.id,
        nome: inimigo.nome,
        faccaoInimigo: entrada.faccaoInimigo,
        ilhaId: entrada.ilhaId,
        podeInformarFaccao: true,
        fugiuEm: entrada.registradoEm
      });
    } else if (decisao === DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE) {
      if (this.reputationSystem) {
        this.reputationSystem.registrarFeito(
          faccaoJogador,
          2,
          `Imobilizou ${inimigo.nome} sem letalidade`
        );
      }
    }

    this.bus?.emit('combate:inimigo_finalizado', { entrada, inimigo });
    return { ok: true, entrada };
  }

  aplicarDecisoesLote(mapaDecisoes = [], contexto = {}) {
    const resultados = [];
    for (const { inimigo, decisao } of mapaDecisoes) {
      const res = this.aplicarDecisao(inimigo, decisao, contexto);
      resultados.push(res);
    }
    return resultados;
  }

  serializar() {
    return {
      registroDecisoes: structuredClone(this.registroDecisoes),
      inimigosFinalizadosIds: [...this.inimigosFinalizadosIds],
      sobreviventesFugitivos: structuredClone(this.sobreviventesFugitivos)
    };
  }

  restaurar(dadosSalvos) {
    this.registroDecisoes = Array.isArray(dadosSalvos?.registroDecisoes)
      ? structuredClone(dadosSalvos.registroDecisoes)
      : [];
    this.inimigosFinalizadosIds = new Set(
      Array.isArray(dadosSalvos?.inimigosFinalizadosIds) ? dadosSalvos.inimigosFinalizadosIds : []
    );
    this.sobreviventesFugitivos = Array.isArray(dadosSalvos?.sobreviventesFugitivos)
      ? structuredClone(dadosSalvos.sobreviventesFugitivos)
      : [];
  }
}
