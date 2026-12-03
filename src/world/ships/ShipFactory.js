import { ShipStatsResolver } from './ShipStatsResolver.js';

/**
 * Fábrica responsável por instanciar embarcações do jogador ou do mundo
 * a partir dos modelos registrados.
 */
export class ShipFactory {
  constructor(registry, statsResolver = new ShipStatsResolver()) {
    this.registry = registry;
    this.statsResolver = statsResolver;
    this.contadorInstancias = 0;
  }

  criar(modeloId = 'caravela_alvorada', overrides = {}) {
    const modelo = this.registry.obter(modeloId) || this.registry.obter('caravela_alvorada');
    if (!modelo) throw new Error(`Modelo de navio '${modeloId}' não encontrado.`);

    this.contadorInstancias += 1;
    const instanciaId = overrides.id || `${modelo.id}_${this.contadorInstancias}`;
    const melhorias = {
      cascoReforcado: false,
      velasOceano: false,
      canhoesReforcados: false,
      ...(overrides.melhorias || {})
    };

    const navioBruto = {
      id: instanciaId,
      modeloId: modelo.id,
      nome: overrides.nome || modelo.nome,
      tipo: modelo.tipo,
      faccao: overrides.faccao || modelo.faccaoPadrao || 'pirata',
      nivelRecomendado: overrides.nivelRecomendado || modelo.nivelRecomendado || 1,
      posicao: overrides.posicao ? { ...overrides.posicao } : { x: 185, y: 22 },
      direcao: overrides.direcao || 'baixo',
      aparencia: {
        ...structuredClone(modelo.aparencia || {}),
        ...(overrides.aparencia || {})
      },
      velocidadeBase: modelo.velocidade,
      armaduraCasco: modelo.armaduraCasco ?? 6,
      capacidadeTripulacao: modelo.capacidadeTripulacao || 6,
      capacidadeSuprimentos: modelo.capacidadeSuprimentos || 100,
      suprimentos: overrides.suprimentos ?? (modelo.capacidadeSuprimentos || 100),
      armamentos: structuredClone(modelo.armamentos || []),
      caracteristicasEspeciais: structuredClone(modelo.caracteristicasEspeciais || []),
      saqueBase: structuredClone(modelo.saqueBase || {}),
      melhorias,
      tripulacao: Array.isArray(overrides.tripulacao) ? structuredClone(overrides.tripulacao) : [],
      eternalPoseIlhaId: overrides.eternalPoseIlhaId || null
    };

    const stats = this.statsResolver.resolverAtributos(navioBruto, modelo);
    navioBruto.cascoMax = stats.cascoMax;
    navioBruto.cascoAtual = overrides.cascoAtual !== undefined
      ? Math.min(stats.cascoMax, overrides.cascoAtual)
      : stats.cascoMax;
    navioBruto.velocidadeEfetiva = stats.velocidadeEfetiva;
    navioBruto.armaduraEfetiva = stats.armaduraEfetiva;

    return navioBruto;
  }
}
