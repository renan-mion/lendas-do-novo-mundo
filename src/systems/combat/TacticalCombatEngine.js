import { CombatBoard } from './CombatBoard.js';
import { KnockbackAndEnvironmentSystem } from './KnockbackAndEnvironmentSystem.js';
import { DamageAndAbilitySystem } from './DamageAndAbilitySystem.js';
import { EnemyAISystem } from './EnemyAISystem.js';
import { UniversalFeaturesService } from './UniversalFeaturesService.js';
import { SpecialReactionsManager } from './SpecialReactionsManager.js';
import { FeatManager } from '../progression/FeatManager.js';
import { SubclassManager } from '../progression/SubclassManager.js';
import { BackgroundAndDreamService } from '../character/BackgroundAndDreamService.js';
import { DialSystem } from '../equipment/DialSystem.js';
import { SeastoneSystem } from '../equipment/SeastoneSystem.js';
import { MedicalLogSystem } from '../medical/MedicalLogSystem.js';

/**
 * Orquestrador puro das regras de combate tático por turnos.
 * Integra Universal Features (Dream Points, Healing Surge, I Won't Abandon My Dreams)
 * e Special Reactions (Jogador e Chefes) mantendo execução determinística para testes.
 */
export class TacticalCombatEngine {
  constructor(larguraGrid = 10, alturaGrid = 10, boardCustom = null) {
    this.board = boardCustom || new CombatBoard(larguraGrid, alturaGrid);
    this.knockbackSystem = new KnockbackAndEnvironmentSystem(this.board);
    this.universalFeatures = new UniversalFeaturesService();
    this.specialReactions = new SpecialReactionsManager(this.board);
    this.featManager = new FeatManager();
    this.subclassManager = new SubclassManager();
    this.identityService = new BackgroundAndDreamService();
    this.dialSystem = new DialSystem();
    this.seastoneSystem = new SeastoneSystem();
    this.medicalLogSystem = new MedicalLogSystem();
    this.abilitySystem = new DamageAndAbilitySystem(
      this.board,
      this.knockbackSystem,
      null,
      this.universalFeatures
    );
    this.aiSystem = new EnemyAISystem(this.board);

    this.unidades = [];
    this.turnoAtual = 'jogador';
    this.acaoSelecionada = { tipo: 'mover', dados: null };
    this.tipoEncontro = 'patrulha_marinha';
  }

  iniciarBatalha(
    jogadorEstado,
    tipoEncontro = 'patrulha_marinha',
    rng = Math.random,
    unidadesInimigasCustom = null,
    opcoes = {}
  ) {
    this.tipoEncontro = tipoEncontro;
    if (!opcoes.preservarTabuleiro) {
      this.board.gerarArena(tipoEncontro, rng);
    }
    this.turnoAtual = 'jogador';
    this.acaoSelecionada = { tipo: 'mover', dados: null };

    const posJog = opcoes.posicaoJogador || { x: 2, y: 5 };
    const unidadeJogador = {
      id: 'jogador',
      nome: jogadorEstado.nome,
      nivel: jogadorEstado.nivel || 1,
      classe: jogadorEstado.classe || { id: 'brigao', nome: 'Brigão' },
      subclasse: structuredClone(jogadorEstado.subclasse || null),
      subraca: structuredClone(jogadorEstado.subraca || null),
      background: structuredClone(jogadorEstado.background || null),
      sonho: structuredClone(jogadorEstado.sonho || null),
      talentos: structuredClone(jogadorEstado.talentos || []),
      sulongAtivo: false,
      sulongUsadoNoCombate: false,
      lado: 'jogador',
      x: posJog.x,
      y: posJog.y,
      hpAtual: jogadorEstado.hpAtual,
      hpMax: jogadorEstado.hpMax,
      energiaAtual: jogadorEstado.energiaAtual,
      energiaMax: jogadorEstado.energiaMax,
      defesa: jogadorEstado.defesa,
      movimentoMax: jogadorEstado.movimento,
      movimentoRestante: jogadorEstado.movimento,
      acaoDisponivel: true,
      podeNadar: jogadorEstado.podeNadar ?? !jogadorEstado.akumaNoMi,
      equipamentos: structuredClone(jogadorEstado.equipamentos || {}),
      inventario: structuredClone(jogadorEstado.inventario || []),
      cargasDials: structuredClone(jogadorEstado.cargasDials || {}),
      dialAbsorcaoAtivo: null,
      doencasAtivas: structuredClone(jogadorEstado.doencasAtivas || []),
      usuarioAkuma: Boolean(jogadorEstado.akumaNoMi),
      akumaNoMi: jogadorEstado.akumaNoMi || null,
      haki: jogadorEstado.haki || [],
      habilidades: jogadorEstado.habilidades || [],
      atributos: jogadorEstado.atributos || { forca: 12, destreza: 12, constituicao: 12 },
      aparencia: jogadorEstado.aparencia,
      racaId: jogadorEstado.raca?.id || 'humano',
      modoZoan: false,
      status: {
        esquivaGarantida: false,
        cargasEsquiva: 0,
        armamentoAtivo: false,
        atordoado: false
      }
    };

    this.universalFeatures.inicializarUnidadeCombate(unidadeJogador, jogadorEstado);
    this.specialReactions.inicializarUnidadeJogador(unidadeJogador, jogadorEstado);
    if (opcoes.posturaReacao) {
      unidadeJogador.posturaReacao = opcoes.posturaReacao;
    }

    const inimigos = Array.isArray(unidadesInimigasCustom) && unidadesInimigasCustom.length > 0
      ? structuredClone(unidadesInimigasCustom)
      : this.criarInimigos(jogadorEstado.faccao, tipoEncontro);

    for (const ini of inimigos) {
      this.specialReactions.inicializarUnidadeChefe(ini);
    }

    this.unidades = [unidadeJogador, ...inimigos];
    return this.unidades;
  }

  criarInimigos(faccaoJogador = 'pirata', tipoEncontro = 'patrulha_marinha') {
    if (tipoEncontro === 'fera_marinha') {
      return [
        {
          id: 'fera_marinha_chefe',
          nome: 'Rei dos Mares Jovem',
          lado: 'inimigo',
          faccao: 'criatura',
          categoriaInimigo: 'chefe_pirata',
          x: 7,
          y: 4,
          hpAtual: 38,
          hpMax: 38,
          defesa: 12,
          movimentoMax: 5,
          movimentoRestante: 5,
          acaoDisponivel: true,
          usuarioAkuma: false,
          danoBase: 8,
          aparencia: { corPele: '#0ea5e9', corCabelo: '#0369a1', corRoupa: '#0284c7', corCalca: '#075985', acessorio: 'nenhum' },
          racaId: 'homem_peixe',
          modoZoan: false,
          status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
        },
        {
          id: 'fera_marinha_tentaculo',
          nome: 'Fera Marinha Menor',
          lado: 'inimigo',
          faccao: 'criatura',
          categoriaInimigo: 'pirata',
          x: 7,
          y: 6,
          hpAtual: 24,
          hpMax: 24,
          defesa: 10,
          movimentoMax: 5,
          movimentoRestante: 5,
          acaoDisponivel: true,
          usuarioAkuma: false,
          danoBase: 6,
          aparencia: { corPele: '#14b8a6', corCabelo: '#0f766e', corRoupa: '#0d9488', corCalca: '#115e59', acessorio: 'nenhum' },
          racaId: 'homem_peixe',
          modoZoan: false,
          status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
        }
      ];
    }

    const ehPirata = faccaoJogador === 'pirata';
    const tituloChefe = ehPirata ? 'Capitão da Marinha' : 'Capitão Pirata';
    const tituloSoldado = ehPirata ? 'Fuzileiro Naval' : 'Marujo Pirata';
    const corUniforme = ehPirata ? '#f8fafc' : '#991b1b';
    const acessorio = ehPirata ? 'bone_marinha' : 'bandana';

    return [
      {
        id: 'inimigo_chefe',
        nome: tituloChefe,
        lado: 'inimigo',
        faccao: ehPirata ? 'marinheiro' : 'pirata',
        categoriaInimigo: ehPirata ? 'oficial_marinha' : 'chefe_pirata',
        x: 7,
        y: 4,
        hpAtual: 34,
        hpMax: 34,
        defesa: 12,
        movimentoMax: 5,
        movimentoRestante: 5,
        acaoDisponivel: true,
        usuarioAkuma: tipoEncontro === 'abordagem_naval',
        danoBase: 7,
        aparencia: { corPele: '#e0ac69', corCabelo: '#0f172a', corRoupa: corUniforme, corCalca: '#1e293b', acessorio },
        racaId: 'humano',
        modoZoan: false,
        status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
      },
      {
        id: 'inimigo_soldado_1',
        nome: `${tituloSoldado} A`,
        lado: 'inimigo',
        faccao: ehPirata ? 'marinheiro' : 'pirata',
        categoriaInimigo: ehPirata ? 'soldado_marinha' : 'pirata',
        x: 7,
        y: 6,
        hpAtual: 20,
        hpMax: 20,
        defesa: 10,
        movimentoMax: 5,
        movimentoRestante: 5,
        acaoDisponivel: true,
        usuarioAkuma: false,
        danoBase: 5,
        aparencia: { corPele: '#f1c27d', corCabelo: '#334155', corRoupa: corUniforme, corCalca: '#334155', acessorio },
        racaId: 'humano',
        modoZoan: false,
        status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
      }
    ];
  }

  obterJogador() {
    return this.unidades.find((u) => u.id === 'jogador') || null;
  }

  obterUnidadeEm(x, y) {
    return this.unidades.find((u) => u.hpAtual > 0 && u.x === x && u.y === y) || null;
  }

  selecionarAcao(tipo, dados = null) {
    if (this.turnoAtual !== 'jogador') return;
    this.acaoSelecionada = { tipo, dados };
  }

  alternarPontoSonho() {
    if (this.turnoAtual !== 'jogador') {
      return { sucesso: false, ativo: false, log: 'Apenas no seu turno.' };
    }
    return this.universalFeatures.alternarPontoSonho(this.obterJogador());
  }

  executarSurtoCura(rng = Math.random) {
    if (this.turnoAtual !== 'jogador') {
      return { sucesso: false, log: 'Surto de Cura só pode ser usado no seu turno.' };
    }
    return this.universalFeatures.executarSurtoCura(this.obterJogador(), rng);
  }

  prepararAbsorcaoDial(dialId) {
    if (this.turnoAtual !== 'jogador') {
      return { ok: false, motivo: 'Dials só podem ser preparados no seu turno.' };
    }
    return this.dialSystem.prepararAbsorcao(this.obterJogador(), dialId);
  }

  usarDial(dialId, alvoIdOuCoord = null) {
    if (this.turnoAtual !== 'jogador') {
      return { sucesso: false, logs: ['Aguarde seu turno para disparar um Dial.'] };
    }
    const jogador = this.obterJogador();
    const def = this.dialSystem.obterDefinicao(dialId);
    if (!def) return { sucesso: false, logs: ['Dial inválido.'] };

    if (def.tipoEfeito === 'impulso_movimento') {
      return this.dialSystem.executarDial(jogador, dialId, null, this.unidades, this.knockbackSystem);
    }

    if (!jogador.acaoDisponivel) {
      return { sucesso: false, logs: ['Você já usou sua ação neste turno.'] };
    }

    let alvo = null;
    if (alvoIdOuCoord && typeof alvoIdOuCoord === 'object' && 'x' in alvoIdOuCoord) {
      alvo = this.obterUnidadeEm(alvoIdOuCoord.x, alvoIdOuCoord.y);
    } else if (typeof alvoIdOuCoord === 'string') {
      alvo = this.unidades.find((u) => u.id === alvoIdOuCoord && u.hpAtual > 0);
    } else {
      // Seleciona o inimigo vivo mais próximo dentro do alcance do Dial
      const inimigos = this.unidades
        .filter((u) => u.lado === 'inimigo' && u.hpAtual > 0)
        .map((u) => ({ u, d: Math.abs(u.x - jogador.x) + Math.abs(u.y - jogador.y) }))
        .sort((a, b) => a.d - b.d);
      alvo = inimigos[0]?.u || null;
    }

    return this.dialSystem.executarDial(jogador, dialId, alvo, this.unidades, this.knockbackSystem);
  }

  ativarSulong() {
    if (this.turnoAtual !== 'jogador') {
      return { sucesso: false, log: 'Forma Sulong só pode ser ativada no seu turno.' };
    }
    return this.universalFeatures.ativarSulong(this.obterJogador());
  }

  definirPosturaReacao(postura) {
    const jogador = this.obterJogador();
    if (!jogador) return false;
    jogador.posturaReacao = postura;
    return true;
  }

  tentarNaoAbandonarSonhos(rng = Math.random) {
    const jogador = this.obterJogador();
    const res = this.universalFeatures.tentarNaoAbandonarSonhos(jogador, rng);
    if (res.sucesso && jogador) {
      this.restaurarTurnoAposSobrevivencia(jogador);
    }
    return res;
  }

  usarPontoSonhoParaSobreviver() {
    const jogador = this.obterJogador();
    const res = this.universalFeatures.usarPontoSonhoEmTesteMorte(jogador);
    if (res.sucesso && jogador) {
      this.restaurarTurnoAposSobrevivencia(jogador);
    }
    return res;
  }

  restaurarTurnoAposSobrevivencia(jogador) {
    jogador.movimentoRestante = jogador.movimentoMax;
    jogador.acaoDisponivel = true;
    this.specialReactions.reiniciarRodada(this.unidades);
    this.turnoAtual = 'jogador';
    this.acaoSelecionada = { tipo: 'mover', dados: null };
  }

  calcularCelulasValidas() {
    const jogador = this.obterJogador();
    if (!jogador || !this.acaoSelecionada) return [];

    const { tipo, dados } = this.acaoSelecionada;
    if (tipo === 'mover') {
      return this.board.calcularCelulasMovimento(jogador, (x, y) => this.obterUnidadeEm(x, y));
    }
    if ((tipo === 'atacar' || tipo === 'poder') && jogador.acaoDisponivel) {
      let alcance = dados ? (dados.alcance ?? 1) : 1;
      if (tipo === 'poder' && alcance >= 2) {
        const bonusAlcFeat = this.featManager.obterModificadoresCombate(jogador).bonusAlcanceDistancia || 0;
        const bonusAlcSub = this.subclassManager.obterModificadoresCombate(jogador).bonusAlcanceDistancia || 0;
        alcance += bonusAlcFeat + bonusAlcSub;
      }
      const permiteSelf =
        tipo === 'poder' &&
        (dados?.efeito_visual === 'transformacao' || dados?.padrao_area === 'ao_redor');
      return this.board.calcularCelulasAlcance(jogador, alcance, permiteSelf);
    }
    return [];
  }

  aplicarReacoesDeChefes(jogador, alvosImpactados = [], logs = [], rng = Math.random) {
    const reacoesChefes = [];
    for (const item of alvosImpactados) {
      const chefe = item.alvo;
      if (!chefe?.reacoesEspeciaisChefe) continue;

      // Restaura temporariamente o dano antes de avaliar se o chefe reduziu o impacto
      const hpPosGolpe = chefe.hpAtual;
      const hpPreGolpe = Math.min(chefe.hpMax, hpPosGolpe + (item.dano || 0));
      if (hpPreGolpe <= 0) continue;

      chefe.hpAtual = hpPreGolpe;
      const reacao = this.specialReactions.processarReacaoChefe({
        chefe,
        atacante: jogador,
        danoOriginal: item.dano || 0,
        bloqueadoPorLogia: Boolean(item.bloqueadoPorLogia),
        obterUnidadeEm: (x, y) => this.obterUnidadeEm(x, y),
        rng
      });

      const danoFinal = reacao.disparada ? reacao.danoFinal : item.dano || 0;
      chefe.hpAtual = Math.max(0, hpPreGolpe - danoFinal);

      if (reacao.disparada) {
        reacoesChefes.push(reacao);
        if (reacao.log) logs.push(reacao.log);
      }
    }
    return reacoesChefes;
  }

  executarJogadaCelula(gx, gy, rng = Math.random) {
    if (this.turnoAtual !== 'jogador' || !this.acaoSelecionada) {
      return { executada: false };
    }

    const jogador = this.obterJogador();
    if (!jogador || jogador.hpAtual <= 0) {
      return { executada: false, logs: ['Personagem derrotado não pode agir!'] };
    }
    const validas = this.calcularCelulasValidas();
    if (!validas.some((c) => c.x === gx && c.y === gy)) {
      return { executada: false };
    }

    const { tipo, dados } = this.acaoSelecionada;
    if (tipo === 'mover') {
      const caminho =
        typeof this.board.encontrarCaminhoMovimento === 'function'
          ? this.board.encontrarCaminhoMovimento(jogador, gx, gy, (x, y) => this.obterUnidadeEm(x, y))
          : null;

      const passos = caminho && caminho.length > 0 ? caminho : [{ x: gx, y: gy }];
      const custoMov = caminho && caminho.length > 0
        ? caminho.length
        : Math.abs(gx - jogador.x) + Math.abs(gy - jogador.y);

      if (custoMov > jogador.movimentoRestante) {
        return { executada: false, logs: ['Destino fora do alcance de movimentação!'] };
      }

      const origem = { x: jogador.x, y: jogador.y };
      jogador.x = gx;
      jogador.y = gy;
      jogador.movimentoRestante = Math.max(0, jogador.movimentoRestante - custoMov);
      return {
        executada: true,
        tipo: 'mover',
        origem,
        destino: { x: gx, y: gy },
        caminho: passos,
        logs: [`${jogador.nome} moveu-se para (${gx}, ${gy}).`]
      };
    }

    if (tipo === 'atacar') {
      const alvo = this.obterUnidadeEm(gx, gy);
      if (!alvo || alvo.lado === 'jogador') {
        return { executada: false, logs: ['Selecione um inimigo válido dentro do alcance!'] };
      }
      const res = this.abilitySystem.executarAtaqueBasico(jogador, alvo, rng);
      const reacoesChefes = this.aplicarReacoesDeChefes(jogador, res.alvosImpactados, res.logs, rng);
      return { executada: res.sucesso, tipo: 'atacar', ...res, reacoesChefes };
    }

    if (tipo === 'poder') {
      const res = this.abilitySystem.executarPoder(
        jogador,
        dados,
        gx,
        gy,
        this.unidades,
        (x, y) => this.obterUnidadeEm(x, y),
        rng
      );
      const reacoesChefes = res.sucesso
        ? this.aplicarReacoesDeChefes(jogador, res.alvosImpactados, res.logs, rng)
        : [];
      return { executada: res.sucesso, tipo: 'poder', ...res, reacoesChefes };
    }

    return { executada: false };
  }

  processarTurnoInimigos(rng = Math.random) {
    this.turnoAtual = 'inimigo';
    const jogador = this.obterJogador();
    const inimigosVivos = this.unidades.filter((u) => u.lado === 'inimigo' && u.hpAtual > 0);
    const acoesInimigos = [];

    for (const inimigo of inimigosVivos) {
      if (jogador.hpAtual <= 0) break;
      if (inimigo.recuperacaoPorTurno > 0 && inimigo.hpAtual < inimigo.hpMax) {
        inimigo.hpAtual = Math.min(inimigo.hpMax, inimigo.hpAtual + inimigo.recuperacaoPorTurno);
      }

      const hpAntes = jogador.hpAtual;
      const plano = this.aiSystem.planejarAcaoInimigo(
        inimigo,
        jogador,
        (x, y) => this.obterUnidadeEm(x, y)
      );

      if (plano.ataque) {
        const danoSofrido = Math.max(0, hpAntes - jogador.hpAtual);
        // Restaura temporariamente para permitir que a reação especial valide HP > 0 e recalcule o dano real
        jogador.hpAtual = hpAntes;

        const reacao = this.specialReactions.processarReacaoJogador({
          jogador,
          atacante: inimigo,
          ataque: plano.ataque,
          danoOriginal: danoSofrido,
          obterUnidadeEm: (x, y) => this.obterUnidadeEm(x, y),
          rng
        });

        let danoFinal = reacao.disparada ? reacao.danoFinal : danoSofrido;
        if (!plano.ataque.esquivado && danoFinal > 0 && jogador.dialAbsorcaoAtivo) {
          const abs = this.dialSystem.absorverImpactoRecebido(jogador, danoFinal);
          if (abs.absorvido) {
            danoFinal = abs.danoFinal;
            plano.ataque.dano = danoFinal;
            plano.logs = plano.logs || [];
            plano.logs.push(abs.log);
          }
        }
        jogador.hpAtual = Math.max(0, hpAntes - danoFinal);

        // Dano de retorno corpo a corpo por Talentos Raciais (Pele de Tubarão / Condutor de Electro)
        const distAtq = Math.abs(jogador.x - inimigo.x) + Math.abs(jogador.y - inimigo.y);
        if (!plano.ataque.esquivado && danoFinal > 0 && distAtq <= 1 && inimigo.hpAtual > 0) {
          const retorno = this.featManager.obterModificadoresCombate(jogador).danoRetornoCorpoACorpo || 0;
          if (retorno > 0) {
            inimigo.hpAtual = Math.max(0, inimigo.hpAtual - retorno);
            plano.logs = plano.logs || [];
            plano.logs.push(
              `⚡ ${inimigo.nome} sofreu ${retorno} de dano de retorno ao atingir ${jogador.nome}!${
                inimigo.hpAtual === 0 ? ` ☠️ ${inimigo.nome} foi derrotado!` : ''
              }`
            );
          }
        }

        if (reacao.disparada) {
          plano.ataque.danoOriginal = danoSofrido;
          plano.ataque.dano = danoFinal;
          plano.ataque.reacaoEspecial = reacao;
          plano.logs = (plano.logs || []).filter(
            (msg) => jogador.hpAtual === 0 || !msg.includes('foi derrotado em combate!')
          );
          if (reacao.log) plano.logs.push(reacao.log);
        }
      }

      acoesInimigos.push({ inimigoId: inimigo.id, ...plano });
    }

    const resultado = this.avaliarResultadoBatalha();
    if (!resultado.encerrada) {
      for (const u of this.unidades) {
        this.seastoneSystem.avancarTurnoStatus(u);
      }
      const medModsJog = this.medicalLogSystem.obterModificadoresCombate(jogador);
      const efeitoDoenca = this.medicalLogSystem.aplicarEfeitosInicioTurnoCombate(jogador);
      if (efeitoDoenca.log) {
        acoesInimigos.push({ inimigoId: 'status_medico', logs: [efeitoDoenca.log] });
      }
      jogador.movimentoRestante = Math.max(2, jogador.movimentoMax + (medModsJog.movimento || 0));
      jogador.acaoDisponivel = true;
      this.specialReactions.reiniciarRodada(this.unidades);
      this.turnoAtual = 'jogador';
      this.acaoSelecionada = { tipo: 'mover', dados: null };
    }

    return { acoesInimigos, resultado };
  }

  avaliarResultadoBatalha() {
    const jogador = this.obterJogador();
    const inimigosVivos = this.unidades.filter((u) => u.lado === 'inimigo' && u.hpAtual > 0);

    if (!jogador || jogador.hpAtual <= 0) {
      return { encerrada: true, vitoria: false };
    }
    if (inimigosVivos.length === 0) {
      const idMods = this.identityService.obterModificadoresIdentidade(jogador);
      const berriesFinal = Math.round(1500 * (idMods.multiplicadorBerriesCombate || 1));
      return { encerrada: true, vitoria: true, xpGanho: 80, berriesGanhos: berriesFinal };
    }
    return { encerrada: false, vitoria: null };
  }
}
