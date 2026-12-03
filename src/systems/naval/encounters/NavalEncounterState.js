export const ESTADOS_ENCONTRO_NAVAL = Object.freeze({
  NAO_DETECTADO: 'patrulha_nao_detectou_jogador',
  JOGADOR_DETECTADO: 'jogador_detectado',
  PERSEGUICAO_INICIADA: 'perseguicao_iniciada',
  COMBATE_INICIADO: 'combate_iniciado',
  JOGADOR_ESCAPOU: 'jogador_escapou',
  PATRULHA_DERROTADA: 'patrulha_derrotada'
});

const TRANSICOES_PERMITIDAS = Object.freeze({
  [ESTADOS_ENCONTRO_NAVAL.NAO_DETECTADO]: [
    ESTADOS_ENCONTRO_NAVAL.JOGADOR_DETECTADO,
    ESTADOS_ENCONTRO_NAVAL.PERSEGUICAO_INICIADA,
    ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO
  ],
  [ESTADOS_ENCONTRO_NAVAL.JOGADOR_DETECTADO]: [
    ESTADOS_ENCONTRO_NAVAL.PERSEGUICAO_INICIADA,
    ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO,
    ESTADOS_ENCONTRO_NAVAL.JOGADOR_ESCAPOU
  ],
  [ESTADOS_ENCONTRO_NAVAL.PERSEGUICAO_INICIADA]: [
    ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO,
    ESTADOS_ENCONTRO_NAVAL.JOGADOR_ESCAPOU
  ],
  [ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO]: [
    ESTADOS_ENCONTRO_NAVAL.JOGADOR_ESCAPOU,
    ESTADOS_ENCONTRO_NAVAL.PATRULHA_DERROTADA
  ],
  [ESTADOS_ENCONTRO_NAVAL.JOGADOR_ESCAPOU]: [],
  [ESTADOS_ENCONTRO_NAVAL.PATRULHA_DERROTADA]: []
});

/**
 * Máquina de estados explícita do encontro naval com validação estrita de transições.
 */
export class NavalEncounterState {
  constructor(patrulha, distanciaInicial = 4) {
    this.id = `enc_${patrulha.id}_${Date.now()}`;
    this.patrulha = patrulha;
    this.estadoAtual = ESTADOS_ENCONTRO_NAVAL.NAO_DETECTADO;
    this.distancia = Math.max(1, Math.round(distanciaInicial));
    this.turnosPerseguicao = 0;
    this.historicoEstados = [this.estadoAtual];
    this.resultadoFinal = null;
  }

  podeTransicionarPara(novoEstado) {
    const permitidos = TRANSICOES_PERMITIDAS[this.estadoAtual] || [];
    return permitidos.includes(novoEstado);
  }

  transicionarPara(novoEstado) {
    if (!this.podeTransicionarPara(novoEstado)) {
      throw new Error(
        `Transição de encontro naval inválida: '${this.estadoAtual}' -> '${novoEstado}'.`
      );
    }
    this.estadoAtual = novoEstado;
    this.historicoEstados.push(novoEstado);
    return this.estadoAtual;
  }

  estaEncerrado() {
    return (
      this.estadoAtual === ESTADOS_ENCONTRO_NAVAL.JOGADOR_ESCAPOU ||
      this.estadoAtual === ESTADOS_ENCONTRO_NAVAL.PATRULHA_DERROTADA
    );
  }

  toJSON() {
    return {
      id: this.id,
      patrulhaId: this.patrulha?.id,
      patrulhaNome: this.patrulha?.nome,
      estadoAtual: this.estadoAtual,
      distancia: this.distancia,
      turnosPerseguicao: this.turnosPerseguicao,
      historicoEstados: [...this.historicoEstados],
      resultadoFinal: this.resultadoFinal
    };
  }
}
