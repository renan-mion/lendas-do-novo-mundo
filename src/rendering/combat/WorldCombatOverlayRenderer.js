import { CAMADAS_PROFUNDIDADE } from '../../world/maps/MapRenderer.js';
import { CharacterPhysicalAnchorService } from '../../entities/character/CharacterPhysicalAnchorService.js';
import { DECISOES_FINALIZACAO } from '../../systems/combat/EnemyFinisherManager.js';

/**
 * Renderiza elementos táticos diretamente sobre o mapa de exploração durante o combate:
 * - Marcação translúcida discreta somente nas células alcançáveis (sem grade permanente)
 * - Sprites e barras de HP dos inimigos em coordenadas reais do mundo ligados às instâncias reais da engine
 * - Textos flutuantes de dano, cura e esquiva
 * - Representações visuais persistentes dos corpos mortos e inconscientes (Zzz...) para saque.
 */
export class WorldCombatOverlayRenderer {
  constructor(scene, textureFactory, tamanhoTile = 32, opcoes = {}) {
    this.scene = scene;
    this.textureFactory = textureFactory;
    this.tam = tamanhoTile;
    this.anchorService =
      opcoes.anchorService || new CharacterPhysicalAnchorService({ tamanhoTile });
    this.destaques = [];
    this.spritesInimigos = new Map();
    this.corposPersistentes = new Map();
  }

  tileParaMundo(tx, ty) {
    return {
      x: tx * this.tam + this.tam / 2,
      y: ty * this.tam + this.tam / 2
    };
  }

  mundoParaTile(worldX, worldY) {
    return {
      gx: Math.floor(worldX / this.tam),
      gy: Math.floor(worldY / this.tam)
    };
  }

  gerarChaveTexturaUnidade(unidade) {
    const ap = unidade?.aparencia || {};
    const sig = [
      unidade?.id || 'ini',
      unidade?.racaId || 'humano',
      ap.corPele || 'pele',
      ap.corRoupa || 'roupa',
      ap.corCalca || 'calca',
      ap.acessorio || 'acc'
    ]
      .join('_')
      .replace(/[^a-zA-Z0-9_-]/g, '');
    return `world_combat_${sig}`;
  }

  limparDestaques() {
    for (const d of this.destaques) {
      d.destroy?.();
    }
    this.destaques = [];
  }

  renderizarAlcance(celulas = [], modo = 'mover', celulaHover = null) {
    this.limparDestaques();
    if (!this.scene?.add || celulas.length === 0) return;

    const cor = modo === 'mover' ? 0x38bdf8 : 0xef4444;
    const alpha = modo === 'mover' ? 0.24 : 0.28;

    for (const c of celulas) {
      const { x, y } = this.tileParaMundo(c.x, c.y);
      const rect = this.scene.add
        .rectangle(x, y, this.tam, this.tam, cor, alpha)
        .setDepth(CAMADAS_PROFUNDIDADE.OBJETOS_BAIXOS + 1);
      this.destaques.push(rect);
    }

    if (celulaHover && celulas.some((c) => c.x === celulaHover.gx && c.y === celulaHover.gy)) {
      const { x, y } = this.tileParaMundo(celulaHover.gx, celulaHover.gy);
      const foco = this.scene.add
        .rectangle(x, y, this.tam - 4, this.tam - 4, 0xfacc15, 0.22)
        .setStrokeStyle(1.5, 0xfacc15, 0.9)
        .setDepth(CAMADAS_PROFUNDIDADE.OBJETOS_BAIXOS + 2);
      this.destaques.push(foco);
    }
  }

  criarSpriteInimigo(unidade) {
    if (!this.scene?.add || !unidade) return null;

    const anterior = this.spritesInimigos.get(unidade.id);
    if (anterior) {
      anterior.sprite?.destroy?.();
      anterior.bgHp?.destroy?.();
      anterior.fgHp?.destroy?.();
      this.spritesInimigos.delete(unidade.id);
    }

    const chaveTextura = this.gerarChaveTexturaUnidade(unidade);
    this.textureFactory?.gerarSpritesheetPersonagem?.(
      chaveTextura,
      unidade.aparencia,
      unidade.racaId || 'humano'
    );

    const origem = unidade.origemEntrada || { x: unidade.x, y: unidade.y };
    const posOrigem = this.tileParaMundo(origem.x, origem.y);
    const sprite = this.scene.add.sprite(posOrigem.x, posOrigem.y, chaveTextura, 0);
    sprite.setDepth(CAMADAS_PROFUNDIDADE.ENTIDADES_BASE + 3 + unidade.y * 0.01);

    const bgHp = this.scene.add.rectangle(posOrigem.x, posOrigem.y - 19, 28, 4, 0x090d16).setDepth(20);
    const fgHp = this.scene.add.rectangle(posOrigem.x, posOrigem.y - 19, 28, 4, 0xef4444).setDepth(21);

    const registro = { unidade, sprite, bgHp, fgHp, caidoVisual: false };
    this.spritesInimigos.set(unidade.id, registro);
    this.sincronizarBarraHp(registro);
    return registro;
  }

  async animarEntradaInimigos(inimigos = []) {
    const promessas = [];
    for (const ini of inimigos) {
      const reg = this.criarSpriteInimigo(ini);
      if (!reg) continue;
      const dest = this.tileParaMundo(ini.x, ini.y);

      if (!this.scene?.tweens?.add) {
        reg.sprite.setPosition?.(dest.x, dest.y);
        reg.sprite.x = dest.x;
        reg.sprite.y = dest.y;
        reg.sprite.setAlpha?.(1);
        reg.sprite.setDepth?.(CAMADAS_PROFUNDIDADE.ENTIDADES_BASE + 3 + ini.y * 0.01);
        this.sincronizarBarraHp(reg);
        continue;
      }

      reg.sprite.setAlpha?.(0.35);
      promessas.push(
        new Promise((resolve) => {
          this.scene.tweens.add({
            targets: reg.sprite,
            x: dest.x,
            y: dest.y,
            alpha: 1,
            duration: 320,
            ease: 'Back.easeOut',
            onUpdate: () => this.sincronizarBarraHp(reg),
            onComplete: () => {
              reg.sprite.setPosition?.(dest.x, dest.y);
              reg.sprite.setAlpha?.(1);
              reg.sprite.setDepth?.(CAMADAS_PROFUNDIDADE.ENTIDADES_BASE + 3 + ini.y * 0.01);
              this.sincronizarBarraHp(reg);
              resolve();
            }
          });
        })
      );
    }
    await Promise.all(promessas);
  }

  async animarPassosSprite(sprite, caminho = [], onPasso = null, duracaoPorPasso = 110) {
    if (!sprite || !Array.isArray(caminho) || caminho.length === 0) return;

    const usaAncoraPes = Boolean(sprite.getData?.('usaAncoraPes'));
    for (const passo of caminho) {
      const dest = usaAncoraPes
        ? (() => {
            const f = this.anchorService.calcularPosicaoFisica(passo.x, passo.y, this.tam);
            return { x: f.peMundoX, y: f.peMundoY };
          })()
        : this.tileParaMundo(passo.x, passo.y);
      const dx = dest.x - sprite.x;
      const dy = dest.y - sprite.y;
      const dir =
        Math.abs(dx) > Math.abs(dy)
          ? dx >= 0
            ? 'direita'
            : 'esquerda'
          : dy >= 0
          ? 'baixo'
          : 'cima';

      onPasso?.(passo, dir);

      if (this.scene?.tweens?.add) {
        await new Promise((resolve) => {
          this.scene.tweens.add({
            targets: sprite,
            x: dest.x,
            y: dest.y,
            duration: duracaoPorPasso,
            ease: 'Linear',
            onComplete: resolve
          });
        });
      } else {
        sprite.x = dest.x;
        sprite.y = dest.y;
      }

      sprite.setDepth?.(CAMADAS_PROFUNDIDADE.ENTIDADES_BASE + 3 + passo.y * 0.01);
    }
  }

  sincronizarBarraHp(reg) {
    if (!reg) return;
    const { unidade, sprite, bgHp, fgHp } = reg;
    const vivo = (unidade.hpAtual ?? 0) > 0;
    bgHp?.setVisible?.(vivo);
    fgHp?.setVisible?.(vivo);
    if (!vivo) return;

    const pct = Math.max(0, Math.min(1, unidade.hpAtual / Math.max(1, unidade.hpMax)));
    const largura = 28;
    const larguraAtual = Math.max(1, Math.round(largura * pct));
    bgHp?.setPosition?.(sprite.x, sprite.y - 19);
    fgHp?.setPosition?.(sprite.x - largura / 2 + larguraAtual / 2, sprite.y - 19);
    fgHp?.setDisplaySize?.(larguraAtual, 4);
  }

  sincronizarTodosInimigos() {
    for (const reg of this.spritesInimigos.values()) {
      this.sincronizarBarraHp(reg);
      if ((reg.unidade.hpAtual ?? 0) <= 0 && !reg.caidoVisual) {
        reg.caidoVisual = true;
        reg.sprite?.setAngle?.(90);
        reg.sprite?.setAlpha?.(0.84);
      }
    }
  }

  exibirTextoFlutuante(gx, gy, texto, cor = '#facc15') {
    if (!this.scene?.add || !this.scene?.tweens) return;
    const { x, y } = this.tileParaMundo(gx, gy);
    const lbl = this.scene.add
      .text(x, y - 16, texto, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: cor,
        stroke: '#090d16',
        strokeThickness: 3
      })
      .setOrigin(0.5)
      .setDepth(26);

    this.scene.tweens.add({
      targets: lbl,
      y: y - 38,
      alpha: 0,
      duration: 720,
      ease: 'Quad.easeOut',
      onComplete: () => lbl.destroy?.()
    });
  }

  /**
   * Renderiza um corpo derrotado/inconsciente persistente no mapa (usado tanto após a finalização
   * quanto ao recarregar um mapa com corpos salvos).
   */
  renderizarCorpoPersistente(corpo, spriteExistente = null) {
    if (!corpo || !this.scene?.add) return null;
    if (this.corposPersistentes.has(corpo.uid)) {
      this.atualizarIndicadorCorpoSaqueado(corpo.uid, Boolean(corpo.saqueado));
      return this.corposPersistentes.get(corpo.uid);
    }

    const pos = this.tileParaMundo(corpo.x, corpo.y);
    let sprite = spriteExistente;
    if (!sprite) {
      const chaveTextura = this.gerarChaveTexturaUnidade({
        id: corpo.inimigoId,
        racaId: corpo.racaId,
        aparencia: corpo.aparencia
      });
      this.textureFactory?.gerarSpritesheetPersonagem?.(
        chaveTextura,
        corpo.aparencia,
        corpo.racaId || 'humano'
      );
      sprite = this.scene.add.sprite(pos.x, pos.y, chaveTextura, 0);
    }

    sprite.setPosition?.(pos.x, pos.y);
    sprite.setAngle?.(90);
    sprite.setDepth?.(CAMADAS_PROFUNDIDADE.OBJETOS_BAIXOS + 0.5);

    const extras = [];
    if (corpo.estadoFinal === DECISOES_FINALIZACAO.MATAR) {
      sprite.setAlpha?.(0.92);
      const mancha1 = this.scene.add
        .rectangle(pos.x - 4, pos.y + 4, 14, 7, 0x991b1b, 0.78)
        .setDepth(CAMADAS_PROFUNDIDADE.OBJETOS_BAIXOS);
      const mancha2 = this.scene.add
        .rectangle(pos.x + 5, pos.y + 6, 8, 5, 0x7f1d1d, 0.72)
        .setDepth(CAMADAS_PROFUNDIDADE.OBJETOS_BAIXOS);
      extras.push(mancha1, mancha2);
    } else if (corpo.estadoFinal === DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE) {
      sprite.setAlpha?.(0.88);
      const zzz = this.scene.add
        .text(pos.x, pos.y - 14, 'Zzz...', {
          fontFamily: 'Georgia, serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#bae6fd',
          stroke: '#090d16',
          strokeThickness: 3
        })
        .setOrigin(0.5)
        .setDepth(24);

      this.scene.tweens?.add({
        targets: zzz,
        y: pos.y - 22,
        alpha: 0.45,
        duration: 950,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });
      extras.push(zzz);
    }

    const offsetYBadge = corpo.estadoFinal === DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE ? -28 : -20;
    const badgeY = pos.y + offsetYBadge;

    const badgeFundoSaque = this.scene.add
      .rectangle(pos.x, badgeY, 22, 18, 0x0b1220, 0.94)
      .setStrokeStyle?.(1.5, 0xfacc15, 0.98)
      ?.setDepth?.(25);
    if (badgeFundoSaque && !badgeFundoSaque.depth) badgeFundoSaque.setDepth?.(25);
    badgeFundoSaque?.setVisible?.(!corpo.saqueado);

    const iconeSaque = this.scene.add
      .text(pos.x, badgeY, 'E', {
        fontFamily: 'Segoe UI, Arial, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#facc15',
        stroke: '#090d16',
        strokeThickness: 3
      })
      .setOrigin(0.5)
      .setDepth(26);
    iconeSaque.setVisible?.(!corpo.saqueado);

    const alvosFloat = [badgeFundoSaque, iconeSaque].filter(Boolean);
    if (alvosFloat.length > 0 && this.scene.tweens?.add) {
      this.scene.tweens.add({
        targets: alvosFloat,
        y: badgeY - 5,
        duration: 720,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });
    }

    const entrada = { uid: corpo.uid, sprite, extras, badgeFundoSaque, iconeSaque };
    this.corposPersistentes.set(corpo.uid, entrada);
    return entrada;
  }

  atualizarIndicadorCorpoSaqueado(uid, saqueado) {
    const entrada = this.corposPersistentes.get(uid);
    if (!entrada) return;
    entrada.badgeFundoSaque?.setVisible?.(!saqueado);
    entrada.iconeSaque?.setVisible?.(!saqueado);
  }

  async aplicarVisualFinalizacao(inimigoId, decisao, corpoRegistrado = null) {
    const reg = this.spritesInimigos.get(inimigoId);
    if (!reg || !this.scene?.add) return;

    reg.bgHp?.destroy?.();
    reg.fgHp?.destroy?.();
    this.spritesInimigos.delete(inimigoId);

    const { sprite } = reg;
    if (
      decisao === DECISOES_FINALIZACAO.MATAR ||
      decisao === DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE
    ) {
      const corpoVisual = corpoRegistrado || {
        uid: `visual_${inimigoId}_${Date.now()}`,
        inimigoId,
        estadoFinal: decisao,
        x: reg.unidade.x,
        y: reg.unidade.y,
        aparencia: reg.unidade.aparencia,
        racaId: reg.unidade.racaId,
        saqueado: false
      };
      this.renderizarCorpoPersistente(corpoVisual, sprite);
      return;
    }

    if (decisao === DECISOES_FINALIZACAO.DEIXAR_FUGIR) {
      sprite.setAngle?.(0);
      sprite.setAlpha?.(1);
      const alvoFugaX = sprite.x + this.tam * 4;
      const alvoFugaY = sprite.y - this.tam * 2;
      if (this.scene.tweens?.add) {
        await new Promise((resolve) => {
          this.scene.tweens.add({
            targets: sprite,
            x: alvoFugaX,
            y: alvoFugaY,
            alpha: 0,
            duration: 500,
            ease: 'Quad.easeIn',
            onComplete: () => {
              sprite.destroy?.();
              resolve();
            }
          });
        });
      } else {
        sprite.destroy?.();
      }
    }
  }

  limparCombateAtivo() {
    this.limparDestaques();
    for (const reg of this.spritesInimigos.values()) {
      reg.sprite?.destroy?.();
      reg.bgHp?.destroy?.();
      reg.fgHp?.destroy?.();
    }
    this.spritesInimigos.clear();
  }

  limparTudo() {
    this.limparCombateAtivo();
    for (const entry of this.corposPersistentes.values()) {
      entry.sprite?.destroy?.();
      entry.badgeFundoSaque?.destroy?.();
      entry.iconeSaque?.destroy?.();
      for (const ex of entry.extras || []) {
        ex.destroy?.();
      }
    }
    this.corposPersistentes.clear();
  }
}
