import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus } from '../src/core/EventBus.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { MedicalLogSystem } from '../src/systems/medical/MedicalLogSystem.js';
import { GrandLineDisasterSystem } from '../src/systems/navigation/GrandLineDisasterSystem.js';
import { UnderworldMarketSystem } from '../src/systems/economy/UnderworldMarketSystem.js';
import { DevilFruitManager } from '../src/systems/devil-fruits/DevilFruitManager.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { SupplyManager } from '../src/systems/supplies/SupplyManager.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { CampaignDrawerController } from '../src/ui/panels/CampaignDrawerController.js';

describe('Etapa 21.5 — Log Médico, Desastres da Grand Line, Mercado Negro e Avaliação de Akuma no Mi', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Log Médico: contrai doenças, aplica efeitos reais em combate (Praga Ice Oni / Múmia) e cura com medicamentos e Médico de Bordo', () => {
    const bus = new EventBus();
    const ps = new PlayerStateService(bus);
    const inv = new InventorySystem(catalogos.itens, bus);
    const med = ps.medicalLogSystem;
    const j = ps.obterEstado();

    expect(med.listarDoencasCatalogo()).toHaveLength(10);
    expect(med.listarMedicamentosCatalogo()).toHaveLength(7);

    // Contrai Praga Ice Oni (+3 dano físico, -3 defesa, 4 dano/turno) e Praga da Múmia (+40% custo energia)
    expect(med.contrairDoenca(j, 'ice_oni_plague', { ignorarTeste: true }).infectado).toBe(true);
    expect(med.contrairDoenca(j, 'mummy_plague', { ignorarTeste: true }).infectado).toBe(true);
    expect(j.doencasAtivas).toHaveLength(2);

    // Em combate: custo de energia aumenta (+40% Múmia) e dano por turno drena HP no início da rodada do jogador
    const engine = new TacticalCombatEngine(10, 10);
    engine.iniciarBatalha(j, 'patrulha_marinha', () => 0.5);
    const uJog = engine.obterJogador();
    const hpPreRodada = uJog.hpAtual;
    const resTurnoIni = engine.processarTurnoInimigos(() => 0.99);
    expect(uJog.hpAtual).toBeLessThan(hpPreRodada);
    expect(resTurnoIni.acoesInimigos.some((a) => a.inimigoId === 'status_medico')).toBe(true);

    // Usar Anticorpo Chopperphage via InventorySystem cura Ice Oni e Múmia!
    inv.adicionarItem(j, 'chopperphage_cure', 1);
    const resUso = inv.usarConsumivel(j, 'chopperphage_cure');
    expect(resUso.ok).toBe(true);
    expect(j.doencasAtivas).toHaveLength(0);

    // Escorbuto tratado gratuitamente por Médico de Bordo
    expect(med.contrairDoenca(j, 'scurvy', { ignorarTeste: true }).infectado).toBe(true);
    const resMed = med.realizarTratamentoMedico(j, { temMedicoBordo: true, rng: () => 0.85 });
    expect(resMed.ok).toBe(true);
    expect(resMed.custoPago).toBe(0);
    expect(j.doencasAtivas).toHaveLength(0);
  });

  it('2. Desastres da Grand Line: Casco de Kairoseki anula Calm Belt e Knock Up Stream recompensa audácia com Dial', () => {
    const bus = new EventBus();
    const ps = new PlayerStateService(bus);
    const inv = new InventorySystem(catalogos.itens, bus);
    const shipSvc = new ShipStateService(bus);
    const crew = new CrewManagementSystem(bus);
    const disSys = new GrandLineDisasterSystem(bus);
    const j = ps.obterEstado();
    j.berries = 10000;

    // 2A. Calm Belt com Casco de Kairoseki libera opção de travessia imune
    shipSvc.obterEstado().melhorias.cascoKairoseki = true;
    const evCalm = disSys.criarEventoDesastre('calm_belt_sea_kings', {
      jogador: j,
      shipService: shipSvc,
      crewSystem: crew
    });
    const opKair = evCalm.opcoes.find((o) => o.rotulo.includes('Casco de Kairoseki'));
    expect(opKair).toBeDefined();
    const casquePre = shipSvc.obterEstado().cascoAtual;
    const msgCalm = opKair.executar();
    expect(msgCalm).toContain('Kairoseki');
    expect(shipSvc.obterEstado().cascoAtual).toBe(casquePre);

    // 2B. Knock Up Stream enfrentado de frente concede Berries e Breath Dial!
    const evKnock = disSys.criarEventoDesastre('knock_up_stream', {
      jogador: j,
      shipService: shipSvc,
      crewSystem: crew,
      inventorySystem: inv,
      medicalLogSystem: ps.medicalLogSystem
    });
    const opAudacia = evKnock.opcoes.find((o) => o.rotulo.includes('Enfrentar'));
    expect(opAudacia).toBeDefined();
    const berriesAntes = j.berries;
    opAudacia.executar();
    expect(j.berries).toBeGreaterThan(berriesAntes);
    expect(j.inventario.some((i) => i.id === 'dial_breath')).toBe(true);
  });

  it('3. Mercado Negro & Avaliação de Akuma no Mi: avaliador 50%/Arqueólogo, Enciclopédia 100% grátis, revenda e consumo', () => {
    const bus = new EventBus();
    const ps = new PlayerStateService(bus);
    const inv = new InventorySystem(catalogos.itens, bus);
    const dfm = new DevilFruitManager({ bus });
    dfm.vincularServicos({ inventorySystem: inv });
    const uw = new UnderworldMarketSystem({ devilFruitManager: dfm, inventorySystem: inv, bus });

    const j = ps.obterEstado();
    j.berries = 50000;

    // Compra 2 Frutas Misteriosas no Submundo
    const c1 = uw.comprarOferta(j, 'uw_fruta_misteriosa_comum', { prestigioScore: 3, rng: () => 0.1 });
    const c2 = uw.comprarOferta(j, 'uw_fruta_misteriosa_rara', { prestigioScore: 3, rng: () => 0.2 });
    expect(c1.ok).toBe(true);
    expect(c2.ok).toBe(true);
    expect(j.frutasMisteriosas).toHaveLength(2);
    expect(j.frutasMisteriosas[0].avaliada).toBe(false);

    // Avaliação com Arqueólogo (chance 75%, rng 0.65 -> sucesso!)
    const av1 = uw.avaliarFrutaMisteriosa(j, c1.frutaMisteriosa.uid, { temArqueologo: true, rng: () => 0.65 });
    expect(av1.ok).toBe(true);
    expect(av1.sucessoAvaliacao).toBe(true);
    expect(av1.fruta.avaliada).toBe(true);

    // Venda da fruta avaliada rende valor cheio (lucro sobre compra!)
    const berriesPreVenda = j.berries;
    const venda = uw.venderFrutaMisteriosa(j, c1.frutaMisteriosa.uid);
    expect(venda.ok).toBe(true);
    expect(j.berries).toBeGreaterThan(berriesPreVenda + 5500);

    // Compra da Enciclopédia das Akuma no Mi -> avaliação 100% garantida e gratuita!
    const compEnc = uw.comprarOferta(j, 'uw_enciclopedia_akuma', { prestigioScore: 3 });
    expect(compEnc.ok).toBe(true);
    expect(j.possuiEnciclopediaAkuma).toBe(true);

    const berriesPreEncAv = j.berries;
    const av2 = uw.avaliarFrutaMisteriosa(j, c2.frutaMisteriosa.uid, { rng: () => 0.99 });
    expect(av2.sucessoAvaliacao).toBe(true);
    expect(av2.custoPago).toBe(0);
    expect(j.berries).toBe(berriesPreEncAv);

    // Consumir fruta misteriosa concede a Akuma no Mi ao jogador
    const cons = uw.consumirFrutaMisteriosa(j, c2.frutaMisteriosa.uid);
    expect(cons.ok).toBe(true);
    expect(j.akumaNoMi).not.toBeNull();
    expect(j.frutasMisteriosas).toHaveLength(0);
  });

  it('4. UI (Provisões/Log Médico e Reputação/Mercado Negro) e persistência em save preservam doenças, enciclopédia e frutas misteriosas', () => {
    const bus = new EventBus();
    const ps = new PlayerStateService(bus);
    const inv = new InventorySystem(catalogos.itens, bus);
    const dfm = new DevilFruitManager({ bus });
    dfm.vincularServicos({ inventorySystem: inv });
    const uw = new UnderworldMarketSystem({ devilFruitManager: dfm, inventorySystem: inv, bus });
    const crew = new CrewManagementSystem(bus);
    const rep = new ReputationAndWorldSystem(bus);
    const supply = new SupplyManager({ bus });
    const disSys = new GrandLineDisasterSystem(bus);

    const j = ps.obterEstado();
    j.berries = 30000;
    ps.medicalLogSystem.contrairDoenca(j, 'blue_disease', { ignorarTeste: true });
    inv.adicionarItem(j, 'soro_antibiotico', 1);

    const app = {
      bus,
      playerService: ps,
      inventorySystem: inv,
      medicalLogSystem: ps.medicalLogSystem,
      underworldMarketSystem: uw,
      crewSystem: crew,
      reputationSystem: rep,
      supplyManager: supply,
      disasterSystem: disSys,
      sceneManager: { cenaAtual: 'ExplorationScene' }
    };

    const drawer = new CampaignDrawerController(app);

    // Aba Provisões: exibe Log Médico e botão de usar Soro Antibiótico cura Doença Azul
    drawer.abaAtiva = 'provisoes';
    drawer.renderizar();
    const btnMed = document.querySelector('[data-use-med="soro_antibiotico"]');
    expect(btnMed).not.toBeNull();
    btnMed.click();
    expect(j.doencasAtivas).toHaveLength(0);

    // Aba Reputação: Mercado Negro compra Enciclopédia e Fruta Misteriosa e avalia
    drawer.abaAtiva = 'reputacao';
    drawer.renderizar();
    document.querySelector('[data-uw-buy="uw_enciclopedia_akuma"]')?.click();
    expect(j.possuiEnciclopediaAkuma).toBe(true);
    document.querySelector('[data-uw-buy="uw_fruta_misteriosa_comum"]')?.click();
    expect(j.frutasMisteriosas).toHaveLength(1);

    // Adiciona uma doença para validar persistência no save
    ps.medicalLogSystem.contrairDoenca(j, 'scurvy', { ignorarTeste: true });

    const mapa = new Map();
    const storageMock = {
      getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
      setItem: (k, v) => mapa.set(k, String(v)),
      removeItem: (k) => mapa.delete(k)
    };
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, storageMock);
    storage.salvar({
      cenaAtual: 'ExplorationScene',
      jogador: j,
      desastresGrandLine: disSys.serializar()
    });
    const restaurado = storage.carregar();

    expect(restaurado.jogador.possuiEnciclopediaAkuma).toBe(true);
    expect(restaurado.jogador.frutasMisteriosas).toHaveLength(1);
    expect(restaurado.jogador.doencasAtivas).toHaveLength(1);
    expect(restaurado.jogador.doencasAtivas[0].id).toBe('scurvy');
  });
});
