/**
 * Gerencia entradas e saídas configuráveis entre mapas exteriores e interiores.
 * Cada entrada possui: id, mapaOrigem, coordOrigem, mapaDestino, coordDestino,
 * condicaoOpcional e efeitoTransicao.
 */
export class EntranceManager {
  constructor() {
    this.entradasPorMapa = new Map();
  }

  registrarEntrada(spec) {
    const entrada = {
      id: spec.id,
      mapaOrigem: spec.mapaOrigem,
      coordOrigem: { x: spec.coordOrigem.x, y: spec.coordOrigem.y },
      mapaDestino: spec.mapaDestino,
      tipoInterior: spec.tipoInterior || null,
      nomeDestino: spec.nomeDestino || null,
      coordDestino: { x: spec.coordDestino.x, y: spec.coordDestino.y },
      rotulo: spec.rotulo || `Entrar em ${spec.nomeDestino || spec.mapaDestino}`,
      condicao: spec.condicao || null, // ex: { nivelMinimo: 2 } ou função
      efeitoTransicao: spec.efeitoTransicao || 'fade'
    };

    if (!this.entradasPorMapa.has(entrada.mapaOrigem)) {
      this.entradasPorMapa.set(entrada.mapaOrigem, []);
    }

    const lista = this.entradasPorMapa.get(entrada.mapaOrigem);
    const idxExistente = lista.findIndex((e) => e.id === entrada.id);
    if (idxExistente >= 0) {
      lista[idxExistente] = entrada;
    } else {
      lista.push(entrada);
    }
    return entrada;
  }

  registrarEntradasDoMapa(mapaDados) {
    if (!mapaDados) return;
    for (const ent of mapaDados.entradas || []) {
      this.registrarEntrada({
        ...ent,
        mapaOrigem: ent.mapaOrigem || mapaDados.id
      });
    }
  }

  obterEntradaEm(mapaId, tileX, tileY) {
    const lista = this.entradasPorMapa.get(mapaId) || [];
    return lista.find((e) => e.coordOrigem.x === tileX && e.coordOrigem.y === tileY) || null;
  }

  listarEntradasDoMapa(mapaId) {
    return [...(this.entradasPorMapa.get(mapaId) || [])];
  }

  validarCondicao(entrada, jogadorEstado) {
    if (!entrada?.condicao) return { permitido: true, motivo: null };
    if (typeof entrada.condicao === 'function') {
      const ok = Boolean(entrada.condicao(jogadorEstado));
      return { permitido: ok, motivo: ok ? null : 'Condição não atendida para esta passagem.' };
    }
    if (entrada.condicao.nivelMinimo && (jogadorEstado?.nivel || 1) < entrada.condicao.nivelMinimo) {
      return {
        permitido: false,
        motivo: `Requer Nível ${entrada.condicao.nivelMinimo} para entrar.`
      };
    }
    return { permitido: true, motivo: null };
  }
}
