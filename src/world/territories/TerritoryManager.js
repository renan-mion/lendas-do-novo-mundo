import { TerritoryDefinition } from './TerritoryDefinition.js';
import { TerritoryState } from './TerritoryState.js';
import { TerritoryOwnershipService } from './TerritoryOwnershipService.js';
import { EVENTOS_TERRITORIO } from './TerritoryEvents.js';

/**
 * Gerencia todas as regiões territoriais de cada ilha,
 * consulta espacial por coordenadas e transferência de domínio.
 */
export class TerritoryManager {
  constructor(bus = null, ownershipService = new TerritoryOwnershipService()) {
    this.bus = bus;
    this.ownershipService = ownershipService;
    this.definicoesPorIlha = new Map();
    this.estadosPorRegiao = new Map();
  }

  registrarRegioesDaIlha(definicaoIlha) {
    const defs = (definicaoIlha.regioes || []).map(
      (r) => new TerritoryDefinition(r, definicaoIlha.id)
    );
    this.definicoesPorIlha.set(definicaoIlha.id, defs);

    for (const def of defs) {
      if (!this.estadosPorRegiao.has(def.id)) {
        this.estadosPorRegiao.set(def.id, new TerritoryState(def));
      }
    }
    return defs;
  }

  listarRegioesDaIlha(ilhaId) {
    const defs = this.definicoesPorIlha.get(ilhaId) || [];
    return defs.map((def) => ({
      definicao: def,
      estado: this.estadosPorRegiao.get(def.id)
    }));
  }

  obterRegiaoPorCoordenada(ilhaId, tileX, tileY) {
    const defs = this.definicoesPorIlha.get(ilhaId) || [];
    const encontrada = defs.find((d) => d.contemCoordenada(tileX, tileY)) || null;
    if (!encontrada) return null;
    return {
      definicao: encontrada,
      estado: this.estadosPorRegiao.get(encontrada.id)
    };
  }

  obterRegiaoPorPoi(ilhaId, poiId) {
    const defs = this.definicoesPorIlha.get(ilhaId) || [];
    const encontrada = defs.find((d) => d.pontosInteresse.includes(poiId)) || null;
    if (!encontrada) return null;
    return {
      definicao: encontrada,
      estado: this.estadosPorRegiao.get(encontrada.id)
    };
  }

  marcarRegiaoLibertada(regiaoId, novaFaccao) {
    const st = this.estadosPorRegiao.get(regiaoId);
    if (!st) return null;

    const { anterior, atual } = this.ownershipService.libertarRegiao(st, novaFaccao);
    this.bus?.emit(EVENTOS_TERRITORIO.REGIAO_LIBERTADA, {
      ilhaId: st.ilhaId,
      regiaoId,
      faccaoAnterior: anterior,
      novaFaccao: atual
    });
    return st;
  }

  transferirControleIlha(definicaoIlha, novaFaccao) {
    const estados = (this.definicoesPorIlha.get(definicaoIlha.id) || [])
      .map((d) => this.estadosPorRegiao.get(d.id))
      .filter(Boolean);

    const alteradas = this.ownershipService.transferirDominioIlha(estados, novaFaccao);
    const reacoesNpcs = this.ownershipService.avaliarReacoesNpcs(definicaoIlha, novaFaccao);

    this.bus?.emit(EVENTOS_TERRITORIO.DOMINIO_TERRITORIO_ALTERADO, {
      ilhaId: definicaoIlha.id,
      novaFaccao,
      regioesAlteradas: alteradas
    });

    return { alteradas, reacoesNpcs };
  }

  serializar() {
    const obj = {};
    for (const [regiaoId, st] of this.estadosPorRegiao.entries()) {
      obj[regiaoId] = st.serializar();
    }
    return obj;
  }

  restaurar(dadosSalvos) {
    if (!dadosSalvos || typeof dadosSalvos !== 'object') return;
    for (const [regiaoId, dados] of Object.entries(dadosSalvos)) {
      const st = this.estadosPorRegiao.get(regiaoId);
      if (st) st.restaurar(dados);
    }
  }
}
