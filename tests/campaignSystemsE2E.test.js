import { describe, it, expect, beforeEach } from 'vitest';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { CharacterCreationService } from '../src/systems/character/CharacterCreationService.js';
import { ProgressionSystem } from '../src/systems/progression/ProgressionSystem.js';
import { AkumaNoMiSystem } from '../src/systems/fruits/AkumaNoMiSystem.js';
import { HakiSystem } from '../src/systems/haki/HakiSystem.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { EquipmentSystem } from '../src/systems/equipment/EquipmentSystem.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { StorageService } from '../src/services/persistence/StorageService.js';
import { AbilityManager } from '../src/systems/abilities/AbilityManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Fluxo Completo de Campanha e Sistemas Restantes (Fase 7)', () => {
  let storageMock;

  beforeEach(() => {
    const map = new Map();
    storageMock = {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k)
    };
  });

  it('deve executar ciclo completo: criar personagem, recrutar, equipar, combater, concluir missao, salvar e carregar', async () => {
    const bus = new EventBus();
    const loader = new DataLoaderService(bus);
    const catalogos = await loader.carregarTodos();

    // 1. Criação de personagem com validação de pontos e bônus raciais/classe
    const creator = new CharacterCreationService(catalogos);
    const attrs = creator.criarAtributosBase();
    attrs.forca += 4;
    attrs.constituicao += 4;

    const ficha = creator.construirFichaPersonagem({
      nome: 'Portgas D. Vael',
      rotaId: 'pirate',
      marId: 'east_blue',
      racaId: 'homem_peixe',
      classeId: 'brigao',
      atributosBase: attrs,
      pontosRestantes: 0
    });

    expect(ficha.nome).toBe('Portgas D. Vael');
    expect(ficha.atributos.forca).toBe(18); // 10 + 4 + 2 (Homem-Peixe) + 2 (Brigão)
    // Etapa 9: o personagem nasce sem Akuma no Mi nem Haki
    expect(ficha.akumaNoMi).toBeNull();
    expect(ficha.haki).toEqual([]);
    expect(ficha.podeNadar).toBe(true);

    const playerService = new PlayerStateService(bus);
    playerService.definirEstado(ficha);

    // A fruta é conquistada depois, durante a aventura, pelo serviço de desbloqueio
    const abilityManager = new AbilityManager(catalogos, bus);
    const consumo = abilityManager.concederAkumaNoMi(
      playerService.obterEstado(),
      'mera_mera',
      new AkumaNoMiSystem()
    );
    expect(consumo.ok).toBe(true);
    expect(playerService.obterEstado().akumaNoMi.id).toBe('mera_mera');
    expect(playerService.obterEstado().podeNadar).toBe(false);

    // 2. Reputação inicial e Missões
    const repSystem = new ReputationAndWorldSystem(bus);
    repSystem.inicializarParaFaccao('pirata');
    expect(repSystem.obterEstado().recompensaBerries).toBe(3000000);

    const questManager = new QuestManager(bus);
    questManager.inicializarCampanha();
    expect(questManager.ativas.length).toBeGreaterThanOrEqual(5);

    // 3. Recrutamento de Tripulação em Vila Foosha
    const crewSystem = new CrewManagementSystem(bus);
    const recRes = crewSystem.recrutar(playerService.obterEstado(), 'crew_koby_cadete');
    expect(recRes.ok).toBe(true);
    expect(crewSystem.obterEstado().membros).toHaveLength(1);
    const evPessoal = crewSystem.realizarEventoPessoal('crew_koby_cadete');
    expect(evPessoal.ok).toBe(true);

    // 4. Compra de itens e Equipamento
    const invSystem = new InventorySystem(catalogos.itens, bus);
    const eqSystem = new EquipmentSystem(invSystem, bus);
    invSystem.adicionarItem(playerService.obterEstado(), 'espada_cutelo', 1);
    const eqRes = eqSystem.equipar(playerService.obterEstado(), 'espada_cutelo');
    expect(eqRes.ok).toBe(true);
    expect(playerService.obterEstado().atributos.forca).toBe(19);

    // 5. Combate tático usando Akuma no Mi e vitória
    const combatEngine = new TacticalCombatEngine(10, 10);
    combatEngine.iniciarBatalha(playerService.obterEstado(), 'patrulha_marinha', () => 0.5);
    const uJog = combatEngine.obterJogador();
    const chefe = combatEngine.unidades.find((u) => u.id === 'inimigo_chefe');
    uJog.x = 6;
    uJog.y = 4;
    combatEngine.selecionarAcao('poder', uJog.akumaNoMi);
    combatEngine.executarJogadaCelula(chefe.x, chefe.y);

    // Finaliza combate
    combatEngine.unidades.filter((u) => u.lado === 'inimigo').forEach((u) => { u.hpAtual = 0; });
    const fim = combatEngine.avaliarResultadoBatalha();
    expect(fim.vitoria).toBe(true);

    // 6. Evolução de Domínio de Akuma no Mi e Progressão de Nível
    const akumaSys = new AkumaNoMiSystem();
    akumaSys.treinarDominio(playerService.obterEstado(), 200);
    expect(playerService.obterEstado().akumaNoMi.dominio.nivelAtual).toBe(3);
    expect(akumaSys.obterTecnicasDesbloqueadas(playerService.obterEstado().akumaNoMi)).toHaveLength(2);

    const prog = new ProgressionSystem(bus);
    prog.adicionarExperiencia(playerService.obterEstado(), 250);
    expect(playerService.obterEstado().nivel).toBeGreaterThanOrEqual(2);
    expect(prog.investirPontoAtributo(playerService.obterEstado(), 'destreza')).toBe(true);

    // 7. Avaliação de Missões e Recompensas
    questManager.avaliarProgresso(
      { vitoriaCombate: true, nivelJogador: playerService.obterEstado().nivel },
      playerService,
      invSystem,
      repSystem
    );
    expect(questManager.concluidas).toContain('sq_02_patrulha_costeira');

    // 8. Salvamento v5, fechamento e carregamento completo
    const storage = new StorageService(bus, 'save_campanha_teste', storageMock);
    storage.salvar({
      cenaAtual: 'NavigationScene',
      jogador: playerService.obterEstado(),
      tripulacao: crewSystem.obterEstado(),
      missoes: questManager.obterEstado(),
      reputacao: repSystem.obterEstado()
    });

    const carregado = storage.carregar();
    expect(carregado.cenaAtual).toBe('NavigationScene');
    expect(carregado.jogador.nome).toBe('Portgas D. Vael');
    expect(carregado.jogador.equipamentos.arma.id).toBe('espada_cutelo');
    expect(carregado.tripulacao.membros).toHaveLength(1);
    expect(carregado.missoes.concluidas).toContain('sq_02_patrulha_costeira');
    expect(carregado.reputacao.recompensaBerries).toBeGreaterThan(3000000);
  });

  it('deve migrar saves legados v2 para o formato atual v5 sem perda de dados', () => {
    const storage = new StorageService(null, 'save_migracao_teste', storageMock);
    storageMock.setItem(
      'lendas_novo_mundo_save_v2',
      JSON.stringify({
        jogador: { nome: 'Pirata Antigo', nivel: 4, berries: 9000 },
        faseAtual: 'ilha'
      })
    );

    const migrado = storage.carregar();
    expect(migrado.versaoMigradaDe).toBe(2);
    expect(migrado.jogador.nome).toBe('Pirata Antigo');
    expect(migrado.jogador.equipamentos).toEqual({ arma: null, armadura: null, acessorio: null });
    expect(Array.isArray(migrado.jogador.inventario)).toBe(true);
    expect(migrado.jogador.rotaId).toBe('pirate');
  });
});
