import { describe, it, expect } from 'vitest';
import { MapLoader } from '../src/world/maps/MapLoader.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { MapRenderer } from '../src/world/maps/MapRenderer.js';
import { TIPOS_TILE } from '../src/world/tiles/TileCatalog.js';
import assetManifest from '../src/data/assets/asset_manifest.json';

describe('Bioma Tropical HD — Vila Foosha (Fase 6)', () => {
  it('deve registrar todos os terrenos, vegetacao, construcoes e decoracoes tropicais no manifesto', () => {
    const tropical = assetManifest.tilesets.find((t) => t.chave === 'tileset_tropical_hd');
    expect(tropical).toBeDefined();
    expect(tropical.terrenosSuportados).toEqual(
      expect.arrayContaining([
        'grama', 'grama_variacao', 'grama_flores', 'terra', 'caminhos',
        'areia', 'praia', 'agua_rasa', 'agua_profunda',
        'palmeiras', 'arvores_tropicais', 'arbustos', 'flores', 'plantas', 'troncos', 'pedras',
        'cercas', 'pontes', 'escadas'
      ])
    );

    const chavesImagens = assetManifest.imagens.map((i) => i.chave);
    expect(chavesImagens).toEqual(
      expect.arrayContaining([
        'edificio_taverna_foosha',
        'edificio_dojo_foosha',
        'edificio_base_marinha_foosha',
        'edificio_porto_foosha',
        'edificio_casa_madeira_foosha',
        'decor_barril',
        'decor_caixa',
        'decor_banco',
        'decor_placa',
        'decor_lanterna',
        'decor_vaso',
        'decor_rede_maritima'
      ])
    );

    const protag = assetManifest.spritesheets.find((s) => s.chave === 'protagonista_foosha_hd');
    expect(protag.animacoes).toHaveProperty('repouso_baixo');
    expect(protag.animacoes).toHaveProperty('caminhada_direita');
    expect(protag.animacoes).toHaveProperty('ataque');
  });

  it('deve construir Vila Foosha com terrenos variados, ponte, escada, edificios multi-tile e portas caminhaveis', () => {
    const loader = new MapLoader();
    const mapa = loader.carregarMapaIlha({ id: 'foosha_village' });
    const colisao = new CollisionManager(mapa);

    // Todos os terrenos tropicais presentes na ilha
    const tilesPresentes = new Set(mapa.camadas.terreno.flat());
    expect(tilesPresentes.has(TIPOS_TILE.GRAMA)).toBe(true);
    expect(tilesPresentes.has(TIPOS_TILE.GRAMA_VARIACAO)).toBe(true);
    expect(tilesPresentes.has(TIPOS_TILE.AREIA)).toBe(true);
    expect(tilesPresentes.has(TIPOS_TILE.PRAIA)).toBe(true);
    expect(tilesPresentes.has(TIPOS_TILE.AGUA_RASA)).toBe(true);
    expect(tilesPresentes.has(TIPOS_TILE.AGUA_PROFUNDA)).toBe(true);
    expect(tilesPresentes.has(TIPOS_TILE.PONTE)).toBe(true);
    expect(tilesPresentes.has(TIPOS_TILE.ESCADA)).toBe(true);

    // Parede superior esquerda da Taverna (9, 11) deve bloquear colisao
    expect(colisao.podeMoverPara(55, 57)).toBe(false);
    // Porta da Taverna (10, 12) deve ser caminhavel para entrada e interacao
    expect(colisao.podeMoverPara(56, 58)).toBe(true);

    // Porta do Dojo (18, 12), Base da Marinha (14, 8) e Porto (14, 22) caminhaveis
    expect(colisao.podeMoverPara(64, 58)).toBe(true);
    expect(colisao.podeMoverPara(60, 54)).toBe(true);
    expect(colisao.podeMoverPara(60, 68)).toBe(true);

    // Barril solido em (8, 12) deve bloquear, mas banco decorativo em (11, 13) permite passar
    expect(colisao.podeMoverPara(54, 58)).toBe(false);
    expect(colisao.podeMoverPara(57, 59)).toBe(true);
  });

  it('deve ordenar corretamente a profundidade Y-Sort entre protagonista, arvores e construcoes multi-tile', () => {
    const renderer = new MapRenderer({}, {});
    // Taverna ocupa y=11..12 -> baseY = 12
    const profTaverna = renderer.calcularProfundidadeYSort(12, 0.002);
    const profJogadorAtras = renderer.calcularProfundidadeYSort(11);
    const profJogadorFrente = renderer.calcularProfundidadeYSort(13);

    expect(profJogadorAtras).toBeLessThan(profTaverna);
    expect(profJogadorFrente).toBeGreaterThan(profTaverna);
  });
});
