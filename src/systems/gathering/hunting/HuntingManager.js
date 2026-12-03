import { AnimalRegistry } from './AnimalRegistry.js';
import { AnimalSpawnResolver } from './AnimalSpawnResolver.js';
import { HuntingEncounterResolver } from './HuntingEncounterResolver.js';
import { HuntingLootResolver } from './HuntingLootResolver.js';
import { EVENTOS_JOGO } from '../../../core/EventBus.js';

/**
 * Coordena caçadas nas ilhas integrando exploração, combate tático existente,
 * inventário de ingredientes e missões de caça.
 */
export class HuntingManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.animalRegistry = opcoes.animalRegistry || new AnimalRegistry(opcoes.dadosCustom);
    this.spawnResolver = opcoes.spawnResolver || new AnimalSpawnResolver(this.animalRegistry);
    this.encounterResolver = opcoes.encounterResolver || new HuntingEncounterResolver();
    this.lootResolver = opcoes.lootResolver || new HuntingLootResolver();
    this.inventorySystem = opcoes.inventorySystem || null;
    this.questManager = opcoes.questManager || null;
    this.playerService = opcoes.playerService || null;

    this.historicoCacas = [];
  }

  listarAnimaisDisponiveis(ilhaId, bioma = 'tropical') {
    return this.spawnResolver.gerarAnimaisParaIlha(ilhaId, bioma);
  }

  cacarAnimal(jogador, animalId, opcoes = {}) {
    const def = this.animalRegistry.obter(animalId);
    if (!def) {
      return { ok: false, motivo: 'Animal não encontrado nesta região.' };
    }

    const custoEnergia = 6;
    if ((jogador.energiaAtual ?? 0) < custoEnergia) {
      return { ok: false, motivo: `Energia insuficiente para caçar (requer ${custoEnergia}).` };
    }
    jogador.energiaAtual = Math.max(0, jogador.energiaAtual - custoEnergia);

    const abordagem = this.encounterResolver.resolverAbordagem(jogador, def, opcoes);

    if (abordagem.desfecho === 'fugiu') {
      return {
        ok: true,
        desfecho: 'fugiu',
        mensagem: abordagem.mensagem
      };
    }

    if (abordagem.desfecho === 'combate' && !opcoes.resolverSemCenaCombate) {
      this.bus?.emit(EVENTOS_JOGO.COMBATE_SOLICITADO, {
        tipoEncontro: 'cacada_selvagem',
        encontroDados: {
          origemCaca: true,
          animalId: def.id,
          animalNome: def.nome,
          unidadesInimigas: [abordagem.unidadeInimiga]
        }
      });
      return {
        ok: true,
        desfecho: 'combate',
        unidadeInimiga: abordagem.unidadeInimiga,
        mensagem: abordagem.mensagem
      };
    }

    return this.concluirAbateAnimal(jogador, def.id, opcoes);
  }

  concluirAbateAnimal(jogador, animalId, opcoes = {}) {
    const def = this.animalRegistry.obter(animalId);
    if (!def) return { ok: false, motivo: 'Espécie inválida.' };

    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const espolios = this.lootResolver.gerarEspolio(def, rng);

    for (const esp of espolios) {
      if (this.inventorySystem) {
        this.inventorySystem.adicionarItem(jogador, esp.itemId, esp.quantidade);
      }
      if (this.questManager && this.playerService) {
        this.questManager.avaliarProgresso(
          {
            recursoColetado: { itemId: esp.itemId, quantidade: esp.quantidade },
            inventarioJogador: jogador.inventario,
            nivelJogador: jogador.nivel
          },
          this.playerService,
          this.inventorySystem,
          null
        );
      }
    }

    this.historicoCacas.push({
      animalId: def.id,
      nome: def.nome,
      espolios,
      cacadoEm: new Date().toISOString()
    });

    if (this.playerService && def.xp > 0) {
      this.playerService.concederXp(def.xp);
    }

    if (this.questManager && this.playerService) {
      this.questManager.avaliarProgresso(
        {
          animalCacado: { animalId: def.id, nome: def.nome },
          inventarioJogador: jogador.inventario,
          nivelJogador: jogador.nivel
        },
        this.playerService,
        this.inventorySystem,
        null
      );
    }

    const resumoItens = espolios.map((e) => `${e.quantidade}x ${e.itemId}`).join(', ');
    const mensagem = `🥩 Caçada concluída! ${def.nome} abatido. Obtido: ${resumoItens || 'nenhum recurso'}.`;
    return {
      ok: true,
      desfecho: 'abatido',
      animal: def,
      espolios,
      mensagem
    };
  }

  serializar() {
    return {
      historicoCacas: structuredClone(this.historicoCacas)
    };
  }

  restaurar(dados) {
    this.historicoCacas = Array.isArray(dados?.historicoCacas)
      ? structuredClone(dados.historicoCacas)
      : [];
  }
}
