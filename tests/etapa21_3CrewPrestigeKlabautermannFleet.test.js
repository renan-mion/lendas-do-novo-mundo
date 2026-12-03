import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus } from '../src/core/EventBus.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { KlabautermannSystem } from '../src/systems/ships/KlabautermannSystem.js';
import { FleetCommandSystem } from '../src/systems/crew/FleetCommandSystem.js';
import { ShipManager } from '../src/world/ships/ShipManager.js';
import { NavalCombatManager } from '../src/systems/naval/combat/NavalCombatManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { CampaignDrawerController } from '../src/ui/panels/CampaignDrawerController.js';

describe('Etapa 21.3 — 12 Crew Roles, Pirate Prestige, Salários/Motim, Klabautermann e Grande Frota', () => {
  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. 12 papéis oficiais escalam com Pirate Prestige (Tiers 1, 2 e 3) e permitem reatribuição de função', () => {
    const crew = new CrewManagementSystem(new EventBus());
    expect(crew.roleSystem.listarPapeis()).toHaveLength(12);

    const jogador = { nivel: 8, berries: 20000 };
    expect(crew.recrutar(jogador, 'crew_koby_cadete').ok).toBe(true); // navegador
    expect(crew.recrutar(jogador, 'crew_yassop_atirador').ok).toBe(true); // atirador
    expect(crew.recrutar(jogador, 'crew_jin_timoneiro').ok).toBe(true); // timoneiro
    expect(crew.recrutar(jogador, 'crew_dante_intendente').ok).toBe(true); // intendente

    // Prestígio inicial (nv 1, fama 0) -> Tier 1
    const pBaixo = crew.calcularPrestigio({ nivelJogador: 1, fama: 0, recompensaBerries: 0 });
    expect(pBaixo.tierAtual).toBe(1);
    const modsT1 = crew.obterModificadoresPapeis({ nivelJogador: 1, fama: 0, recompensaBerries: 0 });

    // Prestígio alto (nv 10, fama 100, 5 ilhas) -> Tier 3
    const pAlto = crew.calcularPrestigio({
      nivelJogador: 10,
      fama: 100,
      recompensaBerries: 60000000,
      ilhasDescobertas: 5
    });
    expect(pAlto.score).toBeGreaterThanOrEqual(5);
    expect(pAlto.tierAtual).toBe(3);
    const modsT3 = crew.obterModificadoresPapeis({
      nivelJogador: 10,
      fama: 100,
      recompensaBerries: 60000000,
      ilhasDescobertas: 5
    });

    expect(modsT3.bonusDanoNaval).toBeGreaterThan(modsT1.bonusDanoNaval);
    expect(modsT3.bonusVelocidadeNavio).toBeGreaterThan(modsT1.bonusVelocidadeNavio);
    expect(modsT3.descontoSalarios).toBeGreaterThan(0);

    // Reatribuição de papel oficial
    const resPapel = crew.atribuirPapel('crew_koby_cadete', 'lookout');
    expect(resPapel.ok).toBe(true);
    expect(crew.obterEstado().membros.find((m) => m.id === 'crew_koby_cadete').papelOficialId).toBe('lookout');
  });

  it('2. Salários, Lealdade, Partilha de Saque, Motim e Resolução por Discurso/Pagamento/Expulsão', () => {
    const crew = new CrewManagementSystem(new EventBus());
    const jogador = {
      nivel: 5,
      berries: 5000,
      atributos: { carisma: 16 },
      haki: [{ id: 'haki_do_rei', nome: 'Haki do Rei' }]
    };

    expect(crew.recrutar(jogador, 'crew_kenzo_combatente').ok).toBe(true);
    expect(crew.recrutar(jogador, 'crew_sano_cozinheiro').ok).toBe(true);

    // Pagamento em dia eleva lealdade
    const lealdadeAntes = crew.obterEstado().lealdadeMedia;
    const resPago = crew.pagarSalarios(jogador);
    expect(resPago.ok).toBe(true);
    expect(resPago.pago).toBe(true);
    expect(crew.obterEstado().lealdadeMedia).toBeGreaterThan(lealdadeAntes);

    // Partilha de saque voluntária
    const resSaque = crew.distribuirSaque(jogador, 500);
    expect(resSaque.ok).toBe(true);

    // Zera Berries e força dois atrasos seguidos para derrubar lealdade e disparar motim
    jogador.berries = 0;
    crew.membros.forEach((m) => {
      m.lealdade = 25;
      m.pagamentosAtrasados = 1;
    });
    const resAtraso = crew.pagarSalarios(jogador, null, { rng: () => 0.01 });
    expect(resAtraso.pago).toBe(false);
    expect(crew.obterEstado().motimAtivo).not.toBeNull();

    // Resolve motim via Discurso do Capitão (Carisma 16 = +3, Haki do Rei = +4, dado alto -> sucesso)
    const resDiscurso = crew.resolverMotim('discurso_capitao', jogador, { rng: () => 0.7 });
    expect(resDiscurso.ok).toBe(true);
    expect(resDiscurso.resolvido).toBe(true);
    expect(crew.obterEstado().motimAtivo).toBeNull();
    expect(crew.obterEstado().membros).toHaveLength(2);

    // Testa resolução por expulsão
    crew.membros[0].lealdade = 10;
    crew.membros[0].pagamentosAtrasados = 3;
    crew.avaliarMotim({ rng: () => 0.01 });
    expect(crew.obterEstado().motimAtivo).not.toBeNull();
    const resExpulsar = crew.resolverMotim('expulsar', jogador);
    expect(resExpulsar.ok).toBe(true);
    expect(crew.obterEstado().membros.length).toBeLessThan(2);
  });

  it('3. Klabautermann evolui com cuidados/viagens e dispara Milagre salvando o navio em combate naval', () => {
    const bus = new EventBus();
    const shipMgr = new ShipManager({ bus });
    const klab = new KlabautermannSystem(bus);
    const navio = shipMgr.obterNavioJogador();

    expect(klab.obterEstagio().id).toBe('adormecido');

    // Cuida do navio repetidamente com bônus de carpinteiro até Manifestado (70+)
    navio.cascoAtual = 60;
    for (let i = 0; i < 6; i++) {
      klab.cuidarDoNavio(navio, 4); // +10 vínculo cada vez
    }
    expect(klab.obterEstado().vinculo).toBeGreaterThanOrEqual(70);
    expect(klab.obterEstagio().permiteMilagre).toBe(true);
    expect(navio.cascoAtual).toBe(navio.cascoMax);

    // Combate naval: força inimigo a zerar casco do jogador e verifica Milagre do Klabautermann
    const combat = new NavalCombatManager({
      bus,
      shipManager: shipMgr,
      klabautermannSystem: klab
    });
    const inimigo = shipMgr.criarEmbarcacaoMundo('corveta_marinha');
    combat.iniciarCombate({ navioJogador: navio, naviosInimigos: [inimigo], distanciaInicial: 2 });

    // Deixa casco crítico (1 HP) e executa ação de aproximar para sofrer disparo inimigo certeiro
    navio.cascoAtual = 1;
    const resTurno = combat.executarAcao('aproximar', { rng: () => 0.05 });
    expect(resTurno.ok).toBe(true);
    expect(resTurno.encerrado).toBe(false); // Não afundou graças ao Milagre!
    expect(navio.cascoAtual).toBeGreaterThanOrEqual(15);
    expect(klab.obterEstado().milagreUsadoNaBatalhaAtual).toBe(true);
  });

  it('4. Grande Frota (Fleet Command): recruta divisões por Prestígio, executa operações e dispara Barragem Naval', () => {
    const bus = new EventBus();
    const fleet = new FleetCommandSystem(bus);
    const shipMgr = new ShipManager({ bus });
    const shipSvc = new ShipStateService(bus);
    const jogador = { nivel: 6, berries: 25000 };

    // Prestígio 1 não desbloqueia frota
    expect(fleet.recrutarDivisao(jogador, 'escuna_corsaria_aliada', { prestigioScore: 1 }).ok).toBe(false);

    // Prestígio 4 permite recrutar múltiplas divisões
    const d1 = fleet.recrutarDivisao(jogador, 'escuna_corsaria_aliada', { prestigioScore: 4 });
    const d2 = fleet.recrutarDivisao(jogador, 'navio_medico_apoio', { prestigioScore: 4 });
    expect(d1.ok).toBe(true);
    expect(d2.ok).toBe(true);
    expect(fleet.obterEstado().divisoes).toHaveLength(2);

    // Operação autônoma gera Berries, Suprimentos e Prestígio de Frota
    const berriesAntes = jogador.berries;
    const op = fleet.executarMissaoDivisao(d1.divisao.id, 'escolta_territorial', jogador, shipSvc);
    expect(op.ok).toBe(true);
    expect(jogador.berries).toBeGreaterThan(berriesAntes);
    expect(fleet.prestigioBonusFrota).toBeGreaterThanOrEqual(2);

    // Barragem da Grande Frota em Combate Naval (1x por batalha)
    const combat = new NavalCombatManager({
      bus,
      shipManager: shipMgr,
      fleetCommandSystem: fleet
    });
    const navioJog = shipMgr.obterNavioJogador();
    navioJog.cascoAtual = navioJog.cascoMax - 20;
    const ini = shipMgr.criarEmbarcacaoMundo('corveta_marinha');
    const cascoIniAntes = ini.cascoAtual;

    combat.iniciarCombate({ navioJogador: navioJog, naviosInimigos: [ini], distanciaInicial: 4 });
    const resFrota = combat.executarAcao('convocar_frota', { rng: () => 0.99 });
    expect(resFrota.ok).toBe(true);
    expect(ini.cascoAtual).toBeLessThan(cascoIniAntes);

    // Segunda convocação na mesma batalha deve ser bloqueada
    const resRepetido = combat.executarAcao('convocar_frota');
    expect(resRepetido.ok).toBe(false);
  });

  it('5. UI da aba Tripulação e persistência em save preservam papéis, lealdade, Klabautermann e Grande Frota', () => {
    const bus = new EventBus();
    const ps = new PlayerStateService(bus);
    const j = ps.obterEstado();
    j.nivel = 6;
    j.berries = 20000;

    const crew = new CrewManagementSystem(bus);
    const klab = new KlabautermannSystem(bus);
    const fleet = new FleetCommandSystem(bus);
    const shipSvc = new ShipStateService(bus);
    const rep = new ReputationAndWorldSystem(bus);
    rep.registrarFeito('pirata', 50);

    crew.recrutar(j, 'crew_mira_carpinteira');

    const app = {
      bus,
      playerService: ps,
      crewSystem: crew,
      klabautermannSystem: klab,
      fleetCommandSystem: fleet,
      shipService: shipSvc,
      reputationSystem: rep
    };

    const drawer = new CampaignDrawerController(app);
    drawer.abaAtiva = 'tripulacao';
    drawer.renderizar();

    // Botões de Cuidado Klabautermann e Recrutamento de Frota presentes e funcionais
    const btnKlab = document.getElementById('btn-cuidar-navio-klab');
    expect(btnKlab).not.toBeNull();
    btnKlab.click();
    expect(klab.obterEstado().vinculo).toBeGreaterThan(15);

    const btnRecruitFleet = document.querySelector('[data-fleet-recruit]');
    expect(btnRecruitFleet).not.toBeNull();
    btnRecruitFleet.click();
    expect(fleet.obterEstado().divisoes).toHaveLength(1);

    // Persistência via StorageService
    const mapa = new Map();
    const storageMock = {
      getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
      setItem: (k, v) => mapa.set(k, String(v)),
      removeItem: (k) => mapa.delete(k)
    };
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, storageMock);
    storage.salvar({
      cenaAtual: 'NavigationScene',
      jogador: ps.obterEstado(),
      tripulacao: crew.obterEstado(),
      klabautermann: klab.serializar(),
      frota: fleet.serializar()
    });

    const salvo = storage.carregar();
    const crew2 = new CrewManagementSystem(bus);
    const klab2 = new KlabautermannSystem(bus);
    const fleet2 = new FleetCommandSystem(bus);
    crew2.definirEstado(salvo.tripulacao);
    klab2.restaurar(salvo.klabautermann);
    fleet2.restaurar(salvo.frota);

    expect(crew2.obterEstado().membros).toHaveLength(1);
    expect(klab2.obterEstado().vinculo).toBe(klab.obterEstado().vinculo);
    expect(fleet2.obterEstado().divisoes).toHaveLength(1);
  });
});
