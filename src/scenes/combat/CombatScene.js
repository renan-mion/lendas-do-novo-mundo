import Phaser from 'phaser';
import { CHAVES_CENAS } from '../../core/SceneManager.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { TacticalCombatEngine } from '../../systems/combat/TacticalCombatEngine.js';
import { ProceduralTextureFactory } from '../../rendering/assets/ProceduralTextureFactory.js';
import { CombatRenderer } from '../../rendering/assets/CombatRenderer.js';
import { CombatVFXManager } from '../../rendering/effects/CombatVFXManager.js';

/**
 * Cena Phaser dedicada ao Combate Tático por Turnos (Grid 10x10).
 * Inclui feedback visual de alcance, área de efeito, números flutuantes,
 * Universal Features (Pontos de Sonho, Surto de Cura, Não Abandonarei Meus Sonhos)
 * e Reações Especiais (Jogador e Chefes).
 */
export class CombatScene extends Phaser.Scene {
  constructor() {
    super({ key: CHAVES_CENAS.COMBAT });
  }

  init(dados) {
    this.tipoEncontro = dados?.tipoEncontro || 'patrulha_marinha';
    this.encontroDados = dados?.encontroDados || null;
    this.cenaRetorno = dados?.cenaRetorno || CHAVES_CENAS.EXPLORATION;
    this.dadosRetorno = dados?.dadosRetorno || {};
  }

  create() {
    const bus = this.registry.get('eventBus');
    const dataLoader = this.registry.get('dataLoader');
    const playerService = this.registry.get('playerService');
    const sceneManager = this.registry.get('sceneManager');
    const hakiManager = this.registry.get('hakiManager');
    const worldEventManager = this.registry.get('worldEventManager');

    this.bus = bus;
    this.playerService = playerService;
    this.sceneManager = sceneManager;
    this.worldEventManager = worldEventManager;
    this.animando = false;
    this.celulaHover = null;

    const shipManager = this.registry.get('shipManager');
    const shipService = this.registry.get('shipService');
    const navioJogadorInfo =
      shipManager?.obterNavioJogador?.() || shipService?.obterEstado?.() || null;

    const { width, height } = this.scale;
    const ehNaval = ['abordagem_naval', 'fera_marinha', 'conves_navio'].includes(this.tipoEncontro);
    this.add.rectangle(width / 2, height / 2, width, height, ehNaval ? 0x07263d : 0x0b1120).setDepth(0);

    const spritesConfig = dataLoader?.cache?.sprites || {};
    this.textureFactory = new ProceduralTextureFactory(this, spritesConfig);
    this.combatRenderer = new CombatRenderer(this, this.textureFactory, spritesConfig, 42, {
      tipoEncontro: this.tipoEncontro,
      navioJogadorInfo
    });

    if (ehNaval) {
      const nomeNavio = navioJogadorInfo?.nome || 'Seu Navio';
      const tituloArena =
        this.tipoEncontro === 'abordagem_naval'
          ? `🏴‍☠️ Abordagem Naval — ${nomeNavio}`
          : this.tipoEncontro === 'fera_marinha'
          ? `🦑 Fera Marinha no Convés — ${nomeNavio}`
          : `⚓ Combate no Convés — ${nomeNavio}`;
      bus?.emit('combate:titulo_arena', {
        titulo: tituloArena,
        subtitulo: 'Clique no convés ou nas pranchas para agir'
      });
    }
    this.vfxManager = new CombatVFXManager(this, 42);

    this.engine = new TacticalCombatEngine(10, 10);
    if (hakiManager) this.engine.abilitySystem.hakiManager = hakiManager;
    this.engine.iniciarBatalha(
      playerService.obterEstado(),
      this.tipoEncontro,
      Math.random,
      this.encontroDados?.unidadesInimigas || null
    );

    this.input.on('pointermove', (pointer) => {
      if (this.animando) return;
      const { gx, gy } = this.combatRenderer.telaParaGrid(pointer.x, pointer.y);
      if (!this.celulaHover || this.celulaHover.gx !== gx || this.celulaHover.gy !== gy) {
        this.celulaHover = { gx, gy };
        this.renderizarCena();
      }
    });

    this.input.on('pointerdown', (pointer) => this.lidarCliqueGrid(pointer));
    this.renderizarCena();
    this.notificarUI();
  }

  selecionarAcao(tipo, dados = null) {
    if (this.animando || this.engine.turnoAtual !== 'jogador') return;
    this.engine.selecionarAcao(tipo, dados);
    this.renderizarCena();
  }

  alternarPontoSonho() {
    if (this.animando || this.engine.turnoAtual !== 'jogador') return null;
    const res = this.engine.alternarPontoSonho();
    const uJog = this.engine.obterJogador();
    if (res?.sucesso && res.ativo && uJog) {
      this.combatRenderer.exibirTextoFlutuante(uJog.x, uJog.y, '🌟 SONHO +1d6', '#facc15');
    }
    if (res?.log) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.log });
    }
    this.sincronizarEstadoJogadorGlobal();
    this.notificarUI();
    return res;
  }

  executarSurtoCura() {
    if (this.animando || this.engine.turnoAtual !== 'jogador') return null;
    const res = this.engine.executarSurtoCura();
    const uJog = this.engine.obterJogador();
    if (res?.sucesso && uJog) {
      this.combatRenderer.exibirTextoFlutuante(uJog.x, uJog.y, `+${res.curaReal} HP (SURTO)`, '#22c55e');
    }
    if (res?.log) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.log });
    }
    this.sincronizarEstadoJogadorGlobal();
    this.renderizarCena();
    this.notificarUI();
    return res;
  }

  usarDial(dialId) {
    if (this.animando || this.engine.turnoAtual !== 'jogador') return null;
    const res = this.engine.usarDial(dialId);
    const uJog = this.engine.obterJogador();
    if (res?.sucesso && uJog) {
      this.combatRenderer.exibirTextoFlutuante(uJog.x, uJog.y, `${res.dial?.icone || '🐚'} DIAL!`, '#38bdf8');
    }
    for (const msg of res?.logs || []) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: msg });
    }
    this.renderizarCena();
    this.notificarUI();
    return res;
  }

  prepararAbsorcaoDial(dialId) {
    if (this.animando || this.engine.turnoAtual !== 'jogador') return null;
    const res = this.engine.prepararAbsorcaoDial(dialId);
    if (res?.mensagem || res?.motivo) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
    }
    this.renderizarCena();
    this.notificarUI();
    return res;
  }

  ativarSulong() {
    if (this.animando || this.engine.turnoAtual !== 'jogador') return null;
    const res = this.engine.ativarSulong();
    const uJog = this.engine.obterJogador();
    if (res?.sucesso && uJog) {
      this.combatRenderer.exibirTextoFlutuante(uJog.x, uJog.y, '🌙 SULONG!', '#e0f2fe');
    }
    if (res?.log) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.log });
    }
    this.renderizarCena();
    this.notificarUI();
    return res;
  }

  definirPosturaReacao(postura) {
    if (!this.engine) return false;
    const ok = this.engine.definirPosturaReacao(postura);
    if (ok) {
      this.sincronizarEstadoJogadorGlobal();
      this.notificarUI();
    }
    return ok;
  }

  async lidarCliqueGrid(pointer) {
    if (this.animando || this.engine.turnoAtual !== 'jogador') return;

    const { gx, gy } = this.combatRenderer.telaParaGrid(pointer.x, pointer.y);
    const hpAntesPorId = new Map(this.engine.unidades.map((u) => [u.id, u.hpAtual]));
    const resultado = this.engine.executarJogadaCelula(gx, gy);
    if (!resultado.executada) {
      if (resultado.logs?.length) {
        resultado.logs.forEach((msg) => this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: msg }));
      }
      return;
    }

    this.animando = true;
    const offX = this.combatRenderer.offsetX / 42;
    const offY = this.combatRenderer.offsetY / 42;

    if (resultado.vfx) {
      await this.vfxManager.reproduzir({
        tipo: resultado.vfx.tipo,
        origem: {
          x: resultado.vfx.origem.x + offX,
          y: resultado.vfx.origem.y + offY
        },
        destino: {
          x: resultado.vfx.destino.x + offX,
          y: resultado.vfx.destino.y + offY
        },
        cores: resultado.vfx.cores
      });
    }

    for (const rChefe of resultado.reacoesChefes || []) {
      const uChefe = this.engine.unidades.find((u) => u.id === rChefe.chefeId);
      if (uChefe && rChefe.textoFlutuante) {
        this.combatRenderer.exibirTextoFlutuante(
          uChefe.x,
          uChefe.y,
          rChefe.textoFlutuante,
          rChefe.corTexto || '#f59e0b'
        );
      }
    }

    for (const u of this.engine.unidades) {
      const antes = hpAntesPorId.get(u.id) ?? u.hpAtual;
      const diff = u.hpAtual - antes;
      if (diff < 0) {
        this.combatRenderer.exibirTextoFlutuante(u.x, u.y, `${diff} HP`, '#ef4444');
      } else if (diff > 0) {
        this.combatRenderer.exibirTextoFlutuante(u.x, u.y, `+${diff} HP`, '#22c55e');
      }
    }

    (resultado.logs || []).forEach((msg) => this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: msg }));
    this.animando = false;
    this.sincronizarEstadoJogadorGlobal();
    this.renderizarCena();
    this.notificarUI();
    this.verificarEncerramento();
  }

  async encerrarTurnoJogador() {
    if (this.animando || this.engine.turnoAtual !== 'jogador') return;
    this.animando = true;

    const offX = this.combatRenderer.offsetX / 42;
    const offY = this.combatRenderer.offsetY / 42;
    const { acoesInimigos } = this.engine.processarTurnoInimigos();
    for (const acao of acoesInimigos) {
      this.renderizarCena();
      if (acao.ataque) {
        const uJog = this.engine.obterJogador();
        const reacao = acao.ataque.reacaoEspecial;

        if (acao.ataque.esquivado) {
          if (uJog) this.combatRenderer.exibirTextoFlutuante(uJog.x, uJog.y, 'ESQUIVA!', '#38bdf8');
        } else {
          await this.vfxManager.reproduzir({
            tipo: 'projetil',
            origem: { x: acao.ataque.origem.x + offX, y: acao.ataque.origem.y + offY },
            destino: { x: acao.ataque.destino.x + offX, y: acao.ataque.destino.y + offY },
            cores: ['#ef4444', '#fca5a5']
          });
        }

        if (reacao?.disparada && uJog && reacao.textoFlutuante) {
          this.combatRenderer.exibirTextoFlutuante(
            uJog.x,
            uJog.y,
            reacao.textoFlutuante,
            reacao.corTexto || '#38bdf8'
          );
        }

        if (!acao.ataque.esquivado && uJog && acao.ataque.dano > 0) {
          this.combatRenderer.exibirTextoFlutuante(uJog.x, uJog.y, `-${acao.ataque.dano} HP`, '#ef4444');
        }
      }
      (acao.logs || []).forEach((msg) => this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: msg }));
    }

    this.animando = false;
    this.sincronizarEstadoJogadorGlobal();
    this.renderizarCena();
    this.notificarUI();
    this.verificarEncerramento();
  }

  reviverEmCombate(logMensagem) {
    const uJog = this.engine.obterJogador();
    if (uJog) {
      this.combatRenderer.exibirTextoFlutuante(uJog.x, uJog.y, '🔥 +1 HP!', '#facc15');
    }
    if (logMensagem) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: logMensagem });
    }
    this.sincronizarEstadoJogadorGlobal();
    this.renderizarCena();
    this.notificarUI();
  }

  verificarEncerramento() {
    const fim = this.engine.avaliarResultadoBatalha();
    if (!fim.encerrada) return false;

    const uJogador = this.engine.obterJogador();
    const estadoGlobal = this.playerService.obterEstado();

    if (fim.vitoria) {
      estadoGlobal.hpAtual = uJogador.hpAtual;
      estadoGlobal.energiaAtual = uJogador.energiaAtual;
      estadoGlobal.pontosSonho = uJogador.pontosSonho ?? estadoGlobal.pontosSonho;
      estadoGlobal.surtoCuraDisponivel = uJogador.surtoCuraDisponivel !== false;
      estadoGlobal.reacoesEspeciaisUsos = structuredClone(uJogador.reacoesEspeciaisUsos || {});
      estadoGlobal.berries += fim.berriesGanhos;
      this.playerService.concederXp(fim.xpGanho);
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
        mensagem: `🏆 VITÓRIA! +${fim.xpGanho} XP e +฿ ${fim.berriesGanhos}!`
      });
    } else {
      estadoGlobal.hpAtual = 0;
      estadoGlobal.pontosSonho = uJogador?.pontosSonho ?? estadoGlobal.pontosSonho;
      this.playerService.notificarAtualizacao();
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
        mensagem: `☠️ ${estadoGlobal.nome} caiu em combate com 0 HP!`
      });
      this.bus?.emit('combate:jogador_derrotado', {
        combateId: `cs_${Date.now()}`,
        tipoEncontro: this.tipoEncontro,
        nomeJogador: estadoGlobal.nome,
        derrotadoPor: 'Forças Hostis',
        podeTentarNaoDesisto: !uJogador?.naoDesistoTentadoNoCombate,
        pontosSonho: uJogador?.pontosSonho || 0,
        tentarNaoAbandonarSonhos: () => {
          const res = this.engine.tentarNaoAbandonarSonhos();
          if (res.sucesso) {
            this.reviverEmCombate(res.log);
          } else if (res.log) {
            this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.log });
          }
          return res;
        },
        usarPontoSonhoParaSobreviver: () => {
          const res = this.engine.usarPontoSonhoParaSobreviver();
          if (res.sucesso) {
            this.reviverEmCombate(res.log);
          }
          return res;
        },
        resolverDerrota: (acao) => {
          if (acao === 'ressurgir_vila') {
            const perda = Math.min(1000, Math.floor((estadoGlobal.berries || 0) * 0.2));
            estadoGlobal.berries = Math.max(0, (estadoGlobal.berries || 0) - perda);
            estadoGlobal.hpAtual = Math.max(1, Math.ceil(estadoGlobal.hpMax * 0.5));
            estadoGlobal.energiaAtual = Math.max(10, Math.ceil(estadoGlobal.energiaMax * 0.5));
            estadoGlobal.surtoCuraDisponivel = true;
            estadoGlobal.reacoesEspeciaisUsos = {};
            this.playerService.notificarAtualizacao();
          }
          this.worldEventManager?.registrarPosCombate?.();
          this.bus?.emit(EVENTOS_JOGO.COMBATE_ENCERRADO, {
            vitoria: false,
            tipoEncontro: this.tipoEncontro,
            encontroDados: this.encontroDados,
            cenaRetorno: this.cenaRetorno
          });
          if (acao !== 'carregar_save') {
            this.sceneManager.irPara(this.cenaRetorno, this.dadosRetorno);
          }
        }
      });
      return true;
    }

    this.worldEventManager?.registrarPosCombate?.();

    this.bus?.emit(EVENTOS_JOGO.COMBATE_ENCERRADO, {
      vitoria: fim.vitoria,
      tipoEncontro: this.tipoEncontro,
      encontroDados: this.encontroDados,
      cenaRetorno: this.cenaRetorno
    });

    this.sceneManager.irPara(this.cenaRetorno, this.dadosRetorno);
    return true;
  }

  renderizarCena() {
    const validas = this.engine.turnoAtual === 'jogador' ? this.engine.calcularCelulasValidas() : [];
    const modo = this.engine.acaoSelecionada?.tipo || 'mover';
    const padraoArea = this.engine.acaoSelecionada?.dados?.padrao_area || 'alvo_unico';
    this.combatRenderer.renderizarTudo(
      this.engine.board.grid,
      this.engine.unidades,
      validas,
      modo,
      this.celulaHover,
      padraoArea
    );
  }

  sincronizarEstadoJogadorGlobal() {
    const uJogador = this.engine?.obterJogador?.();
    const estadoGlobal = this.playerService?.obterEstado?.();
    if (!uJogador || !estadoGlobal) return;
    estadoGlobal.hpAtual = Math.max(0, Math.min(estadoGlobal.hpMax, uJogador.hpAtual));
    estadoGlobal.energiaAtual = Math.max(0, Math.min(estadoGlobal.energiaMax, uJogador.energiaAtual));
    estadoGlobal.pontosSonho = uJogador.pontosSonho ?? estadoGlobal.pontosSonho;
    estadoGlobal.pontosSonhoMax = uJogador.pontosSonhoMax ?? estadoGlobal.pontosSonhoMax;
    estadoGlobal.surtoCuraDisponivel = uJogador.surtoCuraDisponivel !== false;
    estadoGlobal.reacoesEspeciaisUsos = structuredClone(uJogador.reacoesEspeciaisUsos || {});
    estadoGlobal.posturaReacao = uJogador.posturaReacao || estadoGlobal.posturaReacao;
    this.playerService.notificarAtualizacao();
  }

  notificarUI() {
    this.bus?.emit(EVENTOS_JOGO.COMBATE_ESTADO_ATUALIZADO, {
      turno: this.engine.turnoAtual,
      jogador: this.engine.obterJogador(),
      unidades: this.engine.unidades
    });
  }
}
