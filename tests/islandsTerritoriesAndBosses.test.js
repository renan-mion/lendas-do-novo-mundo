import { describe, it, expect, beforeEach } from 'vitest';
import { IslandSizeResolver } from '../src/world/islands/IslandSizeResolver.js';
import { IslandDefinition } from '../src/world/islands/IslandDefinition.js';
import { IslandRegistry } from '../src/world/islands/IslandRegistry.js';
import { IslandLoader } from '../src/world/islands/IslandLoader.js';
import { IslandStateManager } from '../src/world/islands/IslandStateManager.js';
import { TerritoryManager } from '../src/world/territories/TerritoryManager.js';
import { BossManager } from '../src/systems/bosses/BossManager.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';

describe('Etapa 10 — Sistema de Ilhas, Territórios e Chefes', () => {
  let bus;
  let sizeResolver;
  let islandRegistry;
  let islandStateManager;
  let territoryManager;
  let bossManager;
  let islandLoader;

  beforeEach(() => {
    bus = new EventBus();
    sizeResolver = new IslandSizeResolver();
    islandRegistry = new IslandRegistry(bus);
    islandStateManager = new IslandStateManager(bus);
    territoryManager = new TerritoryManager(bus);
    bossManager = new BossManager({
      islandRegistry,
      islandStateManager,
      territoryManager,
      sizeResolver,
      bus
    });
    islandLoader = new IslandLoader(islandRegistry, sizeResolver, bus);
    islandLoader.carregarCatalogoPadrao();
    bossManager.sincronizarCatalogoIlhas();
  });

  it('deve suportar criação e resolução de níveis para todas as 6 categorias de ilhas', () => {
    const categoriasEsperadas = [
      { id: 'ilhota', min: 1, max: 10, nivelExemplo: 6 },
      { id: 'ilha_pequena', min: 11, max: 20, nivelExemplo: 16 },
      { id: 'ilha_media', min: 21, max: 35, nivelExemplo: 28 },
      { id: 'ilha_grande', min: 36, max: 50, nivelExemplo: 44 },
      { id: 'ilha_colossal', min: 51, max: 65, nivelExemplo: 59 },
      { id: 'territorio_lendario', min: 66, max: 80, nivelExemplo: 76 }
    ];

    for (const cfg of categoriasEsperadas) {
      const cat = sizeResolver.obterCategoria(cfg.id);
      expect(cat.nivelChefeMin).toBe(cfg.min);
      expect(cat.nivelChefeMax).toBe(cfg.max);

      const def = new IslandDefinition(
        {
          id: `teste_${cfg.id}`,
          nome: `Ilha Teste ${cfg.id}`,
          categoriaTamanho: cfg.id,
          nivelChefe: cfg.nivelExemplo,
          regioes: [{ id: `reg_${cfg.id}_1`, nome: 'Região Central', tipo: 'vila' }],
          chefePrincipal: { id: `boss_${cfg.id}`, nome: `Chefe ${cfg.id}`, nivel: cfg.nivelExemplo }
        },
        sizeResolver
      );

      expect(def.nivelChefe).toBe(cfg.nivelExemplo);
      expect(def.chefePrincipal.nivel).toBe(cfg.nivelExemplo);
    }

    // Rejeita nível fora da faixa permitida
    expect(
      () =>
        new IslandDefinition(
          {
            id: 'invalida_nivel',
            nome: 'Inválida',
            categoriaTamanho: 'ilhota',
            nivelChefe: 25,
            regioes: [{ id: 'r1', nome: 'R1' }],
            chefePrincipal: { id: 'b1', nome: 'B1', nivel: 25 }
          },
          sizeResolver
        )
    ).toThrow(/fora da faixa/);
  });

  it('deve registrar regiões por ilha e localizar territórios por coordenadas e POIs', () => {
    const regioesFoosha = territoryManager.listarRegioesDaIlha('foosha_village');
    expect(regioesFoosha.length).toBeGreaterThanOrEqual(4);

    const regPorto = territoryManager.obterRegiaoPorCoordenada('foosha_village', 60, 68);
    expect(regPorto?.definicao.id).toBe('reg_foosha_porto');
    expect(regPorto?.definicao.miniChefeId).toBe('mb_foosha_tenente_bren');

    const regPoi = territoryManager.obterRegiaoPorPoi('foosha_village', 'poi_caverna_foosha');
    expect(regPoi?.definicao.id).toBe('reg_foosha_caverna');
  });

  it('deve derrotar mini chefes, libertar regiões e remover seus bônus/reforços do chefe principal', () => {
    // 1. Antes de derrotar mini chefes: Capitão Garrick recebe reforço (Tenente Bren) + bônus de HP/Dano (Higuma)
    const encontroCompleto = bossManager.prepararEncontroChefePrincipal('foosha_village');
    expect(encontroCompleto.suportesAtivos.miniChefesAtivos).toHaveLength(2);
    expect(encontroCompleto.unidadesInimigas).toHaveLength(2); // Chefe + 1 reforço do porto
    const hpChefeComTodosSuportes = encontroCompleto.unidadesInimigas[0].hpMax;
    const danoChefeComTodosSuportes = encontroCompleto.unidadesInimigas[0].danoBase;

    // 2. Derrota o mini chefe Higuma (que concedia +8 HP e +3 Dano Base)
    const resHiguma = bossManager.registrarDerrotaMiniChefe(
      'foosha_village',
      'mb_foosha_bandido_higuma',
      'pirata'
    );
    expect(resHiguma.recompensas.berries).toBeGreaterThan(0);
    expect(bossManager.stateManager.ehMiniChefeDerrotado('mb_foosha_bandido_higuma')).toBe(true);
    expect(bossManager.prepararEncontroMiniChefe('foosha_village', 'mb_foosha_bandido_higuma')).toBeNull();

    const regCaverna = territoryManager.obterRegiaoPorPoi('foosha_village', 'poi_caverna_foosha');
    expect(regCaverna.estado.libertada).toBe(true);
    expect(regCaverna.estado.faccaoControladora).toBe('pirata');

    // Encontro final agora não possui mais o bônus de Higuma, mas ainda possui o reforço do Tenente Bren
    const encontroSemHiguma = bossManager.prepararEncontroChefePrincipal('foosha_village');
    expect(encontroSemHiguma.suportesAtivos.miniChefesAtivos).toHaveLength(1);
    expect(encontroSemHiguma.unidadesInimigas[0].hpMax).toBe(hpChefeComTodosSuportes - 8);
    expect(encontroSemHiguma.unidadesInimigas[0].danoBase).toBe(danoChefeComTodosSuportes - 3);
    expect(encontroSemHiguma.unidadesInimigas).toHaveLength(2);

    // 3. Derrota também o Tenente Bren: reforço desaparece do confronto final
    bossManager.registrarDerrotaMiniChefe('foosha_village', 'mb_foosha_tenente_bren', 'pirata');
    const encontroSemSuportes = bossManager.prepararEncontroChefePrincipal('foosha_village');
    expect(encontroSemSuportes.suportesAtivos.miniChefesAtivos).toHaveLength(0);
    expect(encontroSemSuportes.unidadesInimigas).toHaveLength(1);

    // 4. Integra com TacticalCombatEngine
    const engine = new TacticalCombatEngine(10, 10);
    engine.iniciarBatalha(
      {
        nome: 'Monkey D. Rael',
        faccao: 'pirata',
        hpAtual: 35,
        hpMax: 35,
        energiaAtual: 50,
        energiaMax: 50,
        defesa: 12,
        movimento: 6
      },
      'chefe_principal',
      () => 0.5,
      encontroSemSuportes.unidadesInimigas
    );
    expect(engine.unidades).toHaveLength(2); // Jogador + Capitão Garrick isolado
    expect(engine.unidades[1].id).toBe('boss_foosha_capitao_garrick');
  });

  it('deve conquistar a ilha ao derrotar o chefe principal, atualizar NPCs e persistir no save', () => {
    let eventoConquista = null;
    bus.on(EVENTOS_JOGO.ILHA_CONQUISTADA, (payload) => {
      eventoConquista = payload;
    });

    bossManager.registrarDerrotaMiniChefe('foosha_village', 'mb_foosha_tenente_bren', 'pirata');
    const conquista = bossManager.registrarDerrotaChefePrincipal('foosha_village', 'pirata');

    expect(conquista.estadoIlha.conquistada).toBe(true);
    expect(conquista.estadoIlha.faccaoControladora).toBe('pirata');
    expect(eventoConquista?.ilhaId).toBe('foosha_village');

    // Todas as regiões passam para controle do jogador e reações dos NPCs respeitam seus perfis
    const regioes = territoryManager.listarRegioesDaIlha('foosha_village');
    expect(regioes.every((r) => r.estado.faccaoControladora === 'pirata')).toBe(true);
    expect(conquista.reacoesNpcs.npc_makino.postura).toBe('apoiador');
    expect(conquista.reacoesNpcs.npc_woop_slap.postura).toBe('cauteloso');

    // Persistência completa (salvar e carregar)
    const mapaStorage = new Map();
    const storageMock = {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    };
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, storageMock);

    storage.salvar({
      cenaAtual: 'ExplorationScene',
      jogador: { nome: 'Monkey D. Rael', rotaId: 'pirate', faccao: 'pirata', nivel: 6 },
      ilhas: islandStateManager.serializar(),
      territorios: territoryManager.serializar(),
      chefes: bossManager.serializar()
    });

    const carregado = storage.carregar();

    // Instâncias limpas restauradas do save
    const novoStateMgr = new IslandStateManager();
    const novoTerritoryMgr = new TerritoryManager();
    const novoBossMgr = new BossManager({
      islandRegistry,
      islandStateManager: novoStateMgr,
      territoryManager: novoTerritoryMgr,
      sizeResolver
    });
    novoBossMgr.sincronizarCatalogoIlhas();

    novoStateMgr.restaurar(carregado.ilhas);
    novoTerritoryMgr.restaurar(carregado.territorios);
    novoBossMgr.restaurar(carregado.chefes);

    expect(novoStateMgr.obterEstado('foosha_village').conquistada).toBe(true);
    expect(novoStateMgr.obterEstado('foosha_village').faccaoControladora).toBe('pirata');
    expect(novoBossMgr.stateManager.ehMiniChefeDerrotado('mb_foosha_tenente_bren')).toBe(true);
    expect(novoBossMgr.stateManager.ehChefePrincipalDerrotado('boss_foosha_capitao_garrick')).toBe(true);
    expect(
      novoTerritoryMgr.obterRegiaoPorPoi('foosha_village', 'poi_base_marinha').estado.faccaoControladora
    ).toBe('pirata');
  });
});
