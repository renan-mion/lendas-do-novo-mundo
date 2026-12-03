import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus } from '../src/core/EventBus.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { EquipmentSystem } from '../src/systems/equipment/EquipmentSystem.js';
import { SeastoneSystem } from '../src/systems/equipment/SeastoneSystem.js';
import { DialSystem } from '../src/systems/equipment/DialSystem.js';
import { WeaponForgingSystem } from '../src/systems/equipment/WeaponForgingSystem.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { CampaignDrawerController } from '../src/ui/panels/CampaignDrawerController.js';

describe('Etapa 21.4 — Kairoseki, Dials de Skypiea, Armas Meito e Sistema de Forja', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Kairoseki atravessa intangibilidade Logia sem Haki, suprime Akuma no Mi e protege via Broquel', () => {
    const ps = new PlayerStateService();
    const inv = new InventorySystem(catalogos.itens);
    const eq = new EquipmentSystem(inv);
    const j = ps.obterEstado();
    j.haki = [];

    expect(inv.adicionarItem(j, 'jitte_kairoseki', 1)).toBe(true);
    expect(eq.equipar(j, 'jitte_kairoseki').ok).toBe(true);

    const logiaInimigo = {
      id: 'smoker_teste',
      nome: 'Capitão Logia',
      lado: 'inimigo',
      x: 3,
      y: 5,
      hpAtual: 50,
      hpMax: 50,
      energiaAtual: 40,
      energiaMax: 40,
      defesa: 12,
      movimentoMax: 5,
      movimentoRestante: 5,
      acaoDisponivel: true,
      usuarioAkuma: true,
      akumaNoMi: { id: 'mera_mera', nome: 'Mera Mera', categoria: 'Logia' },
      status: {}
    };

    const engine = new TacticalCombatEngine(10, 10);
    engine.iniciarBatalha(j, 'patrulha_marinha', () => 0.5, [logiaInimigo], {
      posicaoJogador: { x: 2, y: 5 }
    });

    const uJog = engine.obterJogador();
    const uIni = engine.unidades.find((u) => u.id === 'smoker_teste');
    const resAtq = engine.abilitySystem.executarAtaqueBasico(uJog, uIni, () => 0.2);
    expect(resAtq.bloqueadoPorLogia).toBeFalsy();
    expect(resAtq.dano).toBeGreaterThan(0);
    expect(uIni.status.enfraquecidoKairosekiTurnos).toBeGreaterThanOrEqual(2);
    expect(uIni.status.atordoado).toBe(true);

    const poderFruta = {
      id: 'hiken',
      nome: 'Punho de Fogo',
      origem: 'akuma_no_mi',
      categoria: 'Logia',
      custo_energia: 10,
      alcance: 3,
      dano_base: 20
    };
    const resBloq = engine.abilitySystem.executarPoder(
      uIni,
      poderFruta,
      uJog.x,
      uJog.y,
      engine.unidades,
      (x, y) => engine.obterUnidadeEm(x, y)
    );
    expect(resBloq.sucesso).toBe(false);
    expect(resBloq.bloqueadoPorKairoseki).toBe(true);

    const seastone = new SeastoneSystem();
    const defSim = { equipamentos: { acessorio: { id: 'escudo_kairoseki', kairoseki: true } } };
    const red = seastone.reduzirDanoPoderAkumaPorDefesaKairoseki(defSim, 20);
    expect(red.danoFinal).toBeLessThan(20);
  });

  it('2. Dials de Skypiea: Impact Dial absorve dano e descarrega, Reject Dial aplica recuo e Jet Dial aumenta movimento', () => {
    const ps = new PlayerStateService();
    const inv = new InventorySystem(catalogos.itens);
    const j = ps.obterEstado();
    j.hpMax = 60;
    j.hpAtual = 60;

    inv.adicionarItem(j, 'dial_impact', 1);
    inv.adicionarItem(j, 'dial_reject', 1);
    inv.adicionarItem(j, 'dial_jet', 1);
    inv.adicionarItem(j, 'dial_flash', 1);

    const inimigo = {
      id: 'inimigo_dial',
      nome: 'Sacerdote do Céu',
      lado: 'inimigo',
      x: 3,
      y: 5,
      hpAtual: 90,
      hpMax: 90,
      defesa: 10,
      movimentoMax: 5,
      movimentoRestante: 5,
      acaoDisponivel: true,
      danoBase: 14,
      status: {}
    };

    const engine = new TacticalCombatEngine(10, 10);
    engine.iniciarBatalha(j, 'patrulha_marinha', () => 0.5, [inimigo], {
      posicaoJogador: { x: 2, y: 5 }
    });
    const uJog = engine.obterJogador();
    const uIni = engine.unidades.find((u) => u.id === 'inimigo_dial');

    const movAntes = uJog.movimentoRestante;
    const resJet = engine.usarDial('dial_jet');
    expect(resJet.sucesso).toBe(true);
    expect(uJog.movimentoRestante).toBe(movAntes + 3);
    expect(uJog.acaoDisponivel).toBe(true);

    expect(engine.prepararAbsorcaoDial('dial_impact').ok).toBe(true);
    const hpJogAntes = uJog.hpAtual;
    engine.processarTurnoInimigos(() => 0.5);
    expect(uJog.hpAtual).toBe(hpJogAntes);
    expect(uJog.cargasDials.dial_impact.danoArmazenado).toBeGreaterThan(0);

    const armazenado = uJog.cargasDials.dial_impact.danoArmazenado;
    const hpIniAntes = uIni.hpAtual;
    const resImp = engine.usarDial('dial_impact', uIni.id);
    expect(resImp.sucesso).toBe(true);
    expect(resImp.danoTotal).toBe(14 + armazenado);
    expect(uIni.hpAtual).toBe(hpIniAntes - (14 + armazenado));

    uJog.acaoDisponivel = true;
    uIni.x = uJog.x + 1;
    uIni.y = uJog.y;
    const hpJogPreReject = uJog.hpAtual;
    const resRej = engine.usarDial('dial_reject', uIni.id);
    expect(resRej.sucesso).toBe(true);
    expect(resRej.danoTotal).toBeGreaterThanOrEqual(30);
    expect(uJog.hpAtual).toBe(hpJogPreReject - 10);

    j.cargasDials = structuredClone(uJog.cargasDials);
    ps.descansar('longo');
    expect(j.cargasDials.dial_impact.cargasAtuais).toBe(5);
  });

  it('3. Forja, Melhorias (+1 a +5), Revestimento de Kairoseki, Despertar de Lâmina Negra e Casco de Kairoseki', () => {
    const bus = new EventBus();
    const ps = new PlayerStateService(bus);
    const inv = new InventorySystem(catalogos.itens, bus);
    const eq = new EquipmentSystem(inv, bus);
    const forging = new WeaponForgingSystem(inv, eq, bus);
    const shipSvc = new ShipStateService(bus);
    const j = ps.obterEstado();
    j.nivel = 7;
    j.berries = 30000;
    j.haki = [{ id: 'haki_armamento', nome: 'Haki do Armamento' }];

    inv.adicionarItem(j, 'espada_cutelo', 1);
    inv.adicionarItem(j, 'sobretudo_capitao', 1);
    inv.adicionarItem(j, 'aco_wano', 10);
    inv.adicionarItem(j, 'minerio_kairoseki', 4);
    inv.adicionarItem(j, 'pedra_amolar_lendaria', 2);
    inv.adicionarItem(j, 'madeira_adam', 2);

    eq.equipar(j, 'espada_cutelo');
    eq.equipar(j, 'sobretudo_capitao');

    const danoInicial = j.equipamentos.arma.bonus.dano;
    expect(forging.aprimorarEquipamento(j, 'arma').ok).toBe(true);
    expect(forging.aprimorarEquipamento(j, 'arma').ok).toBe(true);
    expect(forging.aprimorarEquipamento(j, 'arma').ok).toBe(true);
    expect(j.equipamentos.arma.nivelForja).toBe(3);
    expect(j.equipamentos.arma.bonus.dano).toBe(danoInicial + 6);

    const defAntes = j.defesa;
    expect(forging.aprimorarEquipamento(j, 'armadura').ok).toBe(true);
    expect(j.defesa).toBe(defAntes + 1);

    const resKair = forging.revestirArmaComKairoseki(j);
    expect(resKair.ok).toBe(true);
    expect(j.equipamentos.arma.kairoseki).toBe(true);
    expect(j.equipamentos.arma.pontaApenas).toBe(true);

    const danoPreNegra = j.equipamentos.arma.bonus.dano;
    const resNegra = forging.despertarLaminaNegra(j);
    expect(resNegra.ok).toBe(true);
    expect(j.equipamentos.arma.laminaNegra).toBe(true);
    expect(j.equipamentos.arma.bonus.dano).toBe(danoPreNegra + 5);
    expect(j.equipamentos.arma.grau).toBe('wazamono');

    const cascoAntes = shipSvc.obterEstado().cascoMax;
    const resCasco = forging.executarReceita(j, 'forja_casco_kairoseki_navio', shipSvc);
    expect(resCasco.ok).toBe(true);
    expect(shipSvc.obterEstado().melhorias.cascoKairoseki).toBe(true);
    expect(shipSvc.obterEstado().cascoMax).toBe(cascoAntes + 25);
  });

  it('4. UI da Mochila/Forja e persistência em save preservam Meito, Lâmina Negra, Kairoseki e Dials', () => {
    const bus = new EventBus();
    const ps = new PlayerStateService(bus);
    const inv = new InventorySystem(catalogos.itens, bus);
    const eq = new EquipmentSystem(inv, bus);
    const forging = new WeaponForgingSystem(inv, eq, bus);
    const dialSys = new DialSystem();
    const j = ps.obterEstado();
    j.nivel = 6;
    j.berries = 20000;

    inv.adicionarItem(j, 'meito_wado_ichimonji', 1);
    inv.adicionarItem(j, 'aco_wano', 3);
    inv.adicionarItem(j, 'minerio_kairoseki', 2);
    inv.adicionarItem(j, 'dial_flame', 1);
    eq.equipar(j, 'meito_wado_ichimonji');
    dialSys.garantirEstadoDials(j);
    j.cargasDials.dial_flame.cargasAtuais = 4;

    const app = {
      bus,
      playerService: ps,
      inventorySystem: inv,
      equipmentSystem: eq,
      forgingSystem: forging,
      dialSystem: dialSys
    };

    const drawer = new CampaignDrawerController(app);
    drawer.abaAtiva = 'mochila';
    drawer.renderizar();

    const btnReforjar = document.querySelector('[data-forge-upgrade="arma"]');
    expect(btnReforjar).not.toBeNull();
    btnReforjar.click();
    expect(j.equipamentos.arma.nivelForja).toBe(1);

    const btnKair = document.getElementById('btn-forja-kairoseki');
    expect(btnKair).not.toBeNull();
    btnKair.click();
    expect(j.equipamentos.arma.kairoseki).toBe(true);

    const mapa = new Map();
    const storageMock = {
      getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
      setItem: (k, v) => mapa.set(k, String(v)),
      removeItem: (k) => mapa.delete(k)
    };
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, storageMock);
    storage.salvar({ cenaAtual: 'ExplorationScene', jogador: j });
    const restaurado = storage.carregar();

    expect(restaurado.jogador.equipamentos.arma.id).toBe('meito_wado_ichimonji');
    expect(restaurado.jogador.equipamentos.arma.grau).toBe('o_wazamono');
    expect(restaurado.jogador.equipamentos.arma.nivelForja).toBe(1);
    expect(restaurado.jogador.equipamentos.arma.kairoseki).toBe(true);
    expect(restaurado.jogador.cargasDials.dial_flame.cargasAtuais).toBe(4);
  });
});
