import { describe, it, expect, beforeEach } from 'vitest';
import { DevilFruitManager } from '../src/systems/devil-fruits/DevilFruitManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { AbilityManager } from '../src/systems/abilities/AbilityManager.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { CampaignDrawerController } from '../src/ui/panels/CampaignDrawerController.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Etapa 14 — Sistema de Akuma no Mi, Aquisição e Raridade', () => {
  let bus;
  let playerService;
  let inventorySystem;
  let abilityManager;
  let fruitManager;

  beforeEach(async () => {
    bus = new EventBus();
    const catalogos = await new DataLoaderService(bus).carregarTodos();
    playerService = new PlayerStateService(bus);
    inventorySystem = new InventorySystem(catalogos.itens, bus);
    abilityManager = new AbilityManager(catalogos, bus);
    fruitManager = new DevilFruitManager({ bus, inventorySystem, abilityManager });
  });

  it('deve respeitar estritamente a ordem de raridade e permitir extensão do catálogo por dados', () => {
    const raridades = fruitManager.registry.listarRaridadesOrdenadas();
    expect(raridades.map((r) => r.id)).toEqual([
      'zoan',
      'paramecia',
      'zoan_ancestral',
      'logia',
      'zoan_mitica'
    ]);

    // Registra uma fruta customizada por dados sem alterar o código do motor
    const registrada = fruitManager.registry.registrarFruta({
      id: 'bara_bara',
      nome: 'Bara Bara no Mi (Fruta da Separação)',
      categoria: 'Paramecia',
      raridade: 'paramecia',
      descricao: 'Permite dividir o próprio corpo em partes flutuantes.',
      valorComercio: 20000,
      tecnicas: [
        {
          id: 'bara_bara_festival',
          nome: 'Bara Bara Festival',
          custo_energia: 15,
          alcance: 3,
          dano_base: 18
        }
      ]
    });
    expect(registrada).toBe(true);
    expect(fruitManager.registry.obterFruta('bara_bara')?.raridade).toBe('paramecia');
  });

  it('deve controlar distribuição contextual por mar/nível e impedir venda em lojas comuns', () => {
    const jogador = playerService.obterEstado();
    jogador.berries = 100000;

    // Zoan Mítica não deve aparecer em ilha inicial de nível 1 no East Blue
    const elegiveisEastBlueNv1 = fruitManager.acquisitionManager.spawnResolver.listarElegiveisParaContexto({
      ilhaId: 'foosha_village',
      marId: 'east_blue',
      nivelIlha: 1
    });
    expect(elegiveisEastBlueNv1.some((f) => f.raridade === 'zoan_mitica')).toBe(false);

    // Loja comum (sem mercadorEspecializadoAkuma) não vende frutas
    const tentativaLojaComum = fruitManager.acquisitionManager.comprarDeVendedor(
      jogador,
      'gomu_gomu',
      { mercadorEspecializadoAkuma: false, estoqueFrutasIds: ['gomu_gomu'] }
    );
    expect(tentativaLojaComum.ok).toBe(false);

    // Mercador especializado vende fruta elegível e calcula preço conforme raridade e multiplicador
    const mercadorEspecializado = {
      nome: 'Mercador Clandestino do Porto',
      mercadorEspecializadoAkuma: true,
      multiplicadorPreco: 1.1,
      estoqueFrutasIds: ['gomu_gomu', 'tori_tori_fenix']
    };

    // Zoan Mítica tem mercadoresEspecializados: false nas regras de raridade -> não pode ser comprada
    const ofertas = fruitManager.acquisitionManager.purchaseService.listarOfertasVendedor(
      mercadorEspecializado,
      new Set()
    );
    expect(ofertas.some((o) => o.fruta.id === 'gomu_gomu')).toBe(true);
    expect(ofertas.some((o) => o.fruta.id === 'tori_tori_fenix')).toBe(false);

    const compra = fruitManager.acquisitionManager.comprarDeVendedor(
      jogador,
      'gomu_gomu',
      mercadorEspecializado
    );
    expect(compra.ok).toBe(true);
    expect(jogador.inventario.some((i) => i.frutaId === 'gomu_gomu')).toBe(true);
  });

  it('deve permitir obter fruta por baú especial e recompensa de missão', () => {
    const jogador = playerService.obterEstado();

    const bauRes = fruitManager.acquisitionManager.obterDeBauOuSegredo(jogador, {
      ilhaId: 'foosha_village',
      marId: 'east_blue',
      nivelIlha: 1,
      frutaIdForcada: 'neko_neko_leopardo',
      metodo: 'bau_especial',
      origem: 'bau_secreto_caverna'
    });
    expect(bauRes).not.toBeNull();
    expect(jogador.inventario.some((i) => i.frutaId === 'neko_neko_leopardo')).toBe(true);

    const missaoRes = fruitManager.acquisitionManager.concederRecompensa(
      jogador,
      'mera_mera',
      'recompensa_missao'
    );
    expect(missaoRes.ok).toBe(true);
    expect(jogador.inventario.some((i) => i.frutaId === 'mera_mera')).toBe(true);
  });

  it('deve consumir fruta do inventário, conceder habilidades/passivos/fraquezas e bloquear segunda fruta', () => {
    const jogador = playerService.obterEstado();
    expect(jogador.akumaNoMi).toBeNull();

    // Obtém duas frutas na mochila
    fruitManager.acquisitionManager.concederRecompensa(jogador, 'gomu_gomu', 'bau_especial');
    fruitManager.acquisitionManager.concederRecompensa(jogador, 'mera_mera', 'evento_especial');

    const hpAntes = jogador.hpMax;
    const defAntes = jogador.defesa;

    // Consome Gomu Gomu no Mi
    const consumo1 = fruitManager.consumirFruta(jogador, 'gomu_gomu');
    expect(consumo1.ok).toBe(true);
    expect(jogador.akumaNoMi.id).toBe('gomu_gomu');
    expect(jogador.podeNadar).toBe(false);
    expect(jogador.fraquezasAkuma).toContain('agua_profunda');
    // Item removido do inventário após consumo
    expect(jogador.inventario.some((i) => i.frutaId === 'gomu_gomu')).toBe(false);
    // Habilidades e passivos aplicados
    expect(jogador.habilidades.some((h) => h.id === 'gomu_gomu_base')).toBe(true);
    expect(jogador.hpMax).toBe(hpAntes + 4);
    expect(jogador.defesa).toBe(defAntes + 1);

    // Tentativa de consumir segunda Akuma no Mi deve ser bloqueada pelo validador central
    const consumo2 = fruitManager.consumirFruta(jogador, 'mera_mera');
    expect(consumo2.ok).toBe(false);
    expect(consumo2.motivo).toContain('fatal');
    expect(jogador.akumaNoMi.id).toBe('gomu_gomu');
  });

  it('deve executar habilidades da fruta em combate e exploração e alternar transformação Zoan', () => {
    const jogador = playerService.obterEstado();
    fruitManager.acquisitionManager.concederRecompensa(jogador, 'neko_neko_leopardo', 'bau_especial');
    fruitManager.consumirFruta(jogador, 'neko_neko_leopardo');

    // Alterna transformação Zoan na ficha/exploração
    const trans = fruitManager.alternarTransformacao(jogador);
    expect(trans.ok).toBe(true);
    expect(jogador.modoZoan).toBe(true);
    expect(jogador.estadoTransformacao.formaAtual).toBe('hibrida');

    // Uso na exploração
    const expUso = fruitManager.abilityExecutor.executarNaExploracao(jogador, 'neko_neko_leopardo_base');
    expect(expUso.ok).toBe(true);

    // Uso em combate tático
    const engine = new TacticalCombatEngine(10, 10);
    engine.iniciarBatalha(jogador, 'patrulha_marinha', () => 0.5);
    const uJog = engine.obterJogador();
    const inimigo = engine.unidades.find((u) => u.lado === 'inimigo');
    uJog.x = inimigo.x - 1;
    uJog.y = inimigo.y;

    const combUso = fruitManager.abilityExecutor.executarEmCombate(
      uJog,
      'neko_neko_leopardo_base',
      inimigo.x,
      inimigo.y,
      engine.abilitySystem,
      engine.unidades,
      (x, y) => engine.obterUnidadeEm(x, y)
    );
    expect(combUso.sucesso).toBe(true);
    expect(inimigo.hpAtual).toBeLessThan(inimigo.hpMax);
  });

  it('deve renderizar confirmação de consumo na interface da mochila e persistir sem duplicar habilidades ao carregar', () => {
    document.body.innerHTML = `<div id="conteudo-aba-campanha"></div>`;
    const jogador = playerService.obterEstado();
    fruitManager.acquisitionManager.concederRecompensa(jogador, 'hie_hie', 'bau_especial');

    const drawer = new CampaignDrawerController({
      playerService,
      inventorySystem,
      devilFruitManager: fruitManager,
      sceneManager: { cenaAtual: 'ExplorationScene' }
    });
    drawer.abaAtiva = 'mochila';
    drawer.renderizar();

    const btnConsumir = document.querySelector('[data-consume-fruit="hie_hie"]');
    expect(btnConsumir).not.toBeNull();
    btnConsumir.click();

    // Deve exigir confirmação antes de consumir
    expect(jogador.akumaNoMi).toBeNull();
    const btnConfirmar = document.querySelector('[data-confirm-fruit="hie_hie"]');
    expect(btnConfirmar).not.toBeNull();
    btnConfirmar.click();

    expect(jogador.akumaNoMi.id).toBe('hie_hie');
    const qtdHabilidadesAposConsumo = jogador.habilidades.length;
    const defesaAposConsumo = jogador.defesa;

    // Salva e restaura múltiplas vezes: não deve duplicar habilidades nem bônus passivos
    const mapaStorage = new Map();
    const storageMock = {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    };
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, storageMock);
    storage.salvar({
      cenaAtual: 'ExplorationScene',
      jogador,
      devilFruits: fruitManager.serializar()
    });

    const carregado = storage.carregar();
    const novoFruitMgr = new DevilFruitManager({ bus, inventorySystem, abilityManager });
    novoFruitMgr.restaurar(carregado.devilFruits, carregado.jogador);
    novoFruitMgr.restaurar(carregado.devilFruits, carregado.jogador);

    expect(carregado.jogador.habilidades.length).toBe(qtdHabilidadesAposConsumo);
    expect(carregado.jogador.defesa).toBe(defesaAposConsumo);
    expect(novoFruitMgr.acquisitionManager.obterIdsJaObtidos().has('hie_hie')).toBe(true);
  });
});
