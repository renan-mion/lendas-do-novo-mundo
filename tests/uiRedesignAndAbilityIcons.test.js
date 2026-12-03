import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import { MainMenuController } from '../src/ui/menus/MainMenuController.js';
import { AbilityIconFactory } from '../src/rendering/assets/AbilityIconFactory.js';
import { AbilityBarView, ESTADOS_VISUAL_HABILIDADE } from '../src/ui/components/AbilityBarView.js';
import { CombatPanelController } from '../src/ui/panels/CombatPanelController.js';
import { GameHudController } from '../src/ui/panels/GameHudController.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { ShipStateService } from '../src/systems/navigation/ShipStateService.js';
import { CrewManagementSystem } from '../src/systems/crew/CrewManagementSystem.js';
import { QuestManager } from '../src/systems/quests/QuestManager.js';
import { ReputationAndWorldSystem } from '../src/systems/reputation/ReputationAndWorldSystem.js';

describe('Etapa 19 — Reformulação da Interface, Menu Pirata e Ícones de Habilidades', () => {
  beforeEach(() => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  });

  it('1. Estrutura Full-Viewport integrada ao cenário sem coluna externa reduzindo o mapa', () => {
    const palco = document.querySelector('.palco-jogo-fullscreen');
    const canvasBox = document.getElementById('phaser-container');
    const hudTopo = document.getElementById('hud-integrada-topo');
    const dialogoInferior = document.getElementById('caixa-dialogo-inferior');
    const gavetaCampanha = document.getElementById('gaveta-campanha');

    expect(palco).not.toBeNull();
    expect(canvasBox?.classList.contains('canvas-full-viewport')).toBe(true);
    expect(hudTopo).not.toBeNull();
    expect(dialogoInferior?.classList.contains('caixa-dialogo-sobreposta')).toBe(true);
    expect(gavetaCampanha?.classList.contains('painel-flutuante-campanha')).toBe(true);
  });

  it('2. Novo Menu Inicial Pirata (Cartaz de Procurado): Novo Jogo, Continuar, Configurações e Créditos', async () => {
    const bus = new EventBus();
    const creationOpen = vi.fn();
    const settingsOpen = vi.fn();
    const carregarSave = vi.fn(async () => true);
    let temSave = false;

    const appMock = {
      saveManager: { existeAlgumSave: async () => temSave },
      storage: { existeSave: () => temSave },
      hudController: {
        creationScreen: { abrir: creationOpen },
        settingsModal: { abrir: settingsOpen },
        carregarCampanhaSalva: carregarSave
      }
    };

    const menu = new MainMenuController(appMock, bus);
    menu.iniciar();

    // Sem save: botão Continuar permanece desabilitado
    await menu.abrir();
    const overlay = document.getElementById('tela-menu-inicial');
    const btnContinuar = document.getElementById('btn-menu-continuar');
    expect(overlay.classList.contains('oculto')).toBe(false);
    expect(btnContinuar.disabled).toBe(true);

    // Créditos abre e fecha modal
    document.getElementById('btn-menu-creditos').click();
    expect(document.getElementById('modal-creditos').classList.contains('oculto')).toBe(false);
    document.getElementById('btn-fechar-creditos').click();
    expect(document.getElementById('modal-creditos').classList.contains('oculto')).toBe(true);

    // Configurações aciona modal de opções
    document.getElementById('btn-menu-configuracoes').click();
    expect(settingsOpen).toHaveBeenCalledTimes(1);

    // Novo Jogo fecha o menu e abre criação de personagem
    document.getElementById('btn-menu-novo-jogo').click();
    expect(overlay.classList.contains('oculto')).toBe(true);
    expect(creationOpen).toHaveBeenCalledTimes(1);

    // Com save existente: botão Continuar é habilitado e carrega a partida
    temSave = true;
    await menu.abrir();
    expect(btnContinuar.disabled).toBe(false);
    btnContinuar.click();
    expect(carregarSave).toHaveBeenCalledTimes(1);
  });

  it('3. Sistema de Ícones Pixel Art HD e todos os 5 estados visuais das habilidades em combate', () => {
    const iconFactory = new AbilityIconFactory();
    const urlGomu = iconFactory.gerarDataUrl('gomu_gomu_base', 32);
    const urlHaki = iconFactory.gerarDataUrl('buso_revestimento_koka', 32);
    const urlFallback = iconFactory.gerarDataUrl('habilidade_futura_desconhecida', 32);

    expect(urlGomu).toMatch(/^data:image\/(png|svg\+xml)/);
    expect(urlHaki).toMatch(/^data:image\/(png|svg\+xml)/);
    expect(urlFallback).toMatch(/^data:image\/(png|svg\+xml)/);

    const view = new AbilityBarView(iconFactory);
    const container = document.createElement('div');
    const onSelect = vi.fn();

    const listaHabilidades = [
      { id: 'golpe_reforcado', nome: 'Golpe Reforçado', custoEnergia: 10, alcance: 1 },
      { id: 'buso_revestimento_koka', nome: 'Revestimento Koka', custoEnergia: 15, alcance: 1 },
      { id: 'investida_selvagem', nome: 'Investida Selvagem', custoEnergia: 12, recargaRestante: 2 },
      { id: 'golpe_decisivo', nome: 'Golpe Decisivo', custoEnergia: 35, alcance: 1 },
      { id: 'haoshoku_choque_supremo', nome: 'Choque Supremo', custoEnergia: 40, bloqueada: true, requisitoTexto: 'Nv.8' }
    ];

    view.renderizarGrade(
      container,
      listaHabilidades,
      { energiaAtual: 20, acaoSelecionadaId: 'buso_revestimento_koka' },
      onSelect
    );

    const cards = [...container.querySelectorAll('.card-habilidade-tatica')];
    expect(cards).toHaveLength(5);

    // 1. Disponível
    expect(cards[0].dataset.abilityState).toBe(ESTADOS_VISUAL_HABILIDADE.DISPONIVEL);
    expect(cards[0].disabled).toBe(false);

    // 2. Selecionada
    expect(cards[1].dataset.abilityState).toBe(ESTADOS_VISUAL_HABILIDADE.SELECIONADA);
    expect(cards[1].classList.contains('estado-selecionada')).toBe(true);

    // 3. Em Recarga
    expect(cards[2].dataset.abilityState).toBe(ESTADOS_VISUAL_HABILIDADE.RECARGA);
    expect(cards[2].disabled).toBe(true);
    expect(cards[2].querySelector('.mascara-recarga')?.textContent).toBe('2T');

    // 4. Sem Recursos Suficientes
    expect(cards[3].dataset.abilityState).toBe(ESTADOS_VISUAL_HABILIDADE.SEM_RECURSOS);
    expect(cards[3].disabled).toBe(true);
    expect(cards[3].querySelector('.mascara-sem-energia')).not.toBeNull();

    // 5. Bloqueada
    expect(cards[4].dataset.abilityState).toBe(ESTADOS_VISUAL_HABILIDADE.BLOQUEADA);
    expect(cards[4].disabled).toBe(true);
    expect(cards[4].querySelector('.mascara-bloqueada')?.textContent).toBe('Nv.8');

    // Clicar em habilidade disponível dispara seleção
    cards[0].click();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('4. Integração GameHudController: diálogos inferiores, gaveta sobreposta e barras visuais de HP/Energia', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const appMock = {
      playerService,
      shipService: new ShipStateService(bus),
      crewSystem: new CrewManagementSystem(bus),
      questManager: new QuestManager(bus),
      reputationSystem: new ReputationAndWorldSystem(bus),
      sceneManager: { cenaAtual: 'ExplorationScene', irPara: vi.fn() },
      obterCenaAtiva: () => null,
      dataLoader: { cache: null }
    };

    const hud = new GameHudController(appMock, bus);
    hud.iniciar();

    // Atualiza HP para 50% e verifica barra visual integrada
    const j = playerService.obterEstado();
    j.hpMax = 40;
    j.hpAtual = 20;
    hud.atualizarHudJogador(j);
    expect(document.getElementById('hud-hp-barra').style.width).toBe('50%');

    // Abre diálogo sobreposto e executa opção
    const acaoSpy = vi.fn(() => 'Conversa concluída!');
    bus.emit(EVENTOS_JOGO.DIALOGO_ABERTO, {
      dialogo: {
        titulo: 'Makino',
        texto: 'Bem-vindo ao Partys Bar!',
        opcoes: [{ rotulo: 'Pedir informações', executar: acaoSpy }]
      }
    });
    expect(document.getElementById('dialogo-titulo').textContent).toBe('Makino');
    const btnOp = document.querySelector('#dialogo-opcoes .btn-opcao');
    btnOp.click();
    expect(acaoSpy).toHaveBeenCalledTimes(1);
    expect(document.getElementById('dialogo-texto').textContent).toBe('Conversa concluída!');

    // Toggle da gaveta sobreposta de campanha
    const gaveta = document.getElementById('gaveta-campanha');
    expect(gaveta.classList.contains('oculto')).toBe(true);
    document.getElementById('btn-toggle-painel-campanha').click();
    expect(gaveta.classList.contains('oculto')).toBe(false);
    document.getElementById('btn-fechar-gaveta-campanha').click();
    expect(gaveta.classList.contains('oculto')).toBe(true);
  });
});
