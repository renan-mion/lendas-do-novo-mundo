import Phaser from 'phaser';
import { CHAVES_CENAS } from '../../core/SceneManager.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { TIPOS_TILE } from '../../world/tiles/TileCatalog.js';
import { ProceduralTextureFactory } from '../../rendering/assets/ProceduralTextureFactory.js';
import { MapRenderer } from '../../world/maps/MapRenderer.js';
import { LayeredCharacterComposer } from '../../rendering/animation/LayeredCharacterComposer.js';
import { EnvironmentalEffectsManager } from '../../rendering/effects/EnvironmentalEffectsManager.js';

/**
 * Cena de demonstração técnica da Fase 5:
 * comprova carregamento por manifesto JSON, tileset multi-terreno,
 * personagem composto por camadas animado, ordenação Y-Sort e placeholders explícitos.
 */
export class VisualShowcaseScene extends Phaser.Scene {
  constructor() {
    super({ key: CHAVES_CENAS.VISUAL_SHOWCASE });
  }

  create() {
    const { width, height } = this.scale;
    const bus = this.registry.get('eventBus');
    const assetManager = this.registry.get('assetManager');
    const playerService = this.registry.get('playerService');
    const sceneManager = this.registry.get('sceneManager');
    const dataLoader = this.registry.get('dataLoader');

    this.add.rectangle(width / 2, height / 2, width, height, 0x0b1120);

    const textureFactory = new ProceduralTextureFactory(this, dataLoader?.cache?.sprites || {});
    this.mapRenderer = new MapRenderer(this, textureFactory);
    const mapaDemo = this.construirMapaDemonstracao();
    this.mapRenderer.renderizar(mapaDemo);

    // Objeto multi-tile (2x2 tiles = 64x64 px) com Y-Sort
    this.mapRenderer.renderizarObjetoMultiTile(17, 7, 2, 2, 'tileset_tropical_hd', TIPOS_TILE.TAVERNA, 32);

    this.envEffects = new EnvironmentalEffectsManager(this);
    this.envEffects.aplicarAmbienteBioma('tropical', 26 * 32, 15 * 32);

    // Personagem personalizável composto por camadas
    this.composer = new LayeredCharacterComposer(this, assetManager);
    const jogador = playerService.obterEstado();
    this.personagem = this.composer.criarPersonagemComposto(6 * 32 + 16, 9 * 32 + 16, {
      ...jogador.aparencia,
      mostrarArma: true
    });
    this.composer.reproduzirAnimacao(this.personagem, 'caminhada_direita');

    // Trajeto demonstrando passagem atrás (y=7) e na frente (y=9) das árvores/objetos (y=8)
    this.tweens.add({
      targets: this.personagem,
      x: 21 * 32 + 16,
      duration: 3600,
      yoyo: true,
      repeat: -1,
      onUpdate: () => {
        const tileY = Math.floor(this.personagem.y / 32);
        this.personagem.setDepth(this.mapRenderer.calcularProfundidadeYSort(tileY));
      },
      onYoyo: () => this.composer.reproduzirAnimacao(this.personagem, 'caminhada_esquerda'),
      onRepeat: () => this.composer.reproduzirAnimacao(this.personagem, 'caminhada_direita')
    });

    this.exibirPainelDiagnostico(width, assetManager, sceneManager);
    bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
      mensagem: '🎨 Vitrine Pixel Art HD carregada com tilesets, camadas Y-Sort e placeholders verificados.'
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.envEffects?.limpar();
      this.mapRenderer?.limpar();
    });
  }

  construirMapaDemonstracao() {
    const largura = 26;
    const altura = 15;
    const vazio = () => Array.from({ length: altura }, () => Array(largura).fill(TIPOS_TILE.VAZIO));

    const terreno = Array.from({ length: altura }, (_, y) =>
      Array.from({ length: largura }, (_, x) => {
        if (y >= 12) return TIPOS_TILE.AGUA_PROFUNDA;
        if (y === 11) return TIPOS_TILE.AREIA;
        if (x >= 20 && y < 6) return TIPOS_TILE.NEVE;
        if (x >= 20 && y >= 6 && y < 10) return TIPOS_TILE.LAVA;
        if (y === 9) return TIPOS_TILE.ESTRADA;
        return TIPOS_TILE.GRAMA;
      })
    );

    const decoracao = vazio();
    const objetosBaixos = vazio();
    const objetos = vazio();
    const primeiroPlano = vazio();

    decoracao[6][8] = TIPOS_TILE.FLORES;
    decoracao[7][12] = TIPOS_TILE.FLORES;
    objetosBaixos[10][7] = TIPOS_TILE.ARBUSTO;
    objetosBaixos[10][15] = TIPOS_TILE.ARBUSTO;

    // Árvores e rochas na linha y=8 (personagem caminha em y=9 na frente delas)
    objetos[8][9] = TIPOS_TILE.ARVORE;
    objetos[8][13] = TIPOS_TILE.PEDRA;
    objetos[8][16] = TIPOS_TILE.ARVORE;

    return {
      id: 'showcase_hd',
      nome: 'Vitrine Pixel Art HD',
      bioma: 'tropical',
      largura,
      altura,
      tamanhoTile: 32,
      tileset: { chave: 'tileset_tropical_hd', larguraTile: 32, alturaTile: 32 },
      camadas: { terreno, decoracao, objetosBaixos, objetos, primeiroPlano },
      pontosInteresse: []
    };
  }

  exibirPainelDiagnostico(width, assetManager, sceneManager) {
    const rel = assetManager?.obterRelatorioRecursos() || { totalCarregados: 0, totalPlaceholders: 0 };

    const bg = this.add.rectangle(width / 2, 34, width - 40, 48, 0x0f172a, 0.92).setDepth(30);
    bg.setStrokeStyle(1, 0xf59e0b, 1);

    this.add
      .text(
        36,
        24,
        `Fase 5: Sistema Gráfico HD • Recursos: ${rel.totalCarregados} | Placeholders Ativos: ${rel.totalPlaceholders} (PNGs prontos para /public/assets)`,
        { fontFamily: 'Segoe UI, sans-serif', fontSize: '12px', color: '#facc15' }
      )
      .setDepth(31);

    const btnVoltar = this.add
      .text(width - 135, 24, '[Voltar ao Menu]', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#38bdf8'
      })
      .setInteractive({ useHandCursor: true })
      .setDepth(31);

    btnVoltar.on('pointerdown', () => sceneManager.irPara(CHAVES_CENAS.MENU));
  }
}
