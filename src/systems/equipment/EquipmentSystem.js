import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { SeastoneSystem } from './SeastoneSystem.js';

export const SLOTS_EQUIPAMENTO = Object.freeze(['arma', 'armadura', 'acessorio']);

/**
 * Gerencia slots de equipamento (arma, armadura, acessório), preserva propriedades
 * de Grau Meito, aprimoramento (+1..+5), revestimento Kairoseki e Lâmina Negra,
 * além de recálculo seguro de bônus de atributos, defesa e dano.
 *
 * Etapa 24.4: amplia o payload de `EQUIPAMENTO_ALTERADO` de forma retrocompatível
 * com `entidadeId`, `tipoEntidade`, `acao`, `slot`, `itemAnterior` e `itemAtual`,
 * emitindo 1 evento atômico em substituições para evitar recomposições duplicadas.
 */
export class EquipmentSystem {
  constructor(inventorySystem, bus = null) {
    this.inventorySystem = inventorySystem;
    this.bus = bus;
    this.seastoneSystem = new SeastoneSystem();
  }

  equipar(jogador, itemId, opcoes = {}) {
    const item = (jogador.inventario || []).find((i) => i.id === itemId);
    if (!item || !SLOTS_EQUIPAMENTO.includes(item.slot)) {
      return { ok: false, mensagem: 'Item não pode ser equipado.' };
    }

    if (!jogador.equipamentos) {
      jogador.equipamentos = { arma: null, armadura: null, acessorio: null };
    }

    const itemAnterior = jogador.equipamentos[item.slot]
      ? structuredClone(jogador.equipamentos[item.slot])
      : null;

    if (itemAnterior) {
      this.desequipar(jogador, item.slot, { emitirEvento: false });
    }

    this.inventorySystem.removerItem(jogador, item.id, 1);
    const equipado = structuredClone(item);
    delete equipado.quantidade;
    jogador.equipamentos[item.slot] = equipado;
    this.aplicarBonusItem(jogador, equipado, 1);

    const compat = this.seastoneSystem.verificarCompatibilidadePortador(jogador, equipado);
    const msgExtra = compat.aviso ? ` ${compat.aviso}` : '';

    if (opcoes.emitirEvento !== false) {
      this.emitirAlteracaoEquipamento(jogador, {
        acao: itemAnterior ? 'substituir' : 'equipar',
        slot: item.slot,
        itemAnterior,
        itemAtual: structuredClone(equipado)
      });
    }

    return {
      ok: true,
      avisoKairoseki: compat.aviso,
      mensagem: `${equipado.nome} equipado em ${equipado.slot}!${msgExtra}`
    };
  }

  desequipar(jogador, slot, opcoes = {}) {
    if (!SLOTS_EQUIPAMENTO.includes(slot)) return false;
    const atual = jogador.equipamentos?.[slot];
    if (!atual) return false;

    const anteriorClone = structuredClone(atual);
    this.aplicarBonusItem(jogador, atual, -1);
    jogador.equipamentos[slot] = null;
    this.inventorySystem.adicionarItem(jogador, atual, 1);

    if (opcoes.emitirEvento !== false) {
      this.emitirAlteracaoEquipamento(jogador, {
        acao: 'desequipar',
        slot,
        itemAnterior: anteriorClone,
        itemAtual: null
      });
    }
    return true;
  }

  emitirAlteracaoEquipamento(entidade, detalhes = {}) {
    if (!this.bus) return;
    this.bus.emit(EVENTOS_JOGO.EQUIPAMENTO_ALTERADO, {
      entidadeId: entidade?.id || 'jogador',
      tipoEntidade: entidade?.tipoEntidade || 'jogador',
      acao: detalhes.acao || 'atualizar',
      slot: detalhes.slot || null,
      itemAnterior: detalhes.itemAnterior || null,
      itemAtual: detalhes.itemAtual || null,
      equipamentos: structuredClone(entidade?.equipamentos || {})
    });
  }

  aplicarBonusItem(jogador, item, sinal) {
    const bonus = item.bonus || {};
    if (bonus.defesa) jogador.defesa += bonus.defesa * sinal;
    if (bonus.hpMax) {
      jogador.hpMax += bonus.hpMax * sinal;
      jogador.hpAtual = Math.min(
        jogador.hpMax,
        Math.max(1, jogador.hpAtual + (sinal > 0 ? bonus.hpMax : 0))
      );
    }
    if (bonus.energiaMax) {
      jogador.energiaMax += bonus.energiaMax * sinal;
      jogador.energiaAtual = Math.min(
        jogador.energiaMax,
        Math.max(0, jogador.energiaAtual + (sinal > 0 ? bonus.energiaMax : 0))
      );
    }
    ['forca', 'destreza', 'constituicao', 'inteligencia', 'sabedoria', 'carisma'].forEach((attr) => {
      if (bonus[attr] && jogador.atributos) {
        jogador.atributos[attr] += bonus[attr] * sinal;
      }
    });
  }

  obterBonusDanoArma(jogador) {
    return jogador?.equipamentos?.arma?.bonus?.dano || 0;
  }
}
