import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { CHAVES_CENAS } from '../../core/SceneManager.js';

/**
 * Gerencia exclusivamente a camada de interface HTML/CSS (HUD, Diálogo,
 * Diário de Bordo, controles D-Pad e persistência) via EventBus.
 */
export class ExplorationHudController {
  constructor(app, bus) {
    this.app = app;
    this.bus = bus;
    this.dialogoAtual = null;
  }

  iniciar() {
    this.registrarBotoesSistema();
    this.registrarControlesDpad();
    this.registrarEventosBarramento();
    this.atualizarHudJogador(this.app.playerService.obterEstado());
  }

  registrarBotoesSistema() {
    document.getElementById('btn-salvar-jogo')?.addEventListener('click', () => {
      const jogador = this.app.playerService.obterEstado();
      this.app.storage.salvar({ jogador });
      this.registrarLog('💾 Progresso da exploração salvo com sucesso!');
    });

    document.getElementById('btn-carregar-jogo')?.addEventListener('click', () => {
      const salvo = this.app.storage.carregar();
      if (!salvo?.jogador) {
        this.registrarLog('⚠️ Nenhum save encontrado.');
        return;
      }
      this.app.playerService.definirEstado(salvo.jogador);
      const cena = this.app.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
      if (cena) {
        this.app.sceneManager.irPara(CHAVES_CENAS.EXPLORATION, {
          ilhaConfig: { id: salvo.jogador.ilhaAtualId }
        });
      }
      this.registrarLog(`📂 Save carregado! Posição restaurada em (${salvo.jogador.posicaoIlha.x}, ${salvo.jogador.posicaoIlha.y}).`);
    });

    document.getElementById('btn-interagir')?.addEventListener('click', () => {
      const cena = this.app.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
      cena?.playerController?.tentarInteragir();
    });

    document.getElementById('btn-fechar-dialogo')?.addEventListener('click', () => {
      this.fecharDialogo();
    });
  }

  registrarControlesDpad() {
    document.querySelectorAll('.btn-dpad').forEach((btn) => {
      const dir = btn.dataset.dir;
      const definir = (valor) => {
        const cena = this.app.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
        cena?.playerController?.definirDirecaoExterna(valor);
      };
      btn.addEventListener('pointerdown', () => definir(dir));
      btn.addEventListener('pointerup', () => definir(null));
      btn.addEventListener('pointerleave', () => definir(null));
    });
  }

  registrarEventosBarramento() {
    this.bus.on(EVENTOS_JOGO.CENA_ALTERADA, ({ atual }) => {
      const statusEl = document.getElementById('barra-status-topo');
      const painelLateral = document.getElementById('painel-lateral-exploracao');
      const botoesTop = document.getElementById('botoes-sistema');

      if (atual === CHAVES_CENAS.EXPLORATION) {
        if (statusEl) statusEl.innerHTML = '<span>Exploração Terrestre • Vila Foosha</span>';
        painelLateral?.classList.remove('oculto');
        botoesTop?.classList.remove('oculto');
      } else {
        if (statusEl) statusEl.innerHTML = `<span>Motor Phaser 3 • ${atual}</span>`;
      }
    });

    this.bus.on(EVENTOS_JOGO.JOGADOR_MOVEU, ({ x, y, direcao }) => {
      const coordEl = document.getElementById('coordenadas-jogador');
      if (coordEl) {
        coordEl.textContent = `Tile: (${x}, ${y}) • ${direcao.toUpperCase()}`;
      }
    });

    this.bus.on(EVENTOS_JOGO.INTERACAO_DISPONIVEL, ({ alvo }) => {
      const btn = document.getElementById('btn-interagir');
      if (!btn) return;
      if (alvo) {
        btn.disabled = false;
        btn.textContent = `✋ ${alvo.rotulo} [E]`;
      } else {
        btn.disabled = true;
        btn.textContent = 'Caminhe perto de um NPC ou edifício';
      }
    });

    this.bus.on(EVENTOS_JOGO.DIALOGO_ABERTO, ({ dialogo }) => {
      this.exibirDialogo(dialogo);
    });

    this.bus.on(EVENTOS_JOGO.JOGADOR_ESTADO_ATUALIZADO, ({ jogador }) => {
      this.atualizarHudJogador(jogador);
    });

    this.bus.on(EVENTOS_JOGO.COMBATE_SOLICITADO, ({ tipoEncontro }) => {
      this.registrarLog(`⚔️ Evento de combate "${tipoEncontro}" acionado! (Será integrado na Fase 5).`);
    });
  }

  exibirDialogo(dialogo) {
    this.dialogoAtual = dialogo;
    const tituloEl = document.getElementById('dialogo-titulo');
    const textoEl = document.getElementById('dialogo-texto');
    const opcoesEl = document.getElementById('dialogo-opcoes');
    const btnFechar = document.getElementById('btn-fechar-dialogo');

    if (!tituloEl || !textoEl || !opcoesEl) return;

    tituloEl.textContent = dialogo.titulo;
    textoEl.textContent = dialogo.texto;
    opcoesEl.innerHTML = '';
    btnFechar?.classList.remove('oculto');

    (dialogo.opcoes || []).forEach((opcao) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-opcao';
      btn.textContent = opcao.rotulo;
      btn.addEventListener('click', () => {
        const resultado = opcao.executar();
        textoEl.textContent = resultado;
        this.registrarLog(resultado);
        if (opcao.unica) {
          btn.remove();
        }
      });
      opcoesEl.appendChild(btn);
    });
  }

  fecharDialogo() {
    this.dialogoAtual = null;
    const tituloEl = document.getElementById('dialogo-titulo');
    const textoEl = document.getElementById('dialogo-texto');
    const opcoesEl = document.getElementById('dialogo-opcoes');
    const btnFechar = document.getElementById('btn-fechar-dialogo');

    if (tituloEl) tituloEl.textContent = 'Exploração Livre';
    if (textoEl) textoEl.textContent = 'Aproxime-se de moradores, placas ou edifícios e pressione E ou Espaço.';
    if (opcoesEl) opcoesEl.innerHTML = '';
    btnFechar?.classList.add('oculto');

    this.bus.emit(EVENTOS_JOGO.DIALOGO_FECHADO, {});
  }

  atualizarHudJogador(j) {
    if (!j) return;
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    set('hud-nome', `${j.nome} (Nv. ${j.nivel} • ${j.xp}/${j.nivel * 100} XP)`);
    set('hud-hp', `${j.hpAtual}/${j.hpMax}`);
    set('hud-energia', `${j.energiaAtual}/${j.energiaMax}`);
    set('hud-berries', `฿ ${j.berries.toLocaleString('pt-BR')}`);
    set('hud-suprimentos', `${j.suprimentos}%`);
  }

  registrarLog(mensagem) {
    const lista = document.getElementById('lista-log');
    if (!lista) return;
    const item = document.createElement('li');
    item.textContent = `• ${mensagem}`;
    lista.prepend(item);
  }
}
