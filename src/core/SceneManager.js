import { EVENTOS_JOGO } from './EventBus.js';

export const CHAVES_CENAS = Object.freeze({
  BOOT: 'BootScene',
  MENU: 'MenuScene',
  EXPLORATION: 'ExplorationScene',
  NAVIGATION: 'NavigationScene',
  COMBAT: 'CombatScene',
  VISUAL_SHOWCASE: 'VisualShowcaseScene'
});

/**
 * Gerencia transições de cenas do Phaser e notifica o EventBus,
 * garantindo reinicialização real quando a cena de destino já está ativa
 * (ex.: sair de interiores de volta ao mundo aberto ou iniciar Novo Jogo).
 */
export class SceneManager {
  constructor(game, bus) {
    this.game = game;
    this.bus = bus;
    this.cenaAtual = null;
  }

  irPara(chaveCena, dados = {}) {
    if (!this.game || !this.game.scene) {
      throw new Error('Instância do Phaser.Game ainda não foi inicializada.');
    }

    const anterior = this.cenaAtual;
    if (anterior && anterior !== chaveCena && this.game.scene.isActive(anterior)) {
      this.game.scene.stop(anterior);
    }

    if (chaveCena !== CHAVES_CENAS.BOOT && this.game.scene.isActive(CHAVES_CENAS.BOOT)) {
      this.game.scene.stop(CHAVES_CENAS.BOOT);
    }

    // Limpa eventuais rótulos DOM remanescentes da cena anterior
    if (typeof document !== 'undefined') {
      const camadaRotulos = document.getElementById('camada-rotulos-mundo');
      if (camadaRotulos) camadaRotulos.innerHTML = '';
    }

    const mesmaCenaAtiva =
      typeof this.game.scene.isActive === 'function' && this.game.scene.isActive(chaveCena);

    if (mesmaCenaAtiva) {
      const instanciaCena = this.game.scene.getScene?.(chaveCena);
      if (instanciaCena?.scene?.restart) {
        instanciaCena.scene.restart(dados);
      } else {
        this.game.scene.stop(chaveCena);
        this.game.scene.start(chaveCena, dados);
      }
    } else {
      this.game.scene.start(chaveCena, dados);
    }

    this.cenaAtual = chaveCena;

    this.bus.emit(EVENTOS_JOGO.CENA_ALTERADA, {
      anterior,
      atual: chaveCena,
      dados
    });
  }
}
