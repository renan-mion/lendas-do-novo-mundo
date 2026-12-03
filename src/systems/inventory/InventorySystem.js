import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { FeatManager } from '../progression/FeatManager.js';
import { BackgroundAndDreamService } from '../character/BackgroundAndDreamService.js';
import { MedicalLogSystem } from '../medical/MedicalLogSystem.js';

export const GRUPOS_INVENTARIO = Object.freeze({
  TODOS: 'todos',
  CONSUMIVEIS: 'consumivel',
  EQUIPAMENTOS: 'equipamento',
  MATERIAIS: 'material',
  MISSAO: 'missao',
  ESPECIAIS: 'especial'
});

/**
 * Gerencia inventário por categorias (consumivel, equipamento, material, missao, especial),
 * empilhamento de quantidades, validações rigorosas e uso de consumíveis com efeito real no jogador.
 */
export class InventorySystem {
  constructor(catalogoItens = [], bus = null) {
    this.catalogo = structuredClone(catalogoItens);
    this.bus = bus;
    this.featManager = new FeatManager();
    this.identityService = new BackgroundAndDreamService();
    this.medicalLogSystem = new MedicalLogSystem(bus);
  }

  obterDefinicaoItem(itemId) {
    return this.catalogo.find((i) => i.id === itemId) || null;
  }

  classificarGrupo(item) {
    const cat = String(item?.categoria || '').toLowerCase();
    if (cat === 'consumivel') return GRUPOS_INVENTARIO.CONSUMIVEIS;
    if (cat === 'arma' || cat === 'armadura' || cat === 'acessorio' || item?.slot) {
      return GRUPOS_INVENTARIO.EQUIPAMENTOS;
    }
    if (cat === 'material' || cat === 'ingrediente') return GRUPOS_INVENTARIO.MATERIAIS;
    if (cat === 'missao' || cat === 'quest_item') return GRUPOS_INVENTARIO.MISSAO;
    return GRUPOS_INVENTARIO.ESPECIAIS;
  }

  listarPorCategoria(jogador, categoria = null) {
    const lista = (jogador?.inventario || []).filter((i) => (i.quantidade ?? 0) > 0);
    if (!categoria || categoria === GRUPOS_INVENTARIO.TODOS) return lista;
    return lista.filter((i) => i.categoria === categoria || this.classificarGrupo(i) === categoria);
  }

  adicionarItem(jogador, itemOuId, quantidade = 1) {
    if (!jogador || !Number.isFinite(quantidade) || quantidade <= 0) return false;
    if (!Array.isArray(jogador.inventario)) jogador.inventario = [];
    const def = typeof itemOuId === 'string' ? this.obterDefinicaoItem(itemOuId) : itemOuId;
    if (!def || !def.id) return false;

    const existente = jogador.inventario.find((i) => i.id === def.id);
    if (existente) {
      existente.quantidade = (existente.quantidade || 0) + quantidade;
    } else {
      jogador.inventario.push({ ...structuredClone(def), quantidade });
    }

    this.bus?.emit(EVENTOS_JOGO.INVENTARIO_ATUALIZADO, { inventario: structuredClone(jogador.inventario) });
    return true;
  }

  removerItem(jogador, itemId, quantidade = 1) {
    if (!jogador || !Array.isArray(jogador.inventario) || quantidade <= 0) return false;
    const idx = jogador.inventario.findIndex((i) => i.id === itemId);
    if (idx === -1) return false;
    if ((jogador.inventario[idx].quantidade || 0) < quantidade) return false;

    jogador.inventario[idx].quantidade -= quantidade;
    if (jogador.inventario[idx].quantidade <= 0) {
      jogador.inventario.splice(idx, 1);
    }
    this.bus?.emit(EVENTOS_JOGO.INVENTARIO_ATUALIZADO, { inventario: structuredClone(jogador.inventario) });
    return true;
  }

  usarConsumivel(jogador, itemId) {
    if (!jogador || !itemId) {
      return { ok: false, mensagem: 'Jogador ou item inválido.' };
    }

    const item = (jogador.inventario || []).find((i) => i.id === itemId);
    if (!item || (item.quantidade ?? 0) <= 0) {
      return { ok: false, mensagem: 'Item não encontrado ou sem quantidade disponível no inventário.' };
    }
    if (item.categoria !== 'consumivel') {
      return { ok: false, mensagem: 'Item não é consumível.' };
    }

    const ef = item.efeito || {};
    const efeitosAplicados = [];

    if (ef.hp) {
      const multFeat = this.featManager.obterModificadoresCombate(jogador).multiplicadorCuraComida || 1;
      const multId = this.identityService.obterModificadoresIdentidade(jogador).multiplicadorCuraComida || 1;
      const curaFinal = Math.round(ef.hp * multFeat * multId);
      const antes = jogador.hpAtual;
      jogador.hpAtual = Math.min(jogador.hpMax, jogador.hpAtual + curaFinal);
      efeitosAplicados.push(`+${jogador.hpAtual - antes} HP`);
    }
    if (ef.energia) {
      const antes = jogador.energiaAtual;
      jogador.energiaAtual = Math.min(jogador.energiaMax, jogador.energiaAtual + ef.energia);
      efeitosAplicados.push(`+${jogador.energiaAtual - antes} EN`);
    }
    if (ef.suprimentos) {
      const antes = jogador.suprimentos;
      jogador.suprimentos = Math.min(100, jogador.suprimentos + ef.suprimentos);
      efeitosAplicados.push(`+${jogador.suprimentos - antes}% Suprimentos`);
    }

    if (item.subcategoria === 'medicamento' || item.curaTodasDoencas || Array.isArray(item.curaDoencas)) {
      const resMed = this.medicalLogSystem.aplicarMedicamento(jogador, item.id);
      if (resMed.curadas?.length) {
        efeitosAplicados.push(`Curou: ${resMed.curadas.map((d) => d.nome).join(', ')}`);
      }
    }

    this.removerItem(jogador, itemId, 1);
    const detalhe = efeitosAplicados.length > 0 ? ` (${efeitosAplicados.join(', ')})` : '';
    return {
      ok: true,
      efeitosAplicados,
      mensagem: `${item.nome} utilizado com sucesso!${detalhe}`
    };
  }
}
