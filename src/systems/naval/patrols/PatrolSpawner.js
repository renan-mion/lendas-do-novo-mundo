import { PatrolRouteResolver } from './PatrolRouteResolver.js';

/**
 * Instancia patrulhas ativas da Marinha com suas embarcações, comandante e tripulação.
 */
export class PatrolSpawner {
  constructor(patrolRegistry, shipManager, routeResolver = new PatrolRouteResolver()) {
    this.patrolRegistry = patrolRegistry;
    this.shipManager = shipManager;
    this.routeResolver = routeResolver;
    this.contadorPatrulhas = 0;
  }

  gerarPatrulhaParaRegiao(regiao, posicaoBase, opcoes = {}) {
    const lista = this.patrolRegistry.listarPatrulhasPorRegiao(regiao);
    if (lista.length === 0) return null;

    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const def = opcoes.patrulhaId
      ? lista.find((p) => p.id === opcoes.patrulhaId) || lista[0]
      : lista[Math.floor(rng() * lista.length)];

    this.contadorPatrulhas += 1;
    const instanciaId = opcoes.id || `patrulha_ativa_${this.contadorPatrulhas}`;
    const qtd = Math.max(1, def.quantidadeEmbarcacoes || 1);

    const embarcacoes = [];
    for (let i = 0; i < qtd; i++) {
      const navio = this.shipManager.criarEmbarcacaoMundo(def.modeloNavioId, {
        id: `${instanciaId}_navio_${i + 1}`,
        nome: qtd > 1 ? `${def.nome} — Navio #${i + 1}` : def.nome,
        faccao: 'marinheiro',
        nivelRecomendado: def.nivelInimigos,
        posicao: { ...posicaoBase }
      });
      embarcacoes.push(navio);
    }

    const rota = this.routeResolver.gerarRotaPatrulha(
      opcoes.mapaOceano || null,
      posicaoBase.x,
      posicaoBase.y,
      3
    );

    return {
      id: instanciaId,
      definicaoId: def.id,
      nome: def.nome,
      regiao,
      modeloNavioId: def.modeloNavioId,
      quantidadeEmbarcacoes: qtd,
      embarcacoes,
      nivelInimigos: def.nivelInimigos,
      composicaoTripulacao: structuredClone(def.composicaoTripulacao || []),
      comandante: structuredClone(def.comandante || { nome: 'Oficial Naval', nivel: def.nivelInimigos }),
      distanciaDeteccao: def.distanciaDeteccao || 4,
      comportamento: def.comportamento || 'patrulha_padrao',
      probabilidadePerseguicao: def.probabilidadePerseguicao ?? 0.65,
      limiarBountyPerseguicao: def.limiarBountyPerseguicao ?? 3000000,
      posicao: { ...posicaoBase },
      rota,
      derrotada: false
    };
  }
}
