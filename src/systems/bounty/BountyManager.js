import { BountyRules } from './BountyRules.js';
import { BountyCalculator } from './BountyCalculator.js';
import { BountyHistory } from './BountyHistory.js';
import { BountyValidator } from './BountyValidator.js';
import { EVENTOS_BOUNTY } from './BountyEvents.js';

/**
 * Coordena a recompensa oficial pela cabeça (Bounty) separada do dinheiro (Berries),
 * mantém dados de reconstrução dos cartazes, histórico de notoriedade e consultas de reação do mundo.
 */
export class BountyManager {
  constructor(bus = null, configCustom = null) {
    this.bus = bus;
    this.rules = new BountyRules(configCustom);
    this.calculator = new BountyCalculator(this.rules);
    this.history = new BountyHistory();
    this.validator = new BountyValidator();

    this.recompensaCapitao = this.rules.obterRecompensaInicial();
    this.cartazCapitao = null;
  }

  inicializarParaJogador(jogador, recompensaInicialCustom = null) {
    const valorInicial = this.validator.validarValorRecompensa(
      recompensaInicialCustom !== null ? recompensaInicialCustom : this.rules.obterRecompensaInicial()
    );
    this.recompensaCapitao = valorInicial;
    this.cartazCapitao = this.construirDadosCartazCapitao(jogador, null);

    this.bus?.emit(EVENTOS_BOUNTY.RECOMPENSA_INICIAL_DEFINIDA, {
      recompensa: this.recompensaCapitao,
      cartaz: structuredClone(this.cartazCapitao)
    });
    return this.recompensaCapitao;
  }

  obterRecompensaCapitao() {
    return this.recompensaCapitao;
  }

  estaProcurado() {
    return (this.recompensaCapitao || 0) > 0;
  }

  construirDadosCartazCapitao(jogador, ultimoMarco = null) {
    return {
      alvoTipo: 'capitao',
      alvoId: 'jogador',
      cabecalho: 'PROCURADO',
      subtitulo: 'VIVO OU MORTO',
      nome: jogador?.nome || 'Pirata Desconhecido',
      alcunha: jogador?.classe?.nome || 'Capitão Pirata',
      recompensa: this.recompensaCapitao,
      moedaSimbolo: '฿',
      retratoDados: {
        racaId: jogador?.raca?.id || 'humano',
        aparencia: structuredClone(jogador?.aparencia || {})
      },
      ultimaAtualizacao: ultimoMarco?.dataRegistro || new Date().toISOString(),
      motivoAtualizacao: ultimoMarco?.motivo || 'Sem crimes registrados pelo Governo Mundial'
    };
  }

  registrarConquistaIlha(jogador, dadosConquista) {
    const { ilha, chefesDerrotadosCount = 0 } = dadosConquista;
    const anterior = this.recompensaCapitao;
    const aumento = this.validator.validarAumento(
      this.calculator.calcularAumentoPorConquista({
        categoriaTamanho: ilha.categoriaTamanho,
        nivelChefe: ilha.nivelChefe,
        dificuldadeGeral: ilha.dificuldadeGeral || 'iniciante',
        mar: ilha.mar,
        tipoAcao: 'conquista_ilha',
        suportesDerrotados: chefesDerrotadosCount,
        recompensaAtual: anterior
      })
    );

    const novoValor = anterior + aumento;
    this.recompensaCapitao = novoValor;

    const entrada = this.history.adicionar({
      alvoTipo: 'capitao',
      alvoId: 'jogador',
      alvoNome: jogador?.nome || 'Capitão',
      tipoEvento: 'conquista_ilha',
      motivo: `Conquistou ${ilha.nome} e derrotou ${ilha.chefePrincipal?.nome || 'o líder local'}`,
      territorioId: ilha.id,
      valorAnterior: anterior,
      aumento,
      valorNovo: novoValor
    });

    this.cartazCapitao = this.construirDadosCartazCapitao(jogador, entrada);

    this.bus?.emit(EVENTOS_BOUNTY.RECOMPENSA_ATUALIZADA, {
      valorAnterior: anterior,
      aumento,
      valorNovo: novoValor,
      entrada
    });
    this.bus?.emit(EVENTOS_BOUNTY.CARTAZ_ATUALIZADO, {
      cartaz: structuredClone(this.cartazCapitao)
    });

    return { valorAnterior: anterior, aumento, valorNovo: novoValor, entrada, cartaz: this.cartazCapitao };
  }

  registrarEventoNotorio(jogador, { tipoEvento, motivo, territorioId = null, mar = 'east_blue' }) {
    const anterior = this.recompensaCapitao;
    const aumento = this.validator.validarAumento(
      this.calculator.calcularAumentoPorAcaoNotoria({
        tipoAcao: tipoEvento,
        nivelJogador: jogador?.nivel || 1,
        mar,
        recompensaAtual: anterior
      })
    );

    const novoValor = anterior + aumento;
    this.recompensaCapitao = novoValor;

    const entrada = this.history.adicionar({
      alvoTipo: 'capitao',
      alvoId: 'jogador',
      alvoNome: jogador?.nome || 'Capitão',
      tipoEvento,
      motivo,
      territorioId,
      valorAnterior: anterior,
      aumento,
      valorNovo: novoValor
    });

    this.cartazCapitao = this.construirDadosCartazCapitao(jogador, entrada);

    this.bus?.emit(EVENTOS_BOUNTY.RECOMPENSA_ATUALIZADA, {
      valorAnterior: anterior,
      aumento,
      valorNovo: novoValor,
      entrada
    });
    this.bus?.emit(EVENTOS_BOUNTY.CARTAZ_ATUALIZADO, {
      cartaz: structuredClone(this.cartazCapitao)
    });

    return { valorAnterior: anterior, aumento, valorNovo: novoValor, entrada };
  }

  consultarReacaoMundo(jogador = null) {
    const faixa = this.rules.classificarNotoriedade(this.recompensaCapitao);
    const payload = {
      recompensaAtual: this.recompensaCapitao,
      nivelNotoriedade: faixa.id,
      tituloNotoriedade: faixa.rotulo,
      hostilidadeMarinha: faixa.hostilidadeMarinha,
      respeitoPirata: faixa.respeitoPirata,
      interesseCacadores: faixa.interesseCacadores,
      reconhecidoPorCivis: this.recompensaCapitao >= this.rules.obterPrimeiraRecompensaMinima(),
      jogadorNome: jogador?.nome || this.cartazCapitao?.nome || 'Capitão'
    };
    this.bus?.emit(EVENTOS_BOUNTY.NOTORIEDADE_CONSULTADA, payload);
    return payload;
  }

  serializar() {
    return {
      recompensaCapitao: this.recompensaCapitao,
      cartazCapitao: structuredClone(this.cartazCapitao),
      historico: this.history.serializar()
    };
  }

  restaurar(dadosSalvos) {
    if (!dadosSalvos || typeof dadosSalvos !== 'object') return;
    this.recompensaCapitao = this.validator.validarValorRecompensa(
      dadosSalvos.recompensaCapitao ?? this.rules.obterRecompensaInicial()
    );
    this.cartazCapitao = dadosSalvos.cartazCapitao ? structuredClone(dadosSalvos.cartazCapitao) : null;
    this.history.restaurar(dadosSalvos.historico || []);
  }
}
