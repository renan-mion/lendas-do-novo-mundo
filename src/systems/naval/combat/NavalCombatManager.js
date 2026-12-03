import { NavalCombatState } from './NavalCombatState.js';
import { NavalTurnManager } from './NavalTurnManager.js';
import { NavalTargetResolver } from './NavalTargetResolver.js';
import { NavalDamageCalculator } from './NavalDamageCalculator.js';
import { NavalVictoryResolver } from './NavalVictoryResolver.js';
import { NavalActionResolver } from './NavalActionResolver.js';
import { NavalPursuitManager } from '../encounters/NavalPursuitManager.js';
import { EVENTOS_NAVIOS } from '../../../world/ships/ShipEvents.js';

/**
 * Orquestrador modular do combate naval entre embarcações,
 * com suporte a transição para abordagem corpo a corpo (reutilizando TacticalCombatEngine),
 * fuga calculada, recompensas configuradas e integração com Bounty/Berries/Inventário.
 */
export class NavalCombatManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.shipManager = opcoes.shipManager;
    this.encounterManager = opcoes.encounterManager || null;
    this.playerService = opcoes.playerService || null;
    this.inventorySystem = opcoes.inventorySystem || null;
    this.bountyManager = opcoes.bountyManager || null;
    this.crewBountyManager = opcoes.crewBountyManager || null;
    this.crewSystem = opcoes.crewSystem || null;
    this.reputationSystem = opcoes.reputationSystem || null;
    this.questManager = opcoes.questManager || null;
    this.klabautermannSystem = opcoes.klabautermannSystem || null;
    this.fleetCommandSystem = opcoes.fleetCommandSystem || null;

    this.turnManager = new NavalTurnManager();
    this.targetResolver = new NavalTargetResolver();
    this.damageCalculator = new NavalDamageCalculator();
    this.victoryResolver = new NavalVictoryResolver();
    this.pursuitManager = new NavalPursuitManager();
    this.actionResolver = new NavalActionResolver({
      damageManager: this.shipManager.damageManager,
      damageCalculator: this.damageCalculator,
      targetResolver: this.targetResolver,
      pursuitManager: this.pursuitManager
    });

    this.batalhaAtiva = null;
    this.combatesConcluidosIds = new Set();
  }

  obterBatalhaAtiva() {
    return this.batalhaAtiva;
  }

  iniciarCombate({
    navioJogador,
    naviosInimigos,
    patrulha = null,
    distanciaInicial = 3,
    clima = null,
    regiao = 'East Blue'
  }) {
    const inimigos =
      Array.isArray(naviosInimigos) && naviosInimigos.length > 0
        ? naviosInimigos
        : patrulha?.embarcacoes?.length > 0
        ? patrulha.embarcacoes
        : [this.shipManager.criarEmbarcacaoMundo('barco_patrulha_marinha')];

    this.batalhaAtiva = new NavalCombatState({
      navioJogador: navioJogador || this.shipManager.obterNavioJogador(),
      naviosInimigos: inimigos,
      patrulha,
      distanciaInicial,
      clima,
      regiao
    });

    this.klabautermannSystem?.iniciarBatalhaNaval();
    this.fleetCommandSystem?.iniciarBatalhaNaval();

    this.batalhaAtiva.registrarLog(
      `⚔️ Batalha naval iniciada contra ${patrulha?.nome || inimigos[0].nome}! (Distância: ${this.batalhaAtiva.distancia} milhas)`
    );

    this.bus?.emit(EVENTOS_NAVIOS.COMBATE_NAVAL_INICIADO, {
      batalha: this.batalhaAtiva.toJSON()
    });

    return this.batalhaAtiva;
  }

  executarAcao(acao, opcoes = {}) {
    const estado = this.batalhaAtiva;
    if (!estado || estado.encerrado) {
      return { ok: false, motivo: 'Nenhum combate naval ativo.' };
    }
    if (estado.turnoAtual !== 'jogador') {
      return { ok: false, motivo: 'Aguarde o turno inimigo.' };
    }

    const bonusTrip = this.crewSystem?.obterBonusPassivosNavegacao?.() || {};
    const estagioKlab = this.klabautermannSystem?.obterEstagio?.() || null;

    let resJogador;
    if (acao === 'convocar_frota') {
      if (!this.fleetCommandSystem) {
        return { ok: false, motivo: 'Sistema de Comando da Frota não disponível.' };
      }
      resJogador = this.fleetCommandSystem.convocarApoioNaval(estado);
    } else {
      const opcoesEnriquecidas = {
        ...opcoes,
        bonusAtirador: (opcoes.bonusAtirador || 0) + (bonusTrip.bonusAcertoNaval || 0),
        bonusDanoFixo:
          (opcoes.bonusDanoFixo || 0) +
          (bonusTrip.danoNavalExtra || 0) +
          (estagioKlab?.bonusDanoNaval || 0),
        bonusFugaNaval: (opcoes.bonusFugaNaval || 0) + (bonusTrip.bonusFugaNaval || 0)
      };
      resJogador = this.actionResolver.executarAcaoJogador(estado, acao, opcoesEnriquecidas);
    }
    if (!resJogador.ok) {
      return resJogador;
    }

    this.bus?.emit(EVENTOS_NAVIOS.COMBATE_NAVAL_ACAO, {
      lado: 'jogador',
      resultado: resJogador,
      batalha: estado.toJSON()
    });

    // 1. Verifica fuga
    if (acao === 'tentar_fuga' && resJogador.escapou) {
      estado.encerrado = true;
      estado.resultado = { vitoria: false, fugiu: true };
      this.encounterManager?.concluirComFuga();
      if (this.questManager && this.playerService) {
        this.questManager.avaliarProgresso(
          {
            encontroSobrevivido: {
              tipo: 'fuga_naval',
              patrulhaId: estado.patrulha?.id || null,
              regiao: estado.regiao
            },
            nivelJogador: this.playerService.obterEstado().nivel
          },
          this.playerService,
          this.inventorySystem,
          this.reputationSystem
        );
      }
      this.bus?.emit(EVENTOS_NAVIOS.COMBATE_NAVAL_ENCERRADO, {
        batalha: estado.toJSON(),
        resultado: estado.resultado
      });
      return { ok: true, encerrado: true, fugiu: true, batalha: estado.toJSON() };
    }

    // 2. Verifica transição para abordagem (reutiliza combate tático de tripulações)
    if (acao === 'abordar' && resJogador.abordagemPronta) {
      const unidadesInimigas = this.construirUnidadesAbordagem(estado.patrulha, resJogador.alvo);
      this.bus?.emit(EVENTOS_NAVIOS.ABORDAGEM_SOLICITADA, {
        batalhaId: estado.id,
        alvoNavio: structuredClone(resJogador.alvo),
        patrulha: estado.patrulha ? structuredClone(estado.patrulha) : null,
        unidadesInimigas
      });
      return {
        ok: true,
        abordagemIniciada: true,
        unidadesInimigas,
        batalha: estado.toJSON()
      };
    }

    // 3. Verifica se todos os navios inimigos foram derrotados
    if (estado.obterInimigosVivos().length === 0) {
      return this.finalizarComVitoria({ ...opcoes, viaAbordagem: true });
    }

    // 4. Turno dos navios inimigos (com bônus de evasão do Timoneiro/Vigia)
    this.turnManager.iniciarTurnoInimigo(estado);
    this.actionResolver.executarTurnoInimigos(estado, {
      ...opcoes,
      bonusEvasaoDefensor: (opcoes.bonusEvasaoDefensor || 0) + (bonusTrip.bonusEvasaoNaval || 0)
    });

    // Milagre do Klabautermann se o casco chegou a 0
    if ((estado.navioJogador.cascoAtual ?? 0) <= 0 && this.klabautermannSystem) {
      const milagre = this.klabautermannSystem.tentarMilagreSalvamento(estado.navioJogador);
      if (milagre.ativado) {
        estado.registrarLog(milagre.mensagem);
      }
    }

    // Auto-reparo de turno por Carpinteiro Naval + Klabautermann
    const autoReparo = (bonusTrip.reparoCascoTurno || 0) + (estagioKlab?.autoReparoTurnoNaval || 0);
    if ((estado.navioJogador.cascoAtual ?? 0) > 0 && autoReparo > 0 && estado.navioJogador.cascoAtual < estado.navioJogador.cascoMax) {
      const antes = estado.navioJogador.cascoAtual;
      estado.navioJogador.cascoAtual = Math.min(estado.navioJogador.cascoMax, estado.navioJogador.cascoAtual + autoReparo);
      const curado = estado.navioJogador.cascoAtual - antes;
      if (curado > 0) {
        estado.registrarLog(`🔨 Reparo em combate (Carpinteiro/Klabautermann): +${curado} Casco.`);
      }
    }

    if ((estado.navioJogador.cascoAtual ?? 0) <= 0) {
      estado.encerrado = true;
      estado.resultado = { vitoria: false, derrotado: true };
      estado.registrarLog('💀 Seu navio sofreu danos críticos e recuou para reparos emergenciais!');
      estado.navioJogador.cascoAtual = Math.max(10, Math.round(estado.navioJogador.cascoMax * 0.25));
      this.encounterManager?.encerrarEncontroAtual();
      this.bus?.emit(EVENTOS_NAVIOS.COMBATE_NAVAL_ENCERRADO, {
        batalha: estado.toJSON(),
        resultado: estado.resultado
      });
      return { ok: true, encerrado: true, vitoria: false, batalha: estado.toJSON() };
    }

    this.turnManager.avancarRodada(estado);
    this.bus?.emit(EVENTOS_NAVIOS.COMBATE_NAVAL_TURNO, { batalha: estado.toJSON() });

    return { ok: true, encerrado: false, batalha: estado.toJSON() };
  }

  /**
   * Conclui o combate naval com vitória após batalha de artilharia ou abordagem bem-sucedida.
   */
  finalizarComVitoria(opcoes = {}) {
    const estado = this.batalhaAtiva;
    if (!estado) return null;

    const chaveUnica = estado.patrulha?.id || estado.id;
    if (this.combatesConcluidosIds.has(chaveUnica)) {
      return { ok: false, motivo: 'Recompensa deste combate naval já foi coletada.' };
    }
    this.combatesConcluidosIds.add(chaveUnica);

    const recompensas = this.victoryResolver.gerarRecompensasVitoria(estado, opcoes);
    estado.encerrado = true;
    estado.resultado = { vitoria: true, recompensas };
    estado.registrarLog(
      `🏆 Vitória naval! Saque obtido: +฿ ${recompensas.berries.toLocaleString('pt-BR')}, +${recompensas.suprimentos}% Suprimentos e +${recompensas.xp} XP!`
    );

    const multCrewBerries = this.crewSystem?.obterBonusPassivosNavegacao?.()?.multiplicadorBerries || 1;
    if (multCrewBerries > 1) {
      recompensas.berries = Math.round((recompensas.berries || 0) * multCrewBerries);
    }
    this.klabautermannSystem?.registrarVitoriaNaval(estado.navioJogador);
    this.aplicarRecompensasAoJogador(recompensas);
    if (this.questManager && this.playerService) {
      const naviosDerrotados = (estado.naviosInimigos || []).map((n) => ({
        id: n.id,
        modeloId: n.modeloId,
        tipo: n.tipo,
        patrulhaId: estado.patrulha?.id || null,
        comandanteId: estado.patrulha?.comandante?.id || null
      }));
      this.questManager.avaliarProgresso(
        {
          naviosDerrotados,
          navioAbordado: opcoes.viaAbordagem
            ? {
                id: estado.naviosInimigos?.[0]?.id || estado.id,
                modeloId: estado.naviosInimigos?.[0]?.modeloId,
                tipo: estado.naviosInimigos?.[0]?.tipo,
                patrulhaId: estado.patrulha?.id || null
              }
            : null,
          encontroSobrevivido: {
            tipo: 'vitoria_naval',
            patrulhaId: estado.patrulha?.id || null,
            regiao: estado.regiao
          },
          nivelJogador: this.playerService.obterEstado().nivel
        },
        this.playerService,
        this.inventorySystem,
        this.reputationSystem
      );
    }
    this.encounterManager?.concluirComVitoria();

    this.bus?.emit(EVENTOS_NAVIOS.COMBATE_NAVAL_ENCERRADO, {
      batalha: estado.toJSON(),
      resultado: estado.resultado
    });

    return { ok: true, encerrado: true, vitoria: true, recompensas, batalha: estado.toJSON() };
  }

  finalizarAbordagem(vitoria, opcoes = {}) {
    const estado = this.batalhaAtiva;
    if (!estado) return null;

    if (vitoria) {
      estado.naviosInimigos.forEach((n) => {
        n.cascoAtual = 0;
      });
      return this.finalizarComVitoria({ ...opcoes, viaAbordagem: true });
    }

    estado.encerrado = true;
    estado.resultado = { vitoria: false, derrotadoNaAbordagem: true };
    estado.registrarLog('💀 A equipe de abordagem foi repelida e recuou para o navio!');
    this.encounterManager?.encerrarEncontroAtual();
    this.bus?.emit(EVENTOS_NAVIOS.COMBATE_NAVAL_ENCERRADO, {
      batalha: estado.toJSON(),
      resultado: estado.resultado
    });
    return { ok: true, encerrado: true, vitoria: false, batalha: estado.toJSON() };
  }

  aplicarRecompensasAoJogador(recompensas) {
    if (!this.playerService) return;
    const jogador = this.playerService.obterEstado();
    jogador.berries = (jogador.berries || 0) + (recompensas.berries || 0);
    this.playerService.recuperarRecursos({ suprimentos: recompensas.suprimentos || 0 });

    const navioJog = this.shipManager.obterNavioJogador();
    if (navioJog) {
      navioJog.suprimentos = Math.min(
        navioJog.capacidadeSuprimentos || 100,
        (navioJog.suprimentos || 0) + (recompensas.suprimentos || 0)
      );
      if (!Array.isArray(navioJog.materiais)) navioJog.materiais = [];
      for (const mat of recompensas.materiais || []) {
        const ex = navioJog.materiais.find((m) => m.id === mat.id);
        if (ex) ex.quantidade += mat.quantidade;
        else navioJog.materiais.push(structuredClone(mat));
      }
      if (!Array.isArray(navioJog.itensEspeciais)) navioJog.itensEspeciais = [];
      for (const esp of recompensas.itensEspeciais || []) {
        if (!navioJog.itensEspeciais.includes(esp)) navioJog.itensEspeciais.push(esp);
      }
    }

    if (this.inventorySystem) {
      for (const itemId of [...(recompensas.itens || []), ...(recompensas.equipamentos || [])]) {
        if (this.inventorySystem.obterDefinicaoItem(itemId)) {
          this.inventorySystem.adicionarItem(jogador, itemId, 1);
        } else {
          this.playerService.adicionarItem({ id: itemId, nome: itemId, categoria: 'especial' });
        }
      }
    }

    if (recompensas.xp > 0) {
      this.playerService.concederXp(recompensas.xp);
    }

    if (jogador.faccao === 'pirata' && this.bountyManager) {
      this.bountyManager.registrarEventoNotorio(jogador, {
        tipoEvento: 'ataque_navio_marinha',
        motivo: `Derrotou ${recompensas.patrulhaNome} em combate naval`
      });
      this.crewBountyManager?.sincronizarTripulacao(
        this.crewSystem?.obterEstado()?.membros || [],
        `Vitória naval contra ${recompensas.patrulhaNome}`
      );
      this.reputationSystem?.registrarFeito(
        jogador.faccao,
        15,
        `Vitória naval contra ${recompensas.patrulhaNome}`
      );
    }

    this.playerService.notificarAtualizacao();
  }

  construirUnidadesAbordagem(patrulha, navioAlvo) {
    const nivel = patrulha?.nivelInimigos || navioAlvo?.nivelRecomendado || 2;
    const cmd = patrulha?.comandante || { nome: 'Comandante da Marinha', nivel };
    const unidades = [
      {
        id: 'naval_board_comandante',
        nome: `${cmd.nome} (${cmd.titulo || 'Oficial'})`,
        lado: 'inimigo',
        nivel: cmd.nivel || nivel,
        x: 7,
        y: 4,
        hpAtual: 26 + nivel * 4,
        hpMax: 26 + nivel * 4,
        defesa: 11 + Math.floor(nivel / 3),
        movimentoMax: 5,
        movimentoRestante: 5,
        acaoDisponivel: true,
        usuarioAkuma: false,
        danoBase: 6 + Math.floor(nivel / 2),
        aparencia: {
          corPele: '#e0ac69',
          corCabelo: '#0f172a',
          corRoupa: '#f8fafc',
          corCalca: '#1e293b',
          acessorio: 'bone_marinha'
        },
        racaId: 'humano',
        modoZoan: false,
        status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
      }
    ];

    const qtdMarujos = Math.min(3, Math.max(1, (patrulha?.quantidadeEmbarcacoes || 1) + 1));
    for (let i = 0; i < qtdMarujos; i++) {
      unidades.push({
        id: `naval_board_fuzileiro_${i + 1}`,
        nome: `Fuzileiro Naval #${i + 1}`,
        lado: 'inimigo',
        nivel: Math.max(1, nivel - 1),
        x: 7,
        y: 2 + i * 2,
        hpAtual: 18 + nivel * 2,
        hpMax: 18 + nivel * 2,
        defesa: 10 + Math.floor(nivel / 4),
        movimentoMax: 5,
        movimentoRestante: 5,
        acaoDisponivel: true,
        usuarioAkuma: false,
        danoBase: 5 + Math.floor(nivel / 3),
        aparencia: {
          corPele: '#f1c27d',
          corCabelo: '#334155',
          corRoupa: '#f8fafc',
          corCalca: '#334155',
          acessorio: 'bone_marinha'
        },
        racaId: 'humano',
        modoZoan: false,
        status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
      });
    }

    return unidades;
  }

  serializar() {
    return {
      combatesConcluidosIds: [...this.combatesConcluidosIds]
    };
  }

  restaurar(dados) {
    this.combatesConcluidosIds = new Set(dados?.combatesConcluidosIds || []);
    this.batalhaAtiva = null;
  }
}
