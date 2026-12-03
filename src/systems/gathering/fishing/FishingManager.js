import { FishingSpotRegistry } from './FishingSpotRegistry.js';
import { FishingConditions } from './FishingConditions.js';
import { FishingLootTable } from './FishingLootTable.js';
import { FishingResolver } from './FishingResolver.js';
import { EVENTOS_PESCA } from './FishingEvents.js';

/**
 * Orquestrador do sistema de pesca exploratória em praias, costas, portos e alto-mar.
 */
export class FishingManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.spotRegistry = opcoes.spotRegistry || new FishingSpotRegistry(opcoes.dadosCustom);
    this.conditions = opcoes.conditions || new FishingConditions();
    this.lootTable = opcoes.lootTable || new FishingLootTable(this.spotRegistry);
    this.resolver = opcoes.resolver || new FishingResolver();
    this.inventorySystem = opcoes.inventorySystem || null;
    this.questManager = opcoes.questManager || null;
    this.playerService = opcoes.playerService || null;

    this.estadoPontos = {};
    this.historicoCapturas = [];
  }

  listarPontosDisponiveis(ilhaId) {
    return this.spotRegistry.listarPontosPorIlha(ilhaId);
  }

  pescar(jogador, pontoId, contexto = {}) {
    const ponto = this.spotRegistry.obterPonto(pontoId);
    const check = this.conditions.avaliarCondicoes(jogador, ponto, contexto);
    if (!check.ok) {
      return { ok: false, motivo: check.motivo };
    }

    const rng = typeof contexto.rng === 'function' ? contexto.rng : Math.random;
    const custoEnergia = ponto.custoEnergia ?? 5;
    jogador.energiaAtual = Math.max(0, (jogador.energiaAtual ?? 0) - custoEnergia);

    this.bus?.emit(EVENTOS_PESCA.PESCA_INICIADA, {
      pontoId: ponto.id,
      nome: ponto.nome
    });

    if (!this.estadoPontos[ponto.id]) {
      this.estadoPontos[ponto.id] = { tentativas: 0, capturas: 0 };
    }
    this.estadoPontos[ponto.id].tentativas += 1;

    const chance = this.resolver.calcularChanceSucesso(jogador, ponto);
    if (rng() > chance) {
      this.bus?.emit(EVENTOS_PESCA.PESCA_FALHOU, { pontoId: ponto.id });
      return {
        ok: true,
        capturou: false,
        mensagem: `🎣 Você lançou a linha em ${ponto.nome}, mas o peixe escapou da isca!`
      };
    }

    const captura = this.lootTable.sortearCaptura(ponto, rng);
    if (!captura) {
      return { ok: true, capturou: false, mensagem: 'Nenhum peixe mordeu a isca desta vez.' };
    }

    this.estadoPontos[ponto.id].capturas += 1;
    this.historicoCapturas.push({
      ...captura,
      pontoId: ponto.id,
      capturadoEm: new Date().toISOString()
    });

    if (this.inventorySystem) {
      this.inventorySystem.adicionarItem(jogador, captura.itemId, 1);
    }

    let berriesExtra = 0;
    if (ponto.recompensasExtras?.berriesChance && rng() < ponto.recompensasExtras.berriesChance) {
      berriesExtra = ponto.recompensasExtras.berries || 100;
      jogador.berries = (jogador.berries || 0) + berriesExtra;
    }

    if (this.playerService && captura.xp > 0) {
      this.playerService.concederXp(captura.xp);
    }

    if (this.questManager && this.playerService) {
      this.questManager.avaliarProgresso(
        {
          peixePescado: { ...captura, quantidade: 1 },
          recursoColetado: { itemId: captura.itemId, quantidade: 1 },
          inventarioJogador: jogador.inventario,
          nivelJogador: jogador.nivel
        },
        this.playerService,
        this.inventorySystem,
        null
      );
    }

    const msgExtra = berriesExtra > 0 ? ` (+฿ ${berriesExtra} encontrados junto à rede!)` : '';
    const mensagem = `🐟 Você pescou ${captura.nome} (${captura.tamanhoCm} cm • Nutrição +${captura.valorNutricional}) em ${ponto.nome}!${msgExtra}`;

    this.bus?.emit(EVENTOS_PESCA.PEIXE_CAPTURADO, {
      pontoId: ponto.id,
      captura,
      berriesExtra,
      mensagem
    });

    return {
      ok: true,
      capturou: true,
      captura,
      berriesExtra,
      mensagem
    };
  }

  serializar() {
    return {
      estadoPontos: structuredClone(this.estadoPontos),
      historicoCapturas: structuredClone(this.historicoCapturas)
    };
  }

  restaurar(dados) {
    this.estadoPontos = dados?.estadoPontos ? structuredClone(dados.estadoPontos) : {};
    this.historicoCapturas = Array.isArray(dados?.historicoCapturas)
      ? structuredClone(dados.historicoCapturas)
      : [];
  }
}
