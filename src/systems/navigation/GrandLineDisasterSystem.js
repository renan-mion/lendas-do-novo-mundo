import disastersData from '../../data/world/grand_line_disasters.json';

/**
 * Gerencia Desastres Marítimos e Clima Extremo da Grand Line (D&DF Expanded Handbook):
 * - Aqua Laguna, Knock Up Stream, Calm Belt (Reis dos Mares), Corrente Tarai,
 *   Névoa do Triângulo Florian e Mar Incandescente do Novo Mundo
 * - Integração direta com Casco de Kairoseki (anula Reis dos Mares),
 *   Papéis da Tripulação (Navegador/Timoneiro), Klabautermann e Log Médico.
 */
export class GrandLineDisasterSystem {
  constructor(bus = null, dadosCustom = null) {
    this.bus = bus;
    const fonte = dadosCustom || disastersData;
    this.climasExtremos = structuredClone(fonte.climasExtremos || []);
    this.desastres = structuredClone(fonte.desastres || []);
    this.historicoDesastres = [];
  }

  listarClimasExtremos() {
    return structuredClone(this.climasExtremos);
  }

  listarDesastres(regiao = null) {
    if (!regiao) return structuredClone(this.desastres);
    return this.desastres
      .filter((d) => !d.regioes || d.regioes.includes(regiao))
      .map((d) => structuredClone(d));
  }

  obterDesastre(desastreId) {
    const d = this.desastres.find((item) => item.id === desastreId);
    return d ? structuredClone(d) : null;
  }

  sortearClimaExtremo(regiao = 'East Blue', rng = Math.random) {
    const ehGrandLine = String(regiao).toLowerCase().includes('grand line') || String(regiao).toLowerCase().includes('calm');
    if (!ehGrandLine && rng() > 0.2) return null;
    if (String(regiao).toLowerCase().includes('calm')) {
      return structuredClone(this.climasExtremos.find((c) => c.id === 'calmaria_mortal') || this.climasExtremos[0]);
    }
    return structuredClone(this.climasExtremos[Math.floor(rng() * this.climasExtremos.length)]);
  }

  /**
   * Avalia se um desastre marítimo explode durante a travessia e retorna diálogo obrigatório
   * pronto para o MaritimeEventManager / HUD.
   */
  criarEventoDesastre(desastreId, contexto = {}) {
    const desastre = this.obterDesastre(desastreId);
    if (!desastre) return null;

    const {
      jogador,
      shipService,
      crewSystem,
      klabautermannSystem,
      medicalLogSystem,
      inventorySystem,
      rng = Math.random
    } = contexto;

    const navio = shipService?.obterEstado?.() || { cascoAtual: 100, cascoMax: 100, suprimentos: 100, melhorias: {} };
    const bonusCrew = crewSystem?.obterBonusPassivosNavegacao?.() || {};
    const temTimoneiro = (crewSystem?.obterEstado?.().membros || []).some(
      (m) => m.papelOficialId === 'helmsman' || m.funcao === 'timoneiro'
    );
    const temNavegador = (crewSystem?.obterEstado?.().membros || []).some(
      (m) => m.papelOficialId === 'navigator' || m.funcao === 'navegador'
    );
    const temMedico = (crewSystem?.obterEstado?.().membros || []).some(
      (m) => m.papelOficialId === 'doctor' || m.funcao === 'medico'
    );
    const temCascoKairoseki = Boolean(navio.melhorias?.cascoKairoseki);
    const estagioKlab = klabautermannSystem?.obterEstagio?.()?.nivel || 0;

    const opcoes = [];

    // Opção especial: Casco de Kairoseki atravessa Calm Belt sem sofrer arranhão!
    if (desastre.anuladoPorCascoKairoseki && temCascoKairoseki) {
      opcoes.push({
        rotulo: '⛓️ Deslizar em silêncio com o Casco de Kairoseki (Sem Dano!)',
        resolverEvento: true,
        executar: () => {
          this.historicoDesastres.push({ id: desastre.id, desfecho: 'kairoseki_imune' });
          return '⛓️ O revestimento de Kairoseki ocultou a quilha! Os Reis dos Mares passaram sob o navio sem notar sua presença.';
        }
      });
    }

    // Opção 1: Manobra tática / desvio (custa suprimentos reduzidos por Navegador/Timoneiro)
    const gastoDesvio = Math.max(2, desastre.gastoSuprimentosDesvio - (temNavegador ? 2 : 0) - (temTimoneiro ? 1 : 0));
    const podeDesviar = (navio.suprimentos || 0) >= gastoDesvio;
    opcoes.push({
      rotulo: podeDesviar
        ? `☸️ Manobra de Evasão Máxima (-${gastoDesvio} Suprimentos${temTimoneiro ? ' • Bônus Timoneiro' : ''})`
        : `☸️ Manobra de Evasão — Indisponível (Requer ${gastoDesvio} Suprimentos)`,
      desabilitada: !podeDesviar,
      resolverEvento: true,
      executar: () => {
        shipService?.consumirSuprimentos?.(gastoDesvio);
        if (jogador && shipService) jogador.suprimentos = shipService.obterEstado().suprimentos;
        this.historicoDesastres.push({ id: desastre.id, desfecho: 'evadido' });
        return `☸️ Manobra precisa! Você contornou ${desastre.nome} gastando ${gastoDesvio} de Suprimentos.`;
      }
    });

    // Opção 2: Enfrentar de frente (pode render recompensas no Knock Up Stream / Triângulo Florian)
    const reducaoDano = (temTimoneiro ? 6 : 0) + (temNavegador ? 4 : 0) + estagioKlab * 3;
    const danoFinal = Math.max(4, desastre.danoCascoBase - reducaoDano);

    opcoes.push({
      rotulo: desastre.recompensaBerriesAudacia
        ? `🔥 Enfrentar ${desastre.nome} de Frente (-${danoFinal} Casco • Chance de Tesouro!)`
        : `🛡️ Segurar o Leme e Atravessar (-${danoFinal} Casco)`,
      resolverEvento: true,
      executar: () => {
        navio.cascoAtual = Math.max(5, (navio.cascoAtual ?? 100) - danoFinal);
        shipService?.notificarAtualizacao?.();
        const logs = [`${desastre.icone} O navio atravessou ${desastre.nome} sofrendo -${danoFinal} Casco.`];

        if (desastre.recompensaBerriesAudacia && jogador) {
          jogador.berries = (jogador.berries || 0) + desastre.recompensaBerriesAudacia;
          logs.push(`💰 Relíquias resgatadas das correntes: +฿ ${desastre.recompensaBerriesAudacia.toLocaleString('pt-BR')}!`);
        }
        if (desastre.recompensaDialId && jogador && inventorySystem) {
          inventorySystem.adicionarItem(jogador, desastre.recompensaDialId, 1);
          logs.push(`🐚 Um ${desastre.recompensaDialId} caiu das nuvens diretamente no convés!`);
        }
        if (desastre.riscoDoencaId && jogador && medicalLogSystem) {
          const resDoenca = medicalLogSystem.contrairDoenca(jogador, desastre.riscoDoencaId, {
            temMedicoBordo: temMedico,
            rng
          });
          if (resDoenca?.mensagem) logs.push(resDoenca.mensagem);
        }

        this.historicoDesastres.push({ id: desastre.id, desfecho: 'atravessado', danoFinal });
        return logs.join(' ');
      }
    });

    return {
      id: `desastre_${desastre.id}`,
      tipoDialogo: 'evento_obrigatorio',
      obrigatorio: true,
      permiteFechar: false,
      desastreId: desastre.id,
      titulo: `${desastre.icone} DESASTRE MARÍTIMO: ${desastre.nome}!`,
      texto: desastre.descricao,
      opcoes
    };
  }

  serializar() {
    return { historicoDesastres: structuredClone(this.historicoDesastres) };
  }

  restaurar(dados) {
    this.historicoDesastres = Array.isArray(dados?.historicoDesastres)
      ? structuredClone(dados.historicoDesastres)
      : [];
  }
}
