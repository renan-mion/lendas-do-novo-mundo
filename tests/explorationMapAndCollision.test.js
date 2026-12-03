import { describe, it, expect } from 'vitest';
import { MapLoader } from '../src/world/maps/MapLoader.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { TIPOS_TILE } from '../src/world/tiles/TileCatalog.js';

describe('MapLoader e CollisionManager (Exploração Terrestre)', () => {
  it('deve carregar Vila Foosha expandida (120x120) com camadas estruturadas, pontos de interesse e NPCs', () => {
    const loader = new MapLoader();
    const mapa = loader.carregarMapaIlha({ id: 'foosha_village' });

    expect(mapa.id).toBe('foosha_village');
    expect(mapa.largura).toBe(120);
    expect(mapa.altura).toBe(120);
    expect(mapa.camadas.terreno).toHaveLength(120);
    expect(mapa.camadas.objetos).toHaveLength(120);
    expect(mapa.camadas.colisao).toHaveLength(120);

    const tiposPoi = mapa.pontosInteresse.map((p) => p.tipo);
    expect(tiposPoi).toEqual(
      expect.arrayContaining(['taverna', 'dojo', 'base_marinha', 'porto', 'loja'])
    );
    expect(mapa.npcs.length).toBeGreaterThanOrEqual(3);
  });

  it('deve bloquear colisões com água profunda, bordas do mapa e NPCs ocupantes', () => {
    const loader = new MapLoader();
    const mapa = loader.carregarMapaIlha({ id: 'foosha_village' });
    const colisao = new CollisionManager(mapa);

    // Centro da vila (60, 60) deve ser caminhável
    expect(colisao.podeMoverPara(60, 60)).toBe(true);

    // Borda externa (0, 0) é água profunda e deve bloquear
    expect(mapa.camadas.terreno[0][0]).toBe(TIPOS_TILE.AGUA_PROFUNDA);
    expect(colisao.podeMoverPara(0, 0)).toBe(false);

    // Fora dos limites do mapa deve bloquear
    expect(colisao.podeMoverPara(-1, 60)).toBe(false);
    expect(colisao.podeMoverPara(120, 60)).toBe(false);

    // Ocupação dinâmica de NPC deve bloquear o tile correspondente
    colisao.registrarOcupante('npc_makino', 57, 60);
    expect(colisao.podeMoverPara(57, 60)).toBe(false);
    expect(colisao.podeMoverPara(57, 60, 'npc_makino')).toBe(true);
  });
});
