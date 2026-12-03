/**
 * Executa a sequência visual de entrada de inimigos durante uma emboscada:
 * 1. Posiciona o inimigo semi-oculto no esconderijo (arbusto, beco ou construção)
 * 2. Executa salto/corrida suave até próximo ao jogador (sem teletransporte brusco)
 * 3. Exibe alerta visual ('!') e sinalização antes de abrir o encontro/combate.
 */
export class AmbushEntranceAnimator {
  constructor(scene, textureFactory) {
    this.scene = scene;
    this.textureFactory = textureFactory;
  }

  async reproduzirEntrada({
    origemTile,
    destinoTile,
    tamanhoTile = 32,
    animacaoEntrada = 'salto_arbusto',
    faccaoInimigo = 'pirata'
  }) {
    if (!this.scene?.add || !this.scene?.tweens) {
      return { reproduzida: false };
    }

    const chaveSprite = `ambush_scout_${faccaoInimigo}`;
    this.textureFactory?.gerarSpritesheetPersonagem?.(
      chaveSprite,
      {
        corPele: '#e0ac69',
        corCabelo: '#0f172a',
        corRoupa: faccaoInimigo === 'marinheiro' ? '#f8fafc' : '#991b1b',
        corCalca: '#1e293b',
        acessorio: faccaoInimigo === 'marinheiro' ? 'bone_marinha' : 'bandana'
      },
      'humano'
    );

    const ox = origemTile.x * tamanhoTile + tamanhoTile / 2;
    const oy = origemTile.y * tamanhoTile + tamanhoTile / 2;
    const dx = destinoTile.x * tamanhoTile + tamanhoTile / 2;
    const dy = destinoTile.y * tamanhoTile + tamanhoTile / 2;

    const spr = this.scene.add.sprite(ox, oy, chaveSprite, 0);
    spr.setDepth(15);
    spr.setAlpha(0.35);

    const alerta = this.scene.add
      .text(ox, oy - 22, '❗', { fontSize: '14px', fontStyle: 'bold', color: '#ef4444' })
      .setOrigin(0.5)
      .setDepth(22);

    const isSalto = animacaoEntrada === 'salto_arbusto' || animacaoEntrada === 'entrada_construcao';
    const duracao = animacaoEntrada === 'corrida_beco' ? 320 : 380;

    await new Promise((resolve) => {
      this.scene.tweens.add({
        targets: spr,
        x: dx,
        y: isSalto ? dy - 6 : dy,
        alpha: 1,
        duration: duracao,
        ease: isSalto ? 'Back.easeOut' : 'Quad.easeOut',
        onUpdate: () => {
          alerta.setPosition(spr.x, spr.y - 22);
        },
        onComplete: () => {
          spr.setY(dy);
          resolve();
        }
      });
    });

    await new Promise((resolve) => {
      this.scene.tweens.add({
        targets: [spr, alerta],
        alpha: 0.9,
        duration: 240,
        onComplete: () => {
          spr.destroy();
          alerta.destroy();
          resolve();
        }
      });
    });

    return {
      reproduzida: true,
      animacaoEntrada,
      origemTile,
      destinoTile
    };
  }
}
