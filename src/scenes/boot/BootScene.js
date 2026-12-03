import Phaser from 'phaser';
import { CHAVES_CENAS } from '../../core/SceneManager.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { AssetManager } from '../../rendering/assets/AssetManager.js';

/**
 * Cena inicial responsável por validar o pipeline de carregamento de dados,
 * inicializar o AssetManager HD (com fallback de placeholders) e abrir o Menu.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: CHAVES_CENAS.BOOT });
  }

  async create() {
    const { width, height } = this.scale;
    const bus = this.registry.get('eventBus');
    const dataLoader = this.registry.get('dataLoader');
    const sceneManager = this.registry.get('sceneManager');

    this.add.rectangle(width / 2, height / 2, width, height, 0x0b1120);

    const textoStatus = this.add
      .text(width / 2, height / 2, 'Carregando dados e recursos gráficos HD...', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '18px',
        color: '#f59e0b'
      })
      .setOrigin(0.5);

    try {
      const catalogos = await dataLoader.carregarTodos();

      const platformManager = this.registry.get('platformManager') || null;
      const assetManager = new AssetManager(this, bus, catalogos.sprites, { platformManager });
      this.registry.set('assetManager', assetManager);
      const relatorioAssets = await assetManager.carregarManifesto(catalogos.assetManifest, {
        somenteCriticos: true
      });

      bus?.emit(EVENTOS_JOGO.BOOT_CONCLUIDO, {
        ilhas: catalogos.mundo.ilhas.length,
        racas: catalogos.racasClasses.racas.length,
        classes: catalogos.racasClasses.classes.length,
        akumaNoMi: catalogos.poderes.akuma_no_mi.length,
        relatorioAssets
      });

      sceneManager.irPara(CHAVES_CENAS.MENU, { catalogos, relatorioAssets });
      this.scene.stop();
    } catch (erro) {
      textoStatus.setColor('#ef4444');
      textoStatus.setText(`Falha no Boot: ${erro.message}`);
      bus?.emit(EVENTOS_JOGO.ERRO_SISTEMA, { origem: 'BootScene', erro });
    }
  }
}
