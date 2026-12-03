import { CrewBountyRules } from './CrewBountyRules.js';
import { CrewBountyCalculator } from './CrewBountyCalculator.js';
import { EVENTOS_BOUNTY } from '../../bounty/BountyEvents.js';

/**
 * Gerencia as recompensas individuais de cada membro da tripulação,
 * histórico de participação e dados para geração de cartazes de procurado dos tripulantes.
 */
export class CrewBountyManager {
  constructor(bountyManager, bus = null, configCustom = null) {
    this.bountyManager = bountyManager;
    this.bus = bus;
    this.rules = new CrewBountyRules(configCustom);
    this.calculator = new CrewBountyCalculator(this.rules);
    this.registrosMembros = new Map();
  }

  obterOuInicializarMembro(membro) {
    if (!this.registrosMembros.has(membro.id)) {
      this.registrosMembros.set(membro.id, {
        membroId: membro.id,
        nome: membro.nome,
        funcao: membro.funcao || 'tripulante',
        recompensa: 0,
        participacoesAventura: 1,
        conquistasImportantes: 0,
        acoesRelevantes: 0,
        ultimaAtualizacao: null,
        motivoAtualizacao: 'Recrutado recentemente',
        aparencia: structuredClone(membro.aparencia || {})
      });
    }
    return this.registrosMembros.get(membro.id);
  }

  sincronizarTripulacao(membros = [], motivo = 'Atualização de notoriedade do bando') {
    const capBounty = this.bountyManager.obterRecompensaCapitao();
    const resultados = [];

    for (const membro of membros) {
      const reg = this.obterOuInicializarMembro(membro);
      reg.nome = membro.nome;
      reg.funcao = membro.funcao || reg.funcao;

      const anterior = reg.recompensa;
      const nova = this.calculator.calcularRecompensaMembro(membro, {
        recompensaCapitao: capBounty,
        participacoesAventura: reg.participacoesAventura,
        conquistasImportantes: reg.conquistasImportantes,
        acoesRelevantes: reg.acoesRelevantes
      });

      if (nova !== anterior) {
        reg.recompensa = nova;
        reg.ultimaAtualizacao = new Date().toISOString();
        reg.motivoAtualizacao = motivo;

        if (nova > anterior) {
          this.bountyManager.history.adicionar({
            alvoTipo: 'tripulante',
            alvoId: membro.id,
            alvoNome: membro.nome,
            tipoEvento: 'recompensa_tripulante',
            motivo,
            valorAnterior: anterior,
            aumento: nova - anterior,
            valorNovo: nova
          });
        }

        this.bus?.emit(EVENTOS_BOUNTY.RECOMPENSA_TRIPULANTE_ATUALIZADA, {
          membroId: membro.id,
          nome: membro.nome,
          valorAnterior: anterior,
          valorNovo: nova,
          motivo
        });
      }

      resultados.push(structuredClone(reg));
    }

    return resultados;
  }

  registrarParticipacaoConquista(membros = [], ilhaNome = 'Ilha') {
    for (const m of membros) {
      const reg = this.obterOuInicializarMembro(m);
      reg.participacoesAventura += 1;
      reg.conquistasImportantes += 1;
    }
    return this.sincronizarTripulacao(membros, `Participou da conquista de ${ilhaNome}`);
  }

  registrarAcaoRelevante(membro, motivoAcao = 'Feito notório em combate') {
    const reg = this.obterOuInicializarMembro(membro);
    reg.acoesRelevantes += 1;
    return this.sincronizarTripulacao([membro], motivoAcao)[0];
  }

  obterRecompensaMembro(membroId) {
    return this.registrosMembros.get(membroId)?.recompensa ?? 0;
  }

  listarCartazesTripulacao() {
    const lista = [];
    for (const reg of this.registrosMembros.values()) {
      lista.push({
        alvoTipo: 'tripulante',
        alvoId: reg.membroId,
        cabecalho: 'PROCURADO',
        subtitulo: 'VIVO OU MORTO',
        nome: reg.nome,
        alcunha: reg.funcao.toUpperCase(),
        recompensa: reg.recompensa,
        moedaSimbolo: '฿',
        retratoDados: {
          racaId: 'humano',
          aparencia: structuredClone(reg.aparencia || {})
        },
        ultimaAtualizacao: reg.ultimaAtualizacao,
        motivoAtualizacao: reg.motivoAtualizacao
      });
    }
    return lista;
  }

  serializar() {
    const obj = {};
    for (const [id, reg] of this.registrosMembros.entries()) {
      obj[id] = structuredClone(reg);
    }
    return obj;
  }

  restaurar(dadosSalvos) {
    this.registrosMembros.clear();
    if (!dadosSalvos || typeof dadosSalvos !== 'object') return;
    for (const [id, reg] of Object.entries(dadosSalvos)) {
      this.registrosMembros.set(id, structuredClone(reg));
    }
  }
}
