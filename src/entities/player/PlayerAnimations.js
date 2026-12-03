import {
  CharacterDirectionalAnimator,
  ESTADOS_ANIMACAO_CONTROLE
} from '../character/CharacterDirectionalAnimator.js';

export { ESTADOS_ANIMACAO_CONTROLE };

/**
 * Controlador de animações do protagonista construído sobre `CharacterDirectionalAnimator` (Etapa 24.3).
 *
 * Preserva integralmente a API pública anterior (`reproduzirCaminhada`, `reproduzirRepouso`,
 * `reproduzirAtaque`) e amplia o suporte para:
 * - Ataques direcionais nas 4 direções (`baixo`, `cima`, `esquerda`, `direita`)
 * - Corrida (`reproduzirCorrida`), dano (`reproduzirDano`), morte (`reproduzirMorte`) e `reviver`
 * - Fallbacks seguros para spritesheets procedurais (3x4) e modulares (4x4 / 4x5)
 * - Reconfiguração limpa de textura ao alternar entre procedural e modular.
 */
export class PlayerAnimations extends CharacterDirectionalAnimator {
  constructor(scene, chaveTextura, opcoes = {}) {
    super(scene, chaveTextura, opcoes);
  }
}
