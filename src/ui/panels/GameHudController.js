import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { EVENTOS_HAKI } from '../../systems/haki/HakiEvents.js';
import { EVENTOS_NAVIOS } from '../../world/ships/ShipEvents.js';
import { NavalCombatPanelController } from './NavalCombatPanelController.js';
import { CHAVES_CENAS } from '../../core/SceneManager.js';
import { CombatPanelController } from './CombatPanelController.js';
import { CampaignDrawerController } from './CampaignDrawerController.js';
import { CharacterCreationScreenController } from '../screens/CharacterCreationScreenController.js';
import { AppearanceEditorModalController } from '../screens/AppearanceEditorModalController.js';
import { SettingsModalController } from '../screens/SettingsModalController.js';
import { MainMenuController } from '../menus/MainMenuController.js';
import { DevModePanelController } from '../dev/DevModePanelController.js';
import { KeyboardMenuNavigator } from '../navigation/KeyboardMenuNavigator.js';
import { ShipShopModalController } from '../ships/ShipShopModalController.js';
import { EnemyFinisherModalController } from '../combat/EnemyFinisherModalController.js';
import { EnemyLootModalController } from '../loot/EnemyLootModalController.js';
import { InventoryModalController } from '../inventory/InventoryModalController.js';
import { PlayerDefeatModalController } from '../combat/PlayerDefeatModalController.js';
import { NavigationHudController } from '../navigation/NavigationHudController.js';
import { MobileHudController } from '../responsive/MobileHudController.js';

/**
 * Controla a interface HTML/CSS unificada sobreposta ao cenário:
 * Menu Inicial Pirata, HUD integrada, Criação de Personagem,
 * Diálogos/Eventos Obrigatórios, Navegação por Teclado, Combate Tático e Gaveta de Campanha.
 */
export class GameHudController {
  constructor(app, bus) {
    this.app = app;
    this.bus = bus;
    this.dialogoAtual = null;
    this.menuNavigator = new KeyboardMenuNavigator(bus);
    if (this.app) {
      this.app.menuNavigator = this.menuNavigator;
    }
    this.mainMenu = new MainMenuController(app, bus);
    this.combatPanel = new CombatPanelController(app);
    this.navalCombatPanel = new NavalCombatPanelController(app, bus);
    this.drawer = new CampaignDrawerController(app);
    this.creationScreen = new CharacterCreationScreenController(app, bus);
    this.appearanceEditor = new AppearanceEditorModalController(app, bus);
    if (this.app) {
      this.app.hud = this;
      this.app.appearanceEditor = this.appearanceEditor;
    }
    this.settingsModal = new SettingsModalController(app);
    this.devPanel = app.devModeManager ? new DevModePanelController(app.devModeManager, bus) : null;
    this.shipShopModal = new ShipShopModalController(app, bus);
    this.enemyFinisherModal = new EnemyFinisherModalController(app, bus);
    this.enemyLootModal = new EnemyLootModalController(app, bus);
    this.inventoryModal = new InventoryModalController(app, bus);
    this.playerDefeatModal = new PlayerDefeatModalController(app, bus);
    this.navigationHud = new NavigationHudController(app, bus);
    this.mobileHud = new MobileHudController(app, bus);
  }

  iniciar() {
    this.menuNavigator.iniciar();
    this.mainMenu.iniciar();
    this.registrarBotoesSistema();
    this.registrarControlesDpad();
    this.registrarEventosBarramento();
    this.drawer.iniciar();
    this.creationScreen.registrarEventos();
    this.appearanceEditor.iniciar();
    this.settingsModal.iniciar();
    this.devPanel?.iniciar();
    this.shipShopModal.iniciar();
    this.enemyFinisherModal.iniciar();
    this.enemyLootModal.iniciar();
    this.inventoryModal.iniciar();
    this.playerDefeatModal.iniciar();
    this.navigationHud.iniciar();
    this.mobileHud.iniciar();
    this.atualizarHudJogador(this.app.playerService.obterEstado());
  }

  coletarEstadoCompletoParaSalvar() {
    return {
      cenaAtual: this.app.sceneManager.cenaAtual,
      jogador: this.app.playerService.obterEstado(),
      navio: this.app.shipService.obterEstado(),
      tripulacao: this.app.crewSystem.obterEstado(),
      klabautermann: this.app.klabautermannSystem?.serializar() || null,
      frota: this.app.fleetCommandSystem?.serializar() || null,
      desastresGrandLine: this.app.disasterSystem?.serializar() || null,
      missoes: this.app.questManager.obterEstado(),
      reputacao: this.app.reputationSystem.obterEstado(),
      estadoMundo: this.app.mapManager?.worldState?.serializar(),
      ilhas: this.app.islandStateManager?.serializar(),
      territorios: this.app.territoryManager?.serializar(),
      chefes: this.app.bossManager?.serializar(),
      bounty: this.app.bountyManager?.serializar(),
      crewBounty: this.app.crewBountyManager?.serializar(),
      npcsMundo: this.app.worldNpcManager?.serializar(),
      devilFruits: this.app.devilFruitManager?.serializar(),
      haki: this.app.hakiManager?.serializar(),
      finalizacoesInimigos: this.app.enemyFinisherManager?.serializar(),
      corposSaqueaveis: this.app.enemyLootManager?.serializar(),
      navegacaoMundo: {
        descobertaIlhas: this.app.islandDiscoveryManager?.serializar(),
        instrumentosNavegacao: this.app.navigationInstrumentSystem?.serializar(),
        eventosUnicos: this.app.uniqueEventTracker?.serializar()
      },
      naval: {
        ...(this.app.shipManager?.serializar() || {}),
        ...(this.app.navalPatrolManager?.serializar() || {}),
        ...(this.app.navalEncounterManager?.serializar() || {}),
        ...(this.app.navalCombatManager?.serializar() || {})
      },
      gatheringAndSupplies: {
        fishing: this.app.fishingManager?.serializar() || {},
        hunting: this.app.huntingManager?.serializar() || {},
        supplies: this.app.supplyManager?.serializar() || {}
      }
    };
  }

  async carregarCampanhaSalva() {
    let salvo = null;
    if (this.app.saveManager) {
      const resSlot = await this.app.saveManager.carregarSlot('slot_1');
      if (resSlot.ok && resSlot.dados?.jogador) {
        salvo = {
          ...resSlot.dados,
          versaoMigradaDe: resSlot.versaoOriginal
        };
      }
    }
    if (!salvo) {
      salvo = this.app.storage?.carregar();
    }
    if (!salvo?.jogador) {
      this.registrarLog('⚠️ Nenhum save encontrado.');
      return false;
    }
    this.aplicarEstadoCarregado(salvo);
    this.registrarLog(`📂 Campanha restaurada (schema v${salvo.versaoMigradaDe || 5})!`);
    return true;
  }

  registrarBotoesSistema() {
    document.getElementById('btn-salvar-jogo')?.addEventListener('click', async () => {
      const cenaAtual = this.app.sceneManager.cenaAtual;
      if (cenaAtual === CHAVES_CENAS.COMBAT) {
        this.registrarLog('⚠️ Não é possível salvar durante um combate tático.');
        return;
      }
      const snapshot = this.coletarEstadoCompletoParaSalvar();
      if (this.app.saveManager) {
        const res = await this.app.saveManager.salvarSlot('slot_1', snapshot, { tipoSave: 'manual' });
        if (!res.ok) {
          this.registrarLog(`⚠️ Erro ao salvar: ${res.motivo}`);
          return;
        }
        this.mainMenu.atualizarEstadoContinuar();
        this.registrarLog('💾 Campanha salva com sucesso (Slot 1 + Backup)!');
        return;
      }
      this.app.storage?.salvar(snapshot);
      this.mainMenu.atualizarEstadoContinuar();
      this.registrarLog('💾 Campanha salva com sucesso!');
    });

    document.getElementById('btn-carregar-jogo')?.addEventListener('click', async () => {
      await this.carregarCampanhaSalva();
    });

    document.getElementById('btn-interagir')?.addEventListener('click', (e) => {
      e?.currentTarget?.blur?.();
      const cena = this.app.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
      cena?.playerController?.tentarInteragir(true);
    });

    document.getElementById('btn-fechar-dialogo')?.addEventListener('click', () => {
      this.fecharDialogo();
    });

    document.getElementById('btn-toggle-painel-campanha')?.addEventListener('click', () => {
      const gaveta = document.getElementById('gaveta-campanha');
      if (!gaveta) return;
      const aberta = !gaveta.classList.contains('oculto');
      if (aberta) {
        this.menuNavigator.ativarContexto({
          id: 'gaveta_campanha',
          container: gaveta,
          seletorItens: 'button:not([disabled])',
          permiteCancelar: true,
          onCancelar: () => {
            gaveta.classList.add('oculto');
            this.menuNavigator.desativarContexto('gaveta_campanha');
          }
        });
      } else {
        this.menuNavigator.desativarContexto('gaveta_campanha');
      }
    });

    document.getElementById('btn-fechar-gaveta-campanha')?.addEventListener('click', () => {
      document.getElementById('gaveta-campanha')?.classList.add('oculto');
      this.menuNavigator.desativarContexto('gaveta_campanha');
    });

    document.getElementById('btn-toggle-log')?.addEventListener('click', () => {
      document.getElementById('painel-lateral-exploracao')?.classList.toggle('recolhido');
    });

    document.getElementById('btn-fechar-haoshoku')?.addEventListener('click', () => {
      document.getElementById('modal-despertar-haki-rei')?.classList.add('oculto');
    });
  }

  aplicarEstadoCarregado(salvo) {
    this.app.playerService.definirEstado(salvo.jogador);
    if (salvo.navio) this.app.shipService.definirEstado(salvo.navio);
    if (salvo.tripulacao) this.app.crewSystem.definirEstado(salvo.tripulacao);
    if (salvo.klabautermann) this.app.klabautermannSystem?.restaurar(salvo.klabautermann);
    if (salvo.frota) this.app.fleetCommandSystem?.restaurar(salvo.frota);
    if (salvo.desastresGrandLine) this.app.disasterSystem?.restaurar(salvo.desastresGrandLine);
    if (salvo.missoes) this.app.questManager.definirEstado(salvo.missoes);
    if (salvo.finalizacoesInimigos) this.app.enemyFinisherManager?.restaurar(salvo.finalizacoesInimigos);
    if (salvo.corposSaqueaveis) this.app.enemyLootManager?.restaurar(salvo.corposSaqueaveis);
    if (salvo.navegacaoMundo?.descobertaIlhas) {
      this.app.islandDiscoveryManager?.restaurar(salvo.navegacaoMundo.descobertaIlhas);
    }
    if (salvo.navegacaoMundo?.instrumentosNavegacao) {
      this.app.navigationInstrumentSystem?.restaurar(salvo.navegacaoMundo.instrumentosNavegacao);
    }
    if (salvo.navegacaoMundo?.eventosUnicos) {
      this.app.uniqueEventTracker?.restaurar(salvo.navegacaoMundo.eventosUnicos);
    }
    if (salvo.reputacao) this.app.reputationSystem.definirEstado(salvo.reputacao);
    if (salvo.estadoMundo) this.app.mapManager?.worldState?.restaurar(salvo.estadoMundo);
    if (salvo.ilhas) this.app.islandStateManager?.restaurar(salvo.ilhas);
    if (salvo.territorios) this.app.territoryManager?.restaurar(salvo.territorios);
    if (salvo.chefes) this.app.bossManager?.restaurar(salvo.chefes);
    if (salvo.bounty) this.app.bountyManager?.restaurar(salvo.bounty);
    if (salvo.crewBounty) this.app.crewBountyManager?.restaurar(salvo.crewBounty);
    if (salvo.npcsMundo) this.app.worldNpcManager?.restaurar(salvo.npcsMundo);
    if (salvo.devilFruits || salvo.jogador?.akumaNoMi) {
      this.app.devilFruitManager?.restaurar(salvo.devilFruits || {}, this.app.playerService.obterEstado());
    }
    if (salvo.haki || salvo.jogador?.haki) {
      this.app.hakiManager?.restaurar(salvo.haki || {}, this.app.playerService.obterEstado());
    }
    if (salvo.naval) {
      this.app.shipManager?.restaurar(salvo.naval);
      this.app.shipManager?.stateManager?.aplicarNoShipService(this.app.shipService);
      this.app.navalPatrolManager?.restaurar(salvo.naval);
      this.app.navalEncounterManager?.restaurar(salvo.naval);
      this.app.navalCombatManager?.restaurar(salvo.naval);
    }
    if (salvo.gatheringAndSupplies) {
      this.app.fishingManager?.restaurar(salvo.gatheringAndSupplies.fishing);
      this.app.huntingManager?.restaurar(salvo.gatheringAndSupplies.hunting);
      this.app.supplyManager?.restaurar(salvo.gatheringAndSupplies.supplies);
    }
    this.app.questManager?.garantirMissoesPrincipaisIniciais(
      {
        possuiNavio: Boolean(this.app.shipManager?.possuiNavioAdquirido?.() || salvo.jogador?.possuiNavio),
        naviosAdquiridos: this.app.shipManager?.listarNaviosAdquiridos?.() || [],
        membrosTripulacao: this.app.crewSystem?.obterEstado?.().membros || [],
        nivelJogador: salvo.jogador?.nivel || 1
      },
      this.app.playerService
    );

    if (salvo.cenaAtual === CHAVES_CENAS.NAVIGATION) {
      this.app.sceneManager.irPara(CHAVES_CENAS.NAVIGATION);
    } else {
      this.app.sceneManager.irPara(CHAVES_CENAS.EXPLORATION, {
        ilhaConfig: { id: salvo.jogador.ilhaAtualId }
      });
    }
    this.drawer.renderizar();
  }

  registrarControlesDpad() {
    document.querySelectorAll('.btn-dpad').forEach((btn) => {
      const dir = btn.dataset.dir;
      const definir = (valor) => {
        const exp = this.app.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
        exp?.playerController?.definirDirecaoExterna(valor);
        const nav = this.app.obterCenaAtiva(CHAVES_CENAS.NAVIGATION);
        nav?.shipController?.definirDirecaoExterna(valor);
      };
      btn.addEventListener('pointerdown', () => definir(dir));
      btn.addEventListener('pointerup', () => definir(null));
      btn.addEventListener('pointerleave', () => definir(null));
    });
  }

  registrarEventosBarramento() {
    this.bus.on(EVENTOS_JOGO.BOOT_CONCLUIDO, () => {
      this.mainMenu.abrir();
    });

    this.bus.on(EVENTOS_JOGO.PERSONAGEM_CRIADO, () => {
      this.mainMenu.fechar();
    });

    this.bus.on('combate:mundo_iniciado', () => {
      this.dialogoAtual = null;
      this.menuNavigator.desativarContexto('dialogo_ativo');
      document.getElementById('btn-fechar-dialogo')?.classList.add('oculto');
      const statusEl = document.getElementById('barra-status-topo');
      if (statusEl) statusEl.innerHTML = '<span>⚔️ Combate Tático no Mapa</span>';
      document.querySelector('.barra-controles-inferior')?.classList.add('oculto');
      document.getElementById('btn-interagir')?.classList.add('oculto');
    });

    this.bus.on('combate:mundo_encerrado', () => {
      const statusEl = document.getElementById('barra-status-topo');
      if (statusEl) statusEl.innerHTML = '<span>Exploração Terrestre</span>';
      document.querySelector('.barra-controles-inferior')?.classList.remove('oculto');
      this.fecharDialogo({ forcar: true });
      this.drawer.renderizar();
    });

    this.bus.on(EVENTOS_JOGO.MISSAO_ATUALIZADA, () => {
      this.drawer.renderizar();
    });

    this.bus.on('dev:modo_alterado', () => {
      if (this.dialogoAtual?.obrigatorio) {
        this.sincronizarControlesEventoObrigatorio();
      }
    });

    this.bus.on(EVENTOS_HAKI.HAKI_REI_APRESENTACAO, (payload) => {
      this.exibirApresentacaoHakiRei(payload);
    });

    this.bus.on(EVENTOS_HAKI.HAKI_DESBLOQUEADO, ({ nome }) => {
      this.registrarLog(`✨ NOVO HAKI DESBLOQUEADO: ${nome}!`);
      this.drawer.renderizar();
    });

    this.bus.on(EVENTOS_HAKI.HAKI_EVOLUIDO, ({ nome, nivelAtual, estagioTitulo }) => {
      this.registrarLog(`📈 ${nome} evoluiu para Nível ${nivelAtual} (${estagioTitulo})!`);
      this.drawer.renderizar();
    });

    this.bus.on(EVENTOS_NAVIOS.ENCONTRO_ESTADO_ALTERADO, ({ mensagem }) => {
      if (mensagem) this.registrarLog(`⚓ ${mensagem}`);
      this.navalCombatPanel.abrirModal();
    });

    this.bus.on(EVENTOS_NAVIOS.COMBATE_NAVAL_INICIADO, () => {
      this.navalCombatPanel.abrirModal();
    });

    this.bus.on(EVENTOS_NAVIOS.COMBATE_NAVAL_ENCERRADO, ({ resultado }) => {
      this.navalCombatPanel.fecharModal();
      this.app.shipManager?.stateManager?.aplicarNoShipService(this.app.shipService);
      if (resultado?.vitoria) {
        this.registrarLog('🏆 Vitória naval registrada! Saques e recompensas adicionados.');
      }
    });

    const estaEmModalBloqueante = () => {
      const ids = ['modal-criacao-personagem', 'modal-saque-inimigo', 'modal-finalizacao-inimigo', 'modal-derrota-jogador'];
      return ids.some((id) => {
        const el = document.getElementById(id);
        return Boolean(el && !el.classList.contains('oculto'));
      });
    };

    this.bus.on('ui:abrir_aba_campanha', ({ aba, alternarSeAtiva = false }) => {
      if (estaEmModalBloqueante()) return;
      const box = document.getElementById('gaveta-campanha');
      if (!box) return;
      const jaAberta = !box.classList.contains('oculto');
      if (alternarSeAtiva && jaAberta && (!aba || this.drawer.abaAtiva === aba)) {
        box.classList.add('oculto');
        this.menuNavigator.desativarContexto('gaveta_campanha');
        return;
      }
      box.classList.remove('oculto');
      if (aba) this.drawer.abaAtiva = aba;
      this.drawer.renderizar();
      this.menuNavigator.ativarContexto({
        id: 'gaveta_campanha',
        container: box,
        seletorItens: 'button:not([disabled])',
        permiteCancelar: true,
        onCancelar: () => {
          box.classList.add('oculto');
          this.menuNavigator.desativarContexto('gaveta_campanha');
        }
      });
    });

    this.bus.on('ui:alternar_campanha', () => {
      if (estaEmModalBloqueante()) return;
      const box = document.getElementById('gaveta-campanha');
      if (!box) return;
      if (box.classList.contains('oculto')) {
        this.bus.emit('ui:abrir_aba_campanha', { aba: this.drawer.abaAtiva || 'ficha' });
      } else {
        box.classList.add('oculto');
        this.menuNavigator.desativarContexto('gaveta_campanha');
      }
    });

    this.bus.on('ui:abrir_opcoes', () => {
      if (estaEmModalBloqueante()) return;
      document.getElementById('btn-abrir-configuracoes')?.click();
    });

    this.bus.on('ui:salvar_rapido', () => {
      if (estaEmModalBloqueante()) return;
      document.getElementById('btn-salvar-jogo')?.click();
    });

    this.bus.on('ui:carregar_rapido', () => {
      if (estaEmModalBloqueante()) return;
      document.getElementById('btn-carregar-jogo')?.click();
    });

    this.bus.on('combate:titulo_arena', ({ titulo, subtitulo }) => {
      const statusEl = document.getElementById('status-cena');
      const coordEl = document.getElementById('coordenadas-jogador');
      if (statusEl && titulo) statusEl.innerHTML = `<span>${titulo}</span>`;
      if (coordEl && subtitulo) coordEl.textContent = subtitulo;
    });

    this.bus.on('ui:voltar_solicitado', () => {
      // No modo normal, eventos obrigatórios NÃO podem ser cancelados pelo botão Voltar/Escape
      if (this.dialogoAtual?.obrigatorio && !this.app.devModeManager?.ativo) {
        return;
      }

      const modais = [
        'modal-criacao-personagem',
        'modal-configuracoes',
        'modal-combate-naval',
        'modal-despertar-haki-rei',
        'modal-creditos',
        'modal-estaleiro-navios',
        'modal-saque-inimigo',
        'modal-inventario'
      ];
      for (const id of modais) {
        const el = document.getElementById(id);
        if (el && !el.classList.contains('oculto')) {
          el.classList.add('oculto');
          this.menuNavigator.desativarContexto(id);
          return;
        }
      }
      const gaveta = document.getElementById('gaveta-campanha');
      if (gaveta && !gaveta.classList.contains('oculto')) {
        gaveta.classList.add('oculto');
        this.menuNavigator.desativarContexto('gaveta_campanha');
        return;
      }
      this.fecharDialogo();
    });

    this.bus.on(EVENTOS_JOGO.CENA_ALTERADA, ({ atual }) => {
      const statusEl = document.getElementById('barra-status-topo');
      const painelLog = document.getElementById('painel-lateral-exploracao');
      const botoesTop = document.getElementById('botoes-sistema');
      const barraInferior = document.querySelector('.barra-controles-inferior');
      const btnInteragir = document.getElementById('btn-interagir');

      if (atual !== CHAVES_CENAS.BOOT && atual !== CHAVES_CENAS.MENU) {
        this.mainMenu.fechar();
        painelLog?.classList.remove('oculto');
        botoesTop?.classList.remove('oculto');
      }

      if (atual === CHAVES_CENAS.EXPLORATION) {
        if (statusEl) statusEl.innerHTML = '<span>Exploração Terrestre</span>';
        barraInferior?.classList.remove('oculto');
        if (btnInteragir) {
          btnInteragir.classList.add('oculto');
          btnInteragir.disabled = true;
        }
        this.fecharDialogo({ forcar: true });
      } else if (atual === CHAVES_CENAS.NAVIGATION) {
        if (statusEl) statusEl.innerHTML = '<span>Navegação Marítima • Mapa-Múndi</span>';
        barraInferior?.classList.remove('oculto');
        btnInteragir?.classList.add('oculto');
        this.fecharDialogo({ forcar: true });
      } else if (atual === CHAVES_CENAS.COMBAT) {
        if (statusEl) statusEl.innerHTML = '<span>⚓ Combate Tático no Convés</span>';
        barraInferior?.classList.add('oculto');
        btnInteragir?.classList.add('oculto');
        const coordEl = document.getElementById('coordenadas-jogador');
        if (coordEl) coordEl.textContent = 'Clique no convés para mover ou atacar';
      }
      this.drawer.renderizar();
    });

    this.bus.on(EVENTOS_JOGO.JOGADOR_MOVEU, ({ x, y, direcao }) => {
      const coordEl = document.getElementById('coordenadas-jogador');
      if (coordEl) coordEl.textContent = `Tile: (${x}, ${y}) • ${direcao.toUpperCase()}`;
    });

    this.bus.on(EVENTOS_JOGO.NAVIO_MOVEU, ({ x, y, regiao, orientacao, milhasNavegadas }) => {
      const coordEl = document.getElementById('coordenadas-jogador');
      const rumo = orientacao?.direcaoApontada ? ` • ${orientacao.direcaoApontada}` : '';
      const milhas = typeof milhasNavegadas === 'number' ? ` • ${milhasNavegadas} mi` : '';
      if (coordEl) coordEl.textContent = `Navio: (${x}, ${y}) • ${regiao}${rumo}${milhas}`;
    });

    this.bus.on(EVENTOS_JOGO.INTERACAO_DISPONIVEL, ({ alvo }) => {
      const btn = document.getElementById('btn-interagir');
      if (!btn) return;

      btn.classList.remove('indicador-porta');
      if (!alvo) {
        btn.disabled = true;
        btn.classList.add('oculto');
        btn.textContent = '';
        return;
      }

      btn.disabled = false;
      btn.classList.remove('oculto');

      if (alvo.tipo === 'entrada' || alvo.tipo === 'saida_interior') {
        btn.classList.add('indicador-porta');
        btn.textContent = alvo.rotuloCurto || '🚪 Entrar — [E]';
      } else {
        btn.textContent = alvo.rotuloCurto || `✋ ${alvo.rotulo} — [E]`;
      }
    });

    this.bus.on(EVENTOS_JOGO.DIALOGO_ABERTO, ({ dialogo }) => this.exibirDialogo(dialogo));
    this.bus.on(EVENTOS_JOGO.JOGADOR_ESTADO_ATUALIZADO, ({ jogador }) => {
      this.atualizarHudJogador(jogador);
      this.drawer.renderizar();
    });
    this.bus.on(EVENTOS_JOGO.MISSAO_CONCLUIDA, ({ missao }) => {
      this.registrarLog(`🏆 MISSÃO CONCLUÍDA: ${missao.titulo}!`);
    });
    this.bus.on(EVENTOS_JOGO.BOUNTY_ATUALIZADA, ({ valorNovo, entrada }) => {
      this.registrarLog(`📜 CARTAZ ATUALIZADO: ฿ ${valorNovo.toLocaleString('pt-BR')} (${entrada.motivo})!`);
      this.drawer.renderizar();
    });
    this.bus.on(EVENTOS_JOGO.ILHA_CONQUISTADA, ({ nomeIlha, faccaoControladora }) => {
      this.registrarLog(`🏴 ILHA CONQUISTADA: ${nomeIlha} agora está sob domínio (${faccaoControladora.toUpperCase()})!`);
      this.drawer.renderizar();
    });
    this.bus.on(EVENTOS_JOGO.REGIAO_LIBERTADA, ({ regiaoId }) => {
      this.registrarLog(`🚩 Região libertada: ${regiaoId}!`);
      this.drawer.renderizar();
    });
    this.bus.on(EVENTOS_JOGO.COMBATE_ESTADO_ATUALIZADO, ({ jogador, turno }) => {
      if (jogador) {
        this.atualizarBarrasHpEnergia(jogador.hpAtual, jogador.hpMax, jogador.energiaAtual, jogador.energiaMax);
        this.combatPanel.montarAcoes(jogador, turno);
      }
    });
    this.bus.on(EVENTOS_JOGO.LOG_REGISTRADO, ({ mensagem }) => this.registrarLog(mensagem));
  }

  exibirDialogo(dialogo) {
    const tituloEl = document.getElementById('dialogo-titulo');
    const textoEl = document.getElementById('dialogo-texto');
    const opcoesEl = document.getElementById('dialogo-opcoes');
    const btnFechar = document.getElementById('btn-fechar-dialogo');

    if (!tituloEl || !textoEl || !opcoesEl) return;

    this.dialogoAtual = {
      ...dialogo,
      obrigatorio: Boolean(dialogo.obrigatorio || dialogo.permiteFechar === false),
      resolvido: false
    };

    document.getElementById('btn-interagir')?.classList.add('oculto');
    tituloEl.textContent = dialogo.titulo;
    textoEl.textContent = dialogo.texto;
    opcoesEl.innerHTML = '';

    (dialogo.opcoes || []).forEach((opcao) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = opcao.desabilitada ? 'btn-opcao btn-opcao-desabilitada' : 'btn-opcao';
      btn.textContent = opcao.rotulo;
      if (opcao.desabilitada) {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
        if (opcao.motivoDesabilitada) btn.title = opcao.motivoDesabilitada;
      }

      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const resultado = opcao.executar();
        textoEl.textContent = resultado;
        this.registrarLog(resultado);

        const expCena = this.app.obterCenaAtiva?.(CHAVES_CENAS.EXPLORATION);
        const combateIniciado = Boolean(
          opcao.iniciaCombate ||
          expCena?.worldCombat?.estaAtivo?.() ||
          this.app.sceneManager?.cenaAtual === CHAVES_CENAS.COMBAT
        );

        if (combateIniciado) {
          // Limpa o diálogo do evento sem emitir DIALOGO_FECHADO nem sobrescrever o painel tático de combate
          this.dialogoAtual = null;
          this.menuNavigator.desativarContexto('dialogo_ativo');
          btnFechar?.classList.add('oculto');
          return;
        }

        if (opcao.resolverEvento && this.dialogoAtual) {
          this.dialogoAtual.obrigatorio = false;
          this.dialogoAtual.resolvido = true;
          opcoesEl.innerHTML = '';
          const btnContinuar = document.createElement('button');
          btnContinuar.type = 'button';
          btnContinuar.className = 'btn-interagir';
          btnContinuar.textContent = 'Continuar [Enter / E]';
          btnContinuar.addEventListener('click', () => this.fecharDialogo({ forcar: true }));
          opcoesEl.appendChild(btnContinuar);
          btnFechar?.classList.remove('oculto');
          this.ativarNavegacaoDialogo(opcoesEl, true);
          return;
        }

        if (opcao.unica) {
          btn.remove();
          this.ativarNavegacaoDialogo(opcoesEl, !this.dialogoAtual?.obrigatorio);
        }
      });
      opcoesEl.appendChild(btn);
    });

    this.sincronizarControlesEventoObrigatorio();
  }

  sincronizarControlesEventoObrigatorio() {
    const opcoesEl = document.getElementById('dialogo-opcoes');
    const btnFechar = document.getElementById('btn-fechar-dialogo');
    if (!opcoesEl || !this.dialogoAtual) return;

    // Remove controles antigos antes de re-sincronizar
    opcoesEl.querySelector('#aviso-evento-obrigatorio')?.remove();
    opcoesEl.querySelector('#btn-dev-cancelar-evento')?.remove();

    const ehObrigatorio = Boolean(this.dialogoAtual.obrigatorio);
    const devAtivo = Boolean(this.app.devModeManager?.ativo);

    if (ehObrigatorio) {
      // No modo normal, remove o botão Fechar obrigatoriamente
      btnFechar?.classList.add('oculto');

      const aviso = document.createElement('div');
      aviso.id = 'aviso-evento-obrigatorio';
      aviso.className = 'aviso-evento-obrigatorio';
      aviso.textContent = 'Decisão obrigatória — use Setas/WASD + Enter/E (ou clique) para escolher.';
      opcoesEl.prepend(aviso);

      // Somente no modo desenvolvedor ativo exibe o botão de cancelamento de teste
      if (devAtivo) {
        const btnDevCancel = document.createElement('button');
        btnDevCancel.type = 'button';
        btnDevCancel.id = 'btn-dev-cancelar-evento';
        btnDevCancel.className = 'btn-opcao btn-dev-cancelar-evento';
        btnDevCancel.textContent = '🛠️ [DEV] Cancelar Evento (Sem Consequências)';
        btnDevCancel.addEventListener('click', () => this.cancelarEventoDev());
        opcoesEl.appendChild(btnDevCancel);
      }

      this.ativarNavegacaoDialogo(opcoesEl, false);
    } else {
      btnFechar?.classList.remove('oculto');
      this.ativarNavegacaoDialogo(opcoesEl, true);
    }
  }

  ativarNavegacaoDialogo(opcoesEl, permiteCancelar = true) {
    this.menuNavigator.ativarContexto({
      id: 'dialogo_ativo',
      container: opcoesEl,
      seletorItens: 'button:not([disabled])',
      permiteCancelar,
      onCancelar: () => this.fecharDialogo()
    });
  }

  cancelarEventoDev() {
    if (!this.app.devModeManager?.ativo) {
      return false;
    }
    const expCena = this.app.obterCenaAtiva?.(CHAVES_CENAS.EXPLORATION);
    expCena?.worldCombat?.dispensarGrupoEmboscada?.();
    this.registrarLog('🛠️ [DEV] Evento cancelado para testes sem aplicar consequências.');
    return this.fecharDialogo({ forcar: true });
  }

  fecharDialogo(opcoes = {}) {
    if (this.dialogoAtual?.obrigatorio && !opcoes.forcar) {
      return false;
    }

    this.dialogoAtual = null;
    this.menuNavigator.desativarContexto('dialogo_ativo');

    const tituloEl = document.getElementById('dialogo-titulo');
    const textoEl = document.getElementById('dialogo-texto');
    const opcoesEl = document.getElementById('dialogo-opcoes');
    const btnFechar = document.getElementById('btn-fechar-dialogo');

    if (tituloEl) tituloEl.textContent = 'Diário & Ações';
    if (textoEl) textoEl.textContent = 'Explore o ambiente ou navegue pelos mares para descobrir eventos.';
    if (opcoesEl) opcoesEl.innerHTML = '';
    btnFechar?.classList.add('oculto');

    this.bus.emit(EVENTOS_JOGO.DIALOGO_FECHADO, {});
    return true;
  }

  atualizarBarrasHpEnergia(hpAtual, hpMax, energiaAtual, energiaMax) {
    const hpEl = document.getElementById('hud-hp');
    const enEl = document.getElementById('hud-energia');
    const hpBar = document.getElementById('hud-hp-barra');
    const enBar = document.getElementById('hud-energia-barra');

    if (hpEl) hpEl.textContent = `${hpAtual}/${hpMax}`;
    if (enEl) enEl.textContent = `${energiaAtual}/${energiaMax}`;
    if (hpBar) {
      const pctHp = Math.max(0, Math.min(100, Math.round((hpAtual / Math.max(1, hpMax)) * 100)));
      hpBar.style.width = `${pctHp}%`;
    }
    if (enBar) {
      const pctEn = Math.max(0, Math.min(100, Math.round((energiaAtual / Math.max(1, energiaMax)) * 100)));
      enBar.style.width = `${pctEn}%`;
    }
  }

  atualizarHudJogador(j) {
    if (!j) return;
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    set('hud-nome', `${j.nome} (Nv. ${j.nivel} • ${j.xp}/${j.nivel * 100} XP)`);
    const badge = document.getElementById('hud-faccao');
    if (badge) badge.textContent = (j.faccao || 'pirata').toUpperCase();
    this.atualizarBarrasHpEnergia(j.hpAtual, j.hpMax, j.energiaAtual, j.energiaMax);
    set('hud-berries', `฿ ${j.berries.toLocaleString('pt-BR')}`);
    set('hud-suprimentos', `${j.suprimentos}%`);
    set('hud-suprimentos-mini', `⚓ ${j.suprimentos}%`);
  }

  exibirApresentacaoHakiRei(payload) {
    this.registrarLog(`${payload.titulo} — ${payload.mensagemNarrativa}`);
    const modal = document.getElementById('modal-despertar-haki-rei');
    if (!modal) return;
    const tituloEl = document.getElementById('haoshoku-titulo');
    const subtituloEl = document.getElementById('haoshoku-subtitulo');
    const textoEl = document.getElementById('haoshoku-narrativa');
    const habsEl = document.getElementById('haoshoku-habilidades');

    if (tituloEl) tituloEl.textContent = payload.titulo;
    if (subtituloEl) subtituloEl.textContent = payload.subtitulo;
    if (textoEl) textoEl.textContent = payload.mensagemNarrativa;
    if (habsEl) {
      const nomes = (payload.habilidadesDesbloqueadas || []).map((h) => h.nome).join(', ');
      habsEl.textContent = nomes ? `Habilidades desbloqueadas: ${nomes}` : 'Haki do Rei (Haoshoku) Nível 1 desbloqueado!';
    }
    modal.classList.remove('oculto');
  }

  registrarLog(mensagem, categoria = null) {
    const lista = document.getElementById('lista-log');
    if (!lista) return;
    const item = document.createElement('li');
    const txt = String(mensagem || '');
    const cat =
      categoria ||
      (txt.includes('⚔️') || txt.includes('💥') || txt.includes('Emboscada')
        ? 'combate'
        : txt.includes('🏆') || txt.includes('฿') || txt.includes('MISSÃO')
        ? 'recompensa'
        : txt.includes('DESBLOQUEADO') || txt.includes('DESPERTAR') || txt.includes('CONQUISTADA')
        ? 'importante'
        : 'dialogo');
    item.className = `log-item-${cat}`;
    item.textContent = `• ${txt}`;
    lista.prepend(item);

    while (lista.children.length > 40) {
      lista.removeChild(lista.lastChild);
    }
  }
}
