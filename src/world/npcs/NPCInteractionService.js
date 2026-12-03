/**
 * Constrói diálogos dinâmicos para NPCs incluindo oferta de missões secundárias
 * configuradas em JSON e atualização de relacionamento/estado.
 */
export class NPCInteractionService {
  constructor(npcRegistry, npcStateManager, questManager = null, playerService = null) {
    this.npcRegistry = npcRegistry;
    this.npcStateManager = npcStateManager;
    this.questManager = questManager;
    this.playerService = playerService;
  }

  criarDialogoInteracao(npcInstancia, contexto = {}) {
    const def = this.npcRegistry.obter(npcInstancia.id);
    if (def) {
      this.npcStateManager.registrarInteracao(def, 2);
    }

    const opcoes = (npcInstancia.dialogo?.opcoes || []).map((op) => ({
      rotulo: op.rotulo,
      executar: () => {
        if (op.acao === 'descanso_rapido' && this.playerService) {
          this.playerService.recuperarRecursos({ hp: op.valor || 5 });
          return `${npcInstancia.nome} serviu uma refeição leve (+${op.valor || 5} HP).`;
        }
        return op.resposta || `${npcInstancia.nome} acena com a cabeça.`;
      }
    }));

    const missoesIds = def?.missoesAssociadas || npcInstancia.missoesAssociadas || [];
    if (this.questManager) {
      for (const mId of missoesIds) {
        const disponivel = this.questManager.podeAceitarMissao(mId, contexto);
        if (disponivel) {
          const defMissao = this.questManager.obterDefinicaoMissao(mId);
          opcoes.push({
            rotulo: `📜 Aceitar Missão: ${defMissao.titulo}`,
            unica: true,
            executar: () => {
              this.questManager.aceitarMissao(mId);
              if (def) this.npcStateManager.marcarMissaoOfertada(def, mId);
              return `Nova missão aceita: "${defMissao.titulo}" — ${defMissao.descricao}`;
            }
          });
        }
      }
    }

    const textoSaudacao =
      contexto.ilhaConquistada && def?.dialogos?.posConquista
        ? def.dialogos.posConquista
        : npcInstancia.dialogo?.saudacao || 'Olá, viajante!';

    return {
      titulo: `💬 ${npcInstancia.nome} (${npcInstancia.papel || npcInstancia.ocupacao || 'Morador'})`,
      texto: textoSaudacao,
      opcoes
    };
  }
}
