/**
 * Gerencia regiões marítimas do grande oceano (210x130 tiles),
 * identificação de ilhas por coordenada/ID e integração com instrumentos de navegação.
 */
export class RouteAndPoseSystem {
  constructor(dadosMundo = { ilhas: [] }, instrumentSystem = null) {
    this.dadosMundo = dadosMundo;
    this.instrumentSystem = instrumentSystem;
  }

  obterLimites() {
    const dim = this.dadosMundo?.dimensoesOceano || {};
    return {
      redMin: dim.redLineCentralXMin ?? 102,
      redMax: dim.redLineCentralXMax ?? 107,
      calmNMin: dim.calmBeltNorteYMin ?? 50,
      calmNMax: dim.calmBeltNorteYMax ?? 54,
      calmSMin: dim.calmBeltSulYMin ?? 74,
      calmSMax: dim.calmBeltSulYMax ?? 78
    };
  }

  identificarRegiao(x, y) {
    const { redMin, redMax, calmNMin, calmNMax, calmSMin, calmSMax } = this.obterLimites();

    if ((y >= calmNMin && y <= calmNMax) || (y >= calmSMin && y <= calmSMax)) {
      return 'Calm Belt';
    }
    if (y > calmNMax && y < calmSMin) {
      return x > redMax ? 'Grand Line (Paraíso)' : 'Grand Line (Novo Mundo)';
    }
    if (y < calmNMin) {
      return x < redMin ? 'North Blue' : 'East Blue';
    }
    if (y > calmSMax) {
      return x < redMin ? 'West Blue' : 'South Blue';
    }
    return 'Calm Belt';
  }

  obterIlhaPorCoordenada(mapaOceano, x, y) {
    return mapaOceano?.ilhasPorCoord?.[`${x},${y}`] || null;
  }

  obterIlhaPorId(ilhaId) {
    return (this.dadosMundo?.ilhas || []).find((i) => i.id === ilhaId) || null;
  }

  /**
   * Consulta orientação de destino respeitando as regras regionais:
   * - Eternal Pose sempre aponta para sua ilha fixa
   * - Na Grand Line, usa o Log Pose (nunca bússola)
   * - Fora da Grand Line, bússola NÃO funciona como GPS para ilhas desconhecidas
   */
  calcularProximaIlhaLogPose(x, y, eternalPoseIlhaId = null, discoveryManager = null) {
    if (eternalPoseIlhaId) {
      const fixa = this.obterIlhaPorId(eternalPoseIlhaId);
      if (fixa) return { tipo: 'Eternal Pose', ilha: fixa };
    }

    const regiao = this.identificarRegiao(x, y);
    if (!regiao.startsWith('Grand Line')) {
      return null;
    }

    if (this.instrumentSystem?.possuiLogPose && this.instrumentSystem.logPose?.ilhaDestinoId) {
      const destino = this.obterIlhaPorId(this.instrumentSystem.logPose.ilhaDestinoId);
      if (destino) {
        const conhecida = Boolean(discoveryManager?.foiDescoberta?.(destino.id));
        return {
          tipo: 'Log Pose',
          ilha: destino,
          conhecida,
          estabilizado: Boolean(this.instrumentSystem.logPose.estabilizado)
        };
      }
    }

    const { calmNMax, calmSMin } = this.obterLimites();
    const ilhas = this.dadosMundo?.ilhas || [];
    const candidatas = ilhas
      .filter((i) => i.y > calmNMax && i.y < calmSMin && !(i.x === x && i.y === y))
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));

    if (!candidatas[0]) return null;
    const conhecida = Boolean(discoveryManager?.foiDescoberta?.(candidatas[0].id));
    return { tipo: 'Log Pose', ilha: candidatas[0], conhecida, estabilizado: true };
  }
}
