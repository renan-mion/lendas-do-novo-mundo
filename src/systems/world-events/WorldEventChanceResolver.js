/**
 * Calcula a probabilidade final de ocorrência de encontros terrestres
 * considerando região, distância da vila central e construções, nível de perigo,
 * controle territorial, histórico recente de encontros e recompensa pela cabeça.
 */
export class WorldEventChanceResolver {
  constructor(registry) {
    this.registry = registry;
  }

  determinarNivelPerigoRegiao(regiaoDef, regiaoEstado, ilhaEstado) {
    if (!regiaoDef) return 'baixo';
    if (regiaoDef.tipo === 'vila') return 'segura';
    if (ilhaEstado?.conquistada || regiaoEstado?.libertada) return 'baixo';
    if (regiaoDef.tipo === 'base_militar' || regiaoDef.tipo === 'castelo') return 'alto';
    if (regiaoDef.tipo === 'caverna' || regiaoDef.tipo === 'ruinas') return 'alto';
    if (regiaoDef.tipo === 'floresta') return 'moderado';
    if (regiaoDef.tipo === 'porto') return 'baixo';
    return 'baixo';
  }

  ehRegiaoHostilExplicita(contexto) {
    const reg = contexto?.regiaoDef;
    if (!reg) return false;
    if (['floresta', 'caverna', 'ruinas', 'base_militar', 'castelo'].includes(reg.tipo)) {
      return true;
    }
    return Array.isArray(reg.gruposInimigos) && reg.gruposInimigos.length > 0 && reg.tipo !== 'vila';
  }

  estaEmAreaSeguraHabitada(contexto, cfgIlha) {
    const { mapaDados, jogadorX, jogadorY } = contexto;
    if (!mapaDados || typeof jogadorX !== 'number' || typeof jogadorY !== 'number') {
      return false;
    }

    // 1. Raio da vila central habitada: sempre protegido contra emboscadas aleatórias
    const distMinVila = cfgIlha.distanciaMinimaVila ?? 14;
    const centroVila = mapaDados.pontosEntrada?.padrao || {
      x: Math.floor(mapaDados.largura / 2),
      y: Math.floor(mapaDados.altura / 2)
    };
    if (Math.hypot(jogadorX - centroVila.x, jogadorY - centroVila.y) < distMinVila) {
      return true;
    }

    // 2. Tile exato de qualquer porta/entrada de interior: sempre seguro
    for (const ent of mapaDados.entradas || []) {
      if (ent.coordOrigem && ent.coordOrigem.x === jogadorX && ent.coordOrigem.y === jogadorY) {
        return true;
      }
    }

    // 3. Em regiões explicitamente hostis (ex.: floresta, caverna, ruínas), construções isoladas
    // (como cabanas no bosque) podem servir de cobertura real de emboscada (AmbushSpotResolver)
    // sem criar uma zona morta de 4 tiles que anula emboscadas na região.
    if (this.ehRegiaoHostilExplicita(contexto)) {
      return false;
    }

    const distMinConstrucoes = cfgIlha.distanciaMinimaConstrucoes ?? 4;
    for (const bld of mapaDados.construcoesMultitile || []) {
      const bx = bld.x + (bld.larguraTiles || 2) / 2;
      const by = bld.y + (bld.alturaTiles || 2) / 2;
      if (Math.hypot(jogadorX - bx, jogadorY - by) < distMinConstrucoes) {
        return true;
      }
    }

    for (const ent of mapaDados.entradas || []) {
      if (ent.coordOrigem) {
        if (Math.hypot(jogadorX - ent.coordOrigem.x, jogadorY - ent.coordOrigem.y) < distMinConstrucoes) {
          return true;
        }
      }
    }

    return false;
  }

  calcularChance(contexto = {}) {
    const {
      ilhaId = 'foosha_village',
      ehInterior = false,
      emDialogo = false,
      emCombate = false,
      missaoCriticaAtiva = false,
      regiaoDef = null,
      regiaoEstado = null,
      ilhaEstado = null,
      proximoAreaHostil = false,
      eventosRecentes = 0,
      recompensaCapitao = 0,
      procurado = false
    } = contexto;

    if (ehInterior || emDialogo || emCombate || missaoCriticaAtiva) {
      return 0;
    }

    const cfgIlha = this.registry.obterConfigIlha(ilhaId);
    if (this.estaEmAreaSeguraHabitada(contexto, cfgIlha)) {
      return 0;
    }

    const perigo = this.determinarNivelPerigoRegiao(regiaoDef, regiaoEstado, ilhaEstado);
    const multPerigo = cfgIlha.multiplicadoresPerigo?.[perigo] ?? 1.0;
    if (multPerigo <= 0) return 0;

    let chance = (cfgIlha.chanceBase ?? 0.015) * multPerigo;

    if (ilhaEstado?.conquistada || regiaoEstado?.libertada) {
      chance *= cfgIlha.multiplicadorTerritorioLibertado ?? 0.25;
    }

    if (proximoAreaHostil && !ilhaEstado?.conquistada) {
      chance *= cfgIlha.multiplicadorProximidadeHostil ?? 1.25;
    }

    // Amortecimento por histórico recente para impedir sequências de emboscadas
    if (eventosRecentes > 0) {
      const fator = cfgIlha.fatorReducaoPorEventoRecente ?? 0.5;
      chance *= Math.pow(fator, Math.min(3, eventosRecentes));
    }

    // Personagens procurados com recompensas altas atraem ligeiramente mais perseguições
    const estaProcurado = Boolean(procurado || recompensaCapitao > 0);
    if (estaProcurado) {
      if (recompensaCapitao >= 50000000) chance *= 1.35;
      else if (recompensaCapitao >= 10000000) chance *= 1.2;
      else chance *= 1.1;
    }

    return Math.max(0, Math.min(0.25, Number(chance.toFixed(4))));
  }
}
