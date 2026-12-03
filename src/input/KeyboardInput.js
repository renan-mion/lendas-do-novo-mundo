/**
 * Adaptador de teclado para Windows Desktop e Navegadores Web.
 * Mapeia WASD, Setas Direcionais e atalhos padrão de RPG para cada seção do jogo:
 * - [E] / [Space]: Interagir     • [F]: Atacar / Pegar Tudo no saque • [Q]: Defender / Encerrar turno
 * - [I]: Inventário              • [C]: Ficha / Personagem           • [B]: Mochila & Forja
 * - [P]: Tripulação & Frota      • [J]: Missões (Diário)             • [G]: Cozinha & Log Médico
 * - [M]: Navegação / Mapa        • [K]: Fama / Bounty & Submundo     • [Tab]: Diário do Capitão
 * - [O]: Opções                  • [F5]: Salvar Rápido               • [F8]: Carregar Rápido
 * - [Esc]: Voltar / Menu
 */
export const ATALHOS_SECOES_PADRAO = Object.freeze({
  KeyE: 'interagir',
  Space: 'interagir',
  KeyF: 'atacar',
  KeyQ: 'defender',
  KeyI: 'abrir_inventario',
  KeyC: 'abrir_ficha',
  KeyB: 'abrir_mochila',
  KeyP: 'abrir_tripulacao',
  KeyJ: 'abrir_missoes',
  KeyG: 'abrir_provisoes',
  KeyM: 'abrir_mapa',
  KeyK: 'abrir_reputacao',
  Tab: 'alternar_campanha',
  KeyO: 'abrir_opcoes',
  F5: 'salvar_rapido',
  F8: 'carregar_rapido',
  Enter: 'confirmar',
  Escape: 'pausar',
  Backspace: 'cancelar'
});

const TECLAS_PREVENT_DEFAULT = new Set(['Tab', 'F5', 'F8']);

export class KeyboardInput {
  constructor(inputManager, opcoes = {}) {
    this.inputManager = inputManager;
    this.teclasPressionadas = new Set();
    this.mapeamentoAcoes = {
      ...ATALHOS_SECOES_PADRAO,
      ...(opcoes.mapeamentoAcoes || {})
    };
    this.apenasSetas = Boolean(opcoes.apenasSetas);
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
  }

  definirEsquema(esquema) {
    this.apenasSetas = esquema === 'apenas_setas';
  }

  configurarAtalho(code, comando) {
    this.mapeamentoAcoes[code] = comando;
  }

  vincular(target = globalThis.window) {
    if (!target?.addEventListener) return;
    target.addEventListener('keydown', this.onKeyDownBound);
    target.addEventListener('keyup', this.onKeyUpBound);
  }

  desvincular(target = globalThis.window) {
    if (!target?.removeEventListener) return;
    target.removeEventListener('keydown', this.onKeyDownBound);
    target.removeEventListener('keyup', this.onKeyUpBound);
  }

  handleKeyDown(evento) {
    if (!evento?.code) return;
    const tag = evento.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    if (TECLAS_PREVENT_DEFAULT.has(evento.code)) {
      evento.preventDefault?.();
    }

    this.teclasPressionadas.add(evento.code);
    this.atualizarDirecaoMovimento();

    const comando = this.mapeamentoAcoes[evento.code];
    if (comando && !evento.repeat) {
      this.inputManager.emitirComando(comando, { origem: 'keyboard', code: evento.code });
    }
  }

  handleKeyUp(evento) {
    if (!evento?.code) return;
    this.teclasPressionadas.delete(evento.code);
    this.atualizarDirecaoMovimento();
  }

  atualizarDirecaoMovimento() {
    const cima =
      this.teclasPressionadas.has('ArrowUp') ||
      (!this.apenasSetas && this.teclasPressionadas.has('KeyW'));
    const baixo =
      this.teclasPressionadas.has('ArrowDown') ||
      (!this.apenasSetas && this.teclasPressionadas.has('KeyS'));
    const esquerda =
      this.teclasPressionadas.has('ArrowLeft') ||
      (!this.apenasSetas && this.teclasPressionadas.has('KeyA'));
    const direita =
      this.teclasPressionadas.has('ArrowRight') ||
      (!this.apenasSetas && this.teclasPressionadas.has('KeyD'));

    let direcao = null;
    if (cima) direcao = 'cima';
    else if (baixo) direcao = 'baixo';
    else if (esquerda) direcao = 'esquerda';
    else if (direita) direcao = 'direita';

    this.inputManager.definirDirecaoMovimento(direcao, 'keyboard');
  }
}
