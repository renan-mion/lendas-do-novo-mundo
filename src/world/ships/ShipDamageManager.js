import { EVENTOS_NAVIOS } from './ShipEvents.js';

/**
 * Gerencia integridade do casco, aplicação de dano naval, reparos e estado crítico.
 */
export class ShipDamageManager {
  constructor(bus = null) {
    this.bus = bus;
  }

  aplicarDano(navio, danoBruto, opcoes = {}) {
    if (!navio) return { danoFinal: 0, cascoAtual: 0, destruido: true };
    const armadura = opcoes.ignorarArmadura ? 0 : (navio.armaduraEfetiva ?? navio.armaduraCasco ?? 0);
    const reducao = Math.floor(armadura * 0.45);
    const danoFinal = Math.max(2, Math.round(danoBruto - reducao));

    navio.cascoAtual = Math.max(0, (navio.cascoAtual ?? navio.cascoMax ?? 100) - danoFinal);
    const destruido = navio.cascoAtual <= 0;

    this.bus?.emit(EVENTOS_NAVIOS.NAVIO_DANIFICADO, {
      navioId: navio.id,
      nome: navio.nome,
      danoFinal,
      cascoAtual: navio.cascoAtual,
      cascoMax: navio.cascoMax,
      destruido
    });

    if (destruido) {
      this.bus?.emit(EVENTOS_NAVIOS.NAVIO_DESTRUIDO, {
        navioId: navio.id,
        nome: navio.nome,
        faccao: navio.faccao
      });
    }

    return {
      danoFinal,
      cascoAtual: navio.cascoAtual,
      cascoMax: navio.cascoMax,
      destruido
    };
  }

  reparar(navio, quantidade) {
    if (!navio) return 0;
    const antes = navio.cascoAtual ?? 0;
    navio.cascoAtual = Math.min(navio.cascoMax ?? 100, antes + Math.max(0, quantidade));
    const recuperado = navio.cascoAtual - antes;

    if (recuperado > 0) {
      this.bus?.emit(EVENTOS_NAVIOS.NAVIO_REPARADO, {
        navioId: navio.id,
        recuperado,
        cascoAtual: navio.cascoAtual,
        cascoMax: navio.cascoMax
      });
    }
    return recuperado;
  }

  estaAptoParaAbordagem(navio) {
    if (!navio) return false;
    return (navio.cascoAtual ?? 0) > 0;
  }

  obterPercentualIntegridade(navio) {
    if (!navio || !navio.cascoMax) return 0;
    return Math.max(0, Math.min(100, Math.round(((navio.cascoAtual ?? 0) / navio.cascoMax) * 100)));
  }
}
