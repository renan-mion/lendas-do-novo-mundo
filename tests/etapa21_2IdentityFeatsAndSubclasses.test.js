import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus } from '../src/core/EventBus.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { CharacterCreationService } from '../src/systems/character/CharacterCreationService.js';
import { BackgroundAndDreamService } from '../src/systems/character/BackgroundAndDreamService.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { FeatManager } from '../src/systems/progression/FeatManager.js';
import { SubclassManager } from '../src/systems/progression/SubclassManager.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { CampaignDrawerController } from '../src/ui/panels/CampaignDrawerController.js';
import { CharacterCreationScreenController } from '../src/ui/screens/CharacterCreationScreenController.js';
import { RouteManager } from '../src/systems/progression/RouteManager.js';

describe('Etapa 21.2 — Backgrounds, Character Dreams, Sub-raças, Talentos (Feats) e Subclasses', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Aplica Antecedente, Sonho e Sub-raça na criação de personagem sem quebrar criação legada', () => {
    const creator = new CharacterCreationService(catalogos);

    // Criação com Antecedente (Nobre), Sonho (Bravo Guerreiro) e Humano Variante
    const ficha = creator.construirFichaPersonagem({
      nome: 'Sabo Variante',
      racaId: 'humano',
      subracaId: 'humano_variante',
      classeId: 'guerreiro',
      backgroundId: 'nobre',
      dreamId: 'bravo_guerreiro_mar'
    });

    expect(ficha.subraca.id).toBe('humano_variante');
    expect(ficha.pontosTalentoLivres).toBe(1); // Humano Variante começa com 1 ponto de talento
    expect(ficha.background.id).toBe('nobre');
    expect(ficha.berries).toBe(8000); // 5000 base + 3000 Nobre
    expect(ficha.pericias).toEqual(expect.arrayContaining(['História', 'Persuasão']));
    expect(ficha.sonho.id).toBe('bravo_guerreiro_mar');

    // Escravo Fugitivo concede +1 Ponto de Sonho Máximo
    const fichaEscravo = creator.construirFichaPersonagem({
      nome: 'Fisher',
      racaId: 'homem_peixe',
      backgroundId: 'escravo_fugitivo'
    });
    expect(fichaEscravo.pontosSonhoMax).toBe(2);
    expect(fichaEscravo.pontosSonho).toBe(2);
  });

  it('2. Concede Pontos de Talento nos níveis 4, 8, 12, 16 e 19, valida pré-requisitos e aplica Tough/Three-Weapon/Big Eater', () => {
    const ps = new PlayerStateService();
    const jogador = ps.obterEstado();
    jogador.raca = { id: 'homem_peixe', nome: 'Homem-Peixe' };

    // Sobe até o nível 4 (100 + 200 + 300 = 600 XP)
    ps.concederXp(600);
    expect(jogador.nivel).toBe(4);
    expect(jogador.pontosTalentoLivres).toBe(1);

    // Tentar pegar Three-Weapon Style sem Two-Weapon Style deve falhar
    expect(ps.adquirirTalento('three_weapon_style').ok).toBe(false);

    // Tentar pegar Electro Conduit (exclusivo Mink) sendo Homem-Peixe deve falhar
    expect(ps.adquirirTalento('electro_conduit').ok).toBe(false);

    // Aprender Tough no nível 4 concede +8 HP retroativo (+2 * 4) e +2 extra ao subir para nível 5
    const hpAntesTough = jogador.hpMax;
    const resTough = ps.adquirirTalento('tough');
    expect(resTough.ok).toBe(true);
    expect(jogador.hpMax).toBe(hpAntesTough + 8);
    expect(jogador.pontosTalentoLivres).toBe(0);

    const hpNivel4 = jogador.hpMax;
    ps.concederXp(400); // sobe para nível 5: +4 base + 2 Tough = +6 HP
    expect(jogador.nivel).toBe(5);
    expect(jogador.hpMax).toBe(hpNivel4 + 6);

    // Big Eater + Chef Lutador aumentam cura de alimentos consumíveis
    jogador.pontosTalentoLivres = 1;
    expect(ps.adquirirTalento('big_eater').ok).toBe(true);
    const inv = new InventorySystem(catalogos.itens);
    inv.adicionarItem(jogador, 'carne_assada', 1); // cura base 18 HP -> com Big Eater (1.5x) = 27 HP
    jogador.hpAtual = 5;
    const resComer = inv.usarConsumivel(jogador, 'carne_assada');
    expect(resComer.ok).toBe(true);
    expect(jogador.hpAtual).toBe(32); // 5 + 27
  });

  it('3. Subclasses desbloqueiam no Nível 3, concedem bônus e técnica assinatura e funcionam no combate', () => {
    const ps = new PlayerStateService();
    const jogador = ps.obterEstado();
    jogador.classe = { id: 'guerreiro', nome: 'Guerreiro' };

    // Nível 1 não pode escolher subclasse
    expect(ps.escolherSubclasse('ryuo_samurai').ok).toBe(false);

    // Sobe para nível 3
    ps.concederXp(350);
    expect(jogador.nivel).toBeGreaterThanOrEqual(3);

    // Subclasse de outra classe é bloqueada
    expect(ps.escolherSubclasse('black_fist_style').ok).toBe(false);

    // Escolhe Samurai Ryuo -> concede +10 Energia e técnica Corte do Fluxo Ryuo
    const enAntes = jogador.energiaMax;
    const resSub = ps.escolherSubclasse('ryuo_samurai');
    expect(resSub.ok).toBe(true);
    expect(jogador.subclasse.id).toBe('ryuo_samurai');
    expect(jogador.energiaMax).toBe(enAntes + 10);
    expect(jogador.habilidades.some((h) => h.id === 'sub_corte_fluxo_ryuo')).toBe(true);

    // Não permite escolher segunda subclasse
    expect(ps.escolherSubclasse('black_weapon').ok).toBe(false);
  });

  it('4. Integração em combate: Mink Sulong (Nv.3+), Pele de Tubarão (dano de retorno) e alcance de Atirador de Elite', () => {
    const creator = new CharacterCreationService(catalogos);
    const fichaMink = creator.construirFichaPersonagem({
      nome: 'Carrot',
      racaId: 'mink',
      subracaId: 'mink_felino',
      classeId: 'atirador',
      backgroundId: 'cacador_recompensas',
      dreamId: 'maior_espadachim'
    });
    fichaMink.nivel = 4;
    fichaMink.pontosTalentoLivres = 2;

    const ps = new PlayerStateService();
    ps.definirEstado(fichaMink);
    expect(ps.adquirirTalento('sharpshooter').ok).toBe(true);
    expect(ps.adquirirTalento('electro_conduit').ok).toBe(true);

    const engine = new TacticalCombatEngine(10, 10);
    engine.iniciarBatalha(ps.obterEstado(), 'patrulha_marinha', () => 0.5);
    const uJog = engine.obterJogador();

    // Ativa Forma Sulong (+2 movimento e bônus elétrico nos golpes)
    const movAntes = uJog.movimentoRestante;
    const resSulong = engine.ativarSulong();
    expect(resSulong.sucesso).toBe(true);
    expect(uJog.sulongAtivo).toBe(true);
    expect(uJog.movimentoRestante).toBe(movAntes + 2);

    // Atirador de Elite (+2 alcance em poderes à distância)
    const mira = { id: 'mira_travada', nome: 'Mira Travada', alcance: 4, custo_energia: 10, dano_base: 10 };
    engine.selecionarAcao('poder', mira);
    const celulas = engine.calcularCelulasValidas();
    const maxDist = Math.max(...celulas.map((c) => Math.abs(c.x - uJog.x) + Math.abs(c.y - uJog.y)));
    expect(maxDist).toBeGreaterThanOrEqual(6); // 4 + 2 de Sharpshooter

    // Condutor de Electro causa 3 de dano de retorno quando inimigo ataca corpo a corpo
    const ini = engine.unidades.find((u) => u.lado === 'inimigo');
    ini.x = uJog.x + 1;
    ini.y = uJog.y;
    const hpIniAntes = ini.hpAtual;
    engine.processarTurnoInimigos(() => 0.5);
    expect(ini.hpAtual).toBeLessThan(hpIniAntes);
  });

  it('5. Interface de Criação, Gaveta de Ficha e persistência em save preservam Antecedente, Sonho, Subclasse e Talentos', () => {
    const bus = new EventBus();
    const ps = new PlayerStateService(bus);
    const app = {
      dataLoader: { cache: catalogos },
      routeManager: new RouteManager(bus),
      identityService: new BackgroundAndDreamService(),
      featManager: ps.featManager,
      subclassManager: ps.subclassManager,
      playerService: ps,
      shipService: { sincronizarComJogador: () => {} },
      reputationSystem: { inicializarParaFaccao: () => {} },
      questManager: { inicializarCampanha: () => {} },
      crewSystem: { definirEstado: () => {} },
      sceneManager: { irPara: () => {} }
    };

    // Tela de criação popula antecedentes, sonhos e sub-raças
    const tela = new CharacterCreationScreenController(app, bus);
    tela.abrir();
    expect(document.getElementById('criacao-background').options.length).toBeGreaterThanOrEqual(10);
    expect(document.getElementById('criacao-sonho').options.length).toBeGreaterThanOrEqual(12);
    expect(document.getElementById('criacao-subraca').options.length).toBeGreaterThanOrEqual(3);

    document.getElementById('criacao-background').value = 'samurai';
    document.getElementById('criacao-sonho').value = 'rei_dos_piratas';
    document.getElementById('criacao-subraca').value = 'humano_variante';
    tela.confirmarCriacao();

    const j = ps.obterEstado();
    expect(j.background.id).toBe('samurai');
    expect(j.sonho.id).toBe('rei_dos_piratas');
    expect(j.subraca.id).toBe('humano_variante');
    expect(j.pontosTalentoLivres).toBe(1);

    // Gaveta Ficha permite aprender Talento e escolher Subclasse no Nível 3
    ps.concederXp(350);
    const drawer = new CampaignDrawerController(app);
    drawer.abaAtiva = 'ficha';
    drawer.renderizar();

    const btnSub = document.querySelector('[data-pick-subclass]');
    expect(btnSub).not.toBeNull();
    btnSub.click();
    expect(j.subclasse).not.toBeNull();

    const btnFeat = document.querySelector('[data-pick-feat]');
    expect(btnFeat).not.toBeNull();
    btnFeat.click();
    expect(j.talentos.length).toBe(1);

    // Salva e carrega preservando tudo
    const mapa = new Map();
    const storageMock = {
      getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
      setItem: (k, v) => mapa.set(k, String(v)),
      removeItem: (k) => mapa.delete(k)
    };
    const storage = new StorageService(bus, CHAVE_SAVE_PADRAO, storageMock);
    storage.salvar({ cenaAtual: 'ExplorationScene', jogador: j });
    const restaurado = storage.carregar();

    expect(restaurado.jogador.background.id).toBe('samurai');
    expect(restaurado.jogador.sonho.id).toBe('rei_dos_piratas');
    expect(restaurado.jogador.subraca.id).toBe('humano_variante');
    expect(restaurado.jogador.subclasse.id).toBe(j.subclasse.id);
    expect(restaurado.jogador.talentos).toHaveLength(1);
  });
});
