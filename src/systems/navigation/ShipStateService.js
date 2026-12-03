import { EVENTOS_JOGO } from '../../core/EventBus.js';

export const CONDICOES_CLIMA = Object.freeze({
  CEU_LIMPO: { id: 'ceu_limpo', nome: 'Céu Limpo', multiplicadorSuprimento: 1, velocidadeExtra: 0 },
  VENTO_FAVORAVEL: { id: 'vento_favoravel', nome: 'Vento Favorável', multiplicadorSuprimento: 0.5, velocidadeExtra: 25 },
  TEMPESTADE: { id: 'tempestade', nome: 'Tempestade Tropical', multiplicadorSuprimento: 2, velocidadeExtra: -35 },
  NEVOEIRO_DENSO: { id: 'nevoeiro_denso', nome: 'Nevoeiro Denso', multiplicadorSuprimento: 1, velocidadeExtra: -15 },
  CHUVA_RAIOS: { id: 'chuva_raios', nome: 'Tempestade Elétrica (Raijin)', multiplicadorSuprimento: 2, velocidadeExtra: -30, extremo: true },
  NEVASCA_POLAR: { id: 'nevasca_polar', nome: 'Nevasca Glacial', multiplicadorSuprimento: 2.2, velocidadeExtra: -40, extremo: true }
});

/**
 * Gerencia o estado independente da embarcação:
 * posição no oceano 210x130, casco, velocidade efetiva, ritmo de cruzeiro,
 * milhas navegadas, tempo de viagem, suprimentos, melhorias e poses.
 */
export class ShipStateService {
  constructor(bus = null) {
    this.bus = bus;
    this.estado = this.criarEstadoPadrao();
  }

  criarEstadoPadrao() {
    return {
      nome: 'Caravela Alvorada',
      modeloId: 'caravela_alvorada',
      posicao: { x: 185, y: 22 },
      direcao: 'esquerda',
      aparencia: {
        corCasco: '#78350f',
        corVela: '#f8fafc',
        emblema: 'pirata'
      },
      velocidadeBase: 150,
      velocidadeCruzeiro: 1, // 1 = Normal, 2 = Cruzeiro Rápido
      milhasNavegadas: 0,
      horasViagem: 0,
      cascoAtual: 100,
      cascoMax: 100,
      capacidadeSuprimentos: 100,
      suprimentos: 100,
      melhorias: {
        cascoReforcado: false,
        velasOceano: false
      },
      tripulacao: [],
      eternalPoseIlhaId: null,
      climaAtual: CONDICOES_CLIMA.CEU_LIMPO
    };
  }

  obterEstado() {
    return this.estado;
  }

  definirEstado(novoEstado) {
    this.estado = {
      ...this.criarEstadoPadrao(),
      ...novoEstado
    };
    this.notificarAtualizacao();
  }

  sincronizarComJogador(jogador) {
    if (!jogador) return;
    this.estado.aparencia.emblema = jogador.faccao || 'pirata';
    this.estado.suprimentos = Math.min(this.estado.capacidadeSuprimentos, jogador.suprimentos ?? 100);
    this.notificarAtualizacao();
  }

  atualizarPosicao(x, y, direcao = null) {
    this.estado.posicao = { x, y };
    if (direcao) this.estado.direcao = direcao;
  }

  definirVelocidadeCruzeiro(multiplicador = 1) {
    this.estado.velocidadeCruzeiro = multiplicador >= 2 ? 2 : 1;
    this.notificarAtualizacao();
    return this.estado.velocidadeCruzeiro;
  }

  calcularDuracaoPassoMs(bonusVelocidadeTripulacao = 0) {
    const velBase = this.estado.velocidadeBase || 150;
    const bonusVela = this.estado.melhorias?.velasOceano ? 20 : 0;
    const velClima = this.estado.climaAtual?.velocidadeExtra || 0;
    const velEfetiva = Math.max(80, velBase + bonusVela + velClima + (bonusVelocidadeTripulacao || 0));
    const baseMs = Math.round((240 * 150) / velEfetiva);
    const ritmo = this.estado.velocidadeCruzeiro >= 2 ? 0.55 : 1.0;
    return Math.max(70, Math.min(340, Math.round(baseMs * ritmo)));
  }

  registrarMilhaNavegada(milhas = 1) {
    const velEfetiva = Math.max(80, (this.estado.velocidadeBase || 150) + (this.estado.climaAtual?.velocidadeExtra || 0));
    const horasPorMilha = Number((150 / velEfetiva).toFixed(2));
    this.estado.milhasNavegadas = (this.estado.milhasNavegadas || 0) + milhas;
    this.estado.horasViagem = Number(((this.estado.horasViagem || 0) + milhas * horasPorMilha).toFixed(1));
    return {
      milhasNavegadas: this.estado.milhasNavegadas,
      horasViagem: this.estado.horasViagem
    };
  }

  consumirSuprimentos(base = 1) {
    const mult = this.estado.climaAtual?.multiplicadorSuprimento ?? 1;
    const gasto = Math.max(1, Math.round(base * mult));
    this.estado.suprimentos = Math.max(0, this.estado.suprimentos - gasto);
    this.notificarAtualizacao();
    return this.estado.suprimentos;
  }

  adicionarSuprimentos(qtd) {
    this.estado.suprimentos = Math.min(this.estado.capacidadeSuprimentos, this.estado.suprimentos + qtd);
    this.notificarAtualizacao();
  }

  definirEternalPose(ilhaId) {
    this.estado.eternalPoseIlhaId = ilhaId;
    this.notificarAtualizacao();
  }

  sortearClima(rng = Math.random, opcoes = {}) {
    const ehGrandLine = Boolean(opcoes.ehGrandLine);
    const lista = ehGrandLine
      ? Object.values(CONDICOES_CLIMA)
      : [
          CONDICOES_CLIMA.CEU_LIMPO,
          CONDICOES_CLIMA.VENTO_FAVORAVEL,
          CONDICOES_CLIMA.TEMPESTADE,
          CONDICOES_CLIMA.NEVOEIRO_DENSO
        ];
    const escolhido = lista[Math.floor(rng() * lista.length)];
    this.estado.climaAtual = escolhido;
    this.bus?.emit(EVENTOS_JOGO.CLIMA_ALTERADO, { clima: escolhido });
    return escolhido;
  }

  notificarAtualizacao() {
    this.bus?.emit(EVENTOS_JOGO.NAVIO_ESTADO_ATUALIZADO, {
      navio: structuredClone(this.estado)
    });
  }
}
