import { KeyboardInput } from './KeyboardInput.js';
import { MouseInput } from './MouseInput.js';
import { TouchInput } from './TouchInput.js';

export const COMANDOS_ENTRADA = Object.freeze({
  MOVER: 'mover',
  INTERAGIR: 'interagir',
  ATACAR: 'atacar',
  DEFENDER: 'defender',
  ABRIR_INVENTARIO: 'abrir_inventario',
  ABRIR_FICHA: 'abrir_ficha',
  ABRIR_MOCHILA: 'abrir_mochila',
  ABRIR_TRIPULACAO: 'abrir_tripulacao',
  ABRIR_MISSOES: 'abrir_missoes',
  ABRIR_PROVISOES: 'abrir_provisoes',
  ABRIR_MAPA: 'abrir_mapa',
  ABRIR_REPUTACAO: 'abrir_reputacao',
  ALTERNAR_CAMPANHA: 'alternar_campanha',
  ABRIR_OPCOES: 'abrir_opcoes',
  SALVAR_RAPIDO: 'salvar_rapido',
  CARREGAR_RAPIDO: 'carregar_rapido',
  CONFIRMAR: 'confirmar',
  CANCELAR: 'cancelar',
  PAUSAR: 'pausar'
});

/**
 * Gerenciador centralizado de entradas multiplataforma.
 * Evita duplicação de listeners e garante destruição limpa de Teclado, Mouse e Touch.
 */
export class InputManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.platformManager = opcoes.platformManager || null;
    this.direcaoAtual = null;
    this.iniciado = false;
    this.ouvintesComando = new Map();
    this.adaptadoresExternos = new Map();

    this.keyboard = new KeyboardInput(this, opcoes.keyboard);
    this.mouse = new MouseInput(this);
    this.touch = new TouchInput(this);
  }

  iniciar() {
    if (this.iniciado) {
      this.destruir();
    }

    const info = this.platformManager?.getEnvironmentInfo?.() || {
      suportaTouch: false,
      suportaTeclado: true
    };

    if (info.suportaTeclado !== false) {
      this.keyboard.vincular();
    }

    this.touch.montarNoDom();
    this.touch.atualizarVisibilidade(Boolean(info.suportaTouch || this.platformManager?.isMobile?.()));
    this.iniciado = true;
  }

  definirDirecaoMovimento(direcao, origem = 'desconhecida') {
    if (this.direcaoAtual === direcao) return;
    this.direcaoAtual = direcao;
    this.emitirComando(COMANDOS_ENTRADA.MOVER, { direcao, origem });
  }

  obterDirecaoMovimento() {
    return this.direcaoAtual;
  }

  onComando(comando, callback) {
    if (!this.ouvintesComando.has(comando)) {
      this.ouvintesComando.set(comando, new Set());
    }
    this.ouvintesComando.get(comando).add(callback);
    return () => this.ouvintesComando.get(comando)?.delete(callback);
  }

  emitirComando(comando, payload = {}) {
    const grupo = this.ouvintesComando.get(comando);
    if (grupo) {
      for (const cb of [...grupo]) {
        cb({ comando, ...payload });
      }
    }
    this.bus?.emit(`input:${comando}`, { comando, ...payload });
  }

  registrarAdaptadorExterno(nome, adaptador) {
    this.adaptadoresExternos.set(nome, adaptador);
  }

  destruir() {
    this.keyboard.desvincular();
    this.touch.destruir();
    this.direcaoAtual = null;
    this.iniciado = false;
  }
}
