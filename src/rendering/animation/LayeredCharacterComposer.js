import Phaser from 'phaser';

export const CAMADAS_PERSONAGEM = Object.freeze([
  'corpo',
  'roupas',
  'cabelo',
  'chapeus',
  'acessorios',
  'armas',
  'efeitos'
]);

/**
 * Compõe um personagem personalizável por camadas empilhadas em um Phaser Container,
 * aplicando variações de cor (tint) e sincronizando animações entre todas as camadas.
 */
export class LayeredCharacterComposer {
  constructor(scene, assetManager) {
    this.scene = scene;
    this.assetManager = assetManager;
  }

  criarPersonagemComposto(x, y, configVisual = {}) {
    const container = this.scene.add.container(x, y);
    const camadasSprites = {};

    const definicoesCamadas = [
      { nome: 'corpo', chave: configVisual.chaveCorpo || 'personagem_base_hd', cor: configVisual.corPele || '#f1c27d' },
      { nome: 'roupas', chave: configVisual.chaveRoupas || 'camada_roupa_hd', cor: configVisual.corRoupa || '#dc2626' },
      { nome: 'cabelo', chave: configVisual.chaveCabelo || 'camada_cabelo_hd', cor: configVisual.corCabelo || '#1e293b' },
      { nome: 'chapeus', chave: configVisual.chaveChapeu || 'camada_chapeu_hd', cor: configVisual.corChapeu || '#facc15', ativo: configVisual.acessorio !== '' },
      { nome: 'armas', chave: configVisual.chaveArma || 'camada_arma_hd', cor: configVisual.corArma || '#ffffff', ativo: Boolean(configVisual.mostrarArma) }
    ];

    for (const def of definicoesCamadas) {
      if (def.ativo === false) continue;
      if (!this.scene.textures.exists(def.chave)) continue;

      const spr = this.scene.add.sprite(0, 0, def.chave, 0);
      if (def.cor) {
        const corNum = Phaser.Display.Color.HexStringToColor(def.cor).color;
        spr.setTint(corNum);
      }
      container.add(spr);
      camadasSprites[def.nome] = spr;
    }

    container.setData('camadasSprites', camadasSprites);
    container.setData('chaveBase', configVisual.chaveCorpo || 'personagem_base_hd');
    return container;
  }

  reproduzirAnimacao(container, nomeAnimacao) {
    const camadas = container?.getData('camadasSprites') || {};
    const chaveBase = container?.getData('chaveBase') || 'personagem_base_hd';
    const animBase = `${chaveBase}:${nomeAnimacao}`;

    for (const [camada, spr] of Object.entries(camadas)) {
      const animEspecifica = `${spr.texture.key}:${nomeAnimacao}`;
      if (this.scene.anims.exists(animEspecifica)) {
        if (spr.anims.currentAnim?.key !== animEspecifica) {
          spr.play(animEspecifica, true);
        }
      } else if (camada === 'corpo' && this.scene.anims.exists(animBase)) {
        if (spr.anims.currentAnim?.key !== animBase) {
          spr.play(animBase, true);
        }
      } else {
        // Sincroniza frame atual do corpo nas camadas acessórias sem animação própria
        const frameCorpo = camadas.corpo?.frame?.name ?? 0;
        spr.setFrame(frameCorpo);
      }
    }
  }
}
