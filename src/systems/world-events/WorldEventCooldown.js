/**
 * Controla intervalo mínimo entre eventos terrestres por:
 * - quantidade de passos
 * - distância percorrida acumulada
 * - tempo decorrido (ms)
 * - histórico recente na sessão (evitando sequências de azar)
 */
export class WorldEventCooldown {
  constructor(passosMinimos = 35, msMinimos = 35000, distanciaMinima = 28) {
    this.passosMinimos = passosMinimos;
    this.msMinimos = msMinimos;
    this.distanciaMinima = distanciaMinima;
    this.passosDesdeUltimo = passosMinimos;
    this.distanciaPercorrida = distanciaMinima;
    this.ultimaPosicao = null;
    this.ultimoTimestamp = 0;
    this.eventosRecentes = 0;
  }

  registrarPasso(x = null, y = null) {
    this.passosDesdeUltimo += 1;
    if (typeof x === 'number' && typeof y === 'number') {
      if (this.ultimaPosicao) {
        const delta = Math.hypot(x - this.ultimaPosicao.x, y - this.ultimaPosicao.y);
        this.distanciaPercorrida += Math.min(3, delta);
      } else {
        this.distanciaPercorrida += 1;
      }
      this.ultimaPosicao = { x, y };
    } else {
      this.distanciaPercorrida += 1;
    }
  }

  estaEmCooldown(agoraMs = Date.now(), passosOverride = null, distanciaOverride = null) {
    const reqPassos = passosOverride ?? this.passosMinimos;
    const reqDist = distanciaOverride ?? this.distanciaMinima;
    if (this.passosDesdeUltimo < reqPassos) return true;
    if (this.distanciaPercorrida < reqDist) return true;
    if (this.ultimoTimestamp > 0 && agoraMs - this.ultimoTimestamp < this.msMinimos) {
      return true;
    }
    return false;
  }

  iniciarCooldown(agoraMs = Date.now(), incrementarRecentes = true) {
    this.passosDesdeUltimo = 0;
    this.distanciaPercorrida = 0;
    this.ultimoTimestamp = agoraMs;
    if (incrementarRecentes) {
      this.eventosRecentes = Math.min(4, this.eventosRecentes + 1);
    }
  }

  resetar() {
    this.passosDesdeUltimo = this.passosMinimos;
    this.distanciaPercorrida = this.distanciaMinima;
    this.ultimoTimestamp = 0;
    this.eventosRecentes = 0;
  }
}
