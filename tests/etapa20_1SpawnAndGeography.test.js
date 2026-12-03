import { describe, it, expect, vi, beforeAll } from 'vitest';
import { EventBus } from '../src/core/EventBus.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { CharacterCreationService } from '../src/systems/character/CharacterCreationService.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { MapManager } from '../src/world/maps/MapManager.js';
import { CollisionManager } from '../src/world/maps/CollisionManager.js';
import { TerrainGeographyResolver } from '../src/world/maps/TerrainGeographyResolver.js';
import { SpawnValidator } from '../src/world/maps/SpawnValidator.js';
import { CameraController } from '../src/rendering/camera/CameraController.js';
import { DevModeManager } from '../src/systems/dev/DevModeManager.js';
import { IslandRegistry } from '../src/world/islands/IslandRegistry.js';
import { IslandLoader } from '../src/world/islands/IslandLoader.js';
import { TIPOS_TILE } from '../src/world/tiles/TileCatalog.js';

describe('Etapa 20.1 — Correção Crítica de Geração de Mapas, Geografia e Validação de Spawn', () => {
  let catalogos;
  let geography;
  let validator;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
    geography = new TerrainGeographyResolver();
    validator = new SpawnValidator(geography);
  });

  it('1 & 2. Novo jogo inicia em terra firme dentro da Vila Foosha (nunca no oceano)', () => {
    const creator = new CharacterCreationService(catalogos);
    const ficha = creator.construirFichaPersonagem({
      nome: 'Monkey D. Rael',
      marId: 'east_blue',
      racaId: 'humano',
      classeId: 'brigao'
    });

    const mapManager = new MapManager();
    const mapaFoosha = mapManager.carregarMapa({ id: ficha.ilhaAtualId });
    const colisao = new CollisionManager(mapaFoosha);

    expect(mapaFoosha.largura).toBe(120);
    expect(mapaFoosha.altura).toBe(120);

    const spawn = validator.resolverSpawnSeguro(mapaFoosha, ficha.posicaoIlha, {
      collisionManager: colisao
    });
    expect(spawn.x).toBe(60);
    expect(spawn.y).toBe(60);
    expect(spawn.ajustado).toBe(false);
    expect(spawn.infoTerreno.ehAgua).toBe(false);
    expect(spawn.infoTerreno.caminhavelAPe).toBe(true);
    expect(colisao.podeMoverPara(spawn.x, spawn.y)).toBe(true);
  });

  it('3, 5, 6, 7 & 8. Vila caminhável, área terrestre ampla (>50%), transição terra->praia->oceano e bloqueio de oceano', () => {
    const mapManager = new MapManager();
    const mapa = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(mapa);

    // Preserva expansão 120x120 com grande área terrestre explorável
    expect(mapa.geografia.totalTiles).toBe(14400);
    expect(mapa.geografia.percentualTerraSeca).toBeGreaterThan(50);
    expect(mapa.geografia.tilesCaminhaveisAPe).toBeGreaterThan(5000);
    expect(mapa.geografia.tilesPraiaAreia).toBeGreaterThan(500);
    expect(mapa.geografia.tilesAguaProfunda).toBeGreaterThan(2000);

    // Jogador consegue caminhar normalmente ao redor do centro da vila (60, 60)
    expect(colisao.podeMoverPara(60, 59)).toBe(true);
    expect(colisao.podeMoverPara(60, 61)).toBe(true);
    expect(colisao.podeMoverPara(59, 60)).toBe(true);
    expect(colisao.podeMoverPara(61, 60)).toBe(true);

    // Transição geográfica ao caminhar do centro (60,60) rumo à borda sul (60,119)
    const categoriasVistas = new Set();
    let primeiroTileOceano = null;
    for (let y = 60; y < mapa.altura; y++) {
      const cell = geography.analisarCelula(mapa, 60, y);
      categoriasVistas.add(cell.categoria);
      if (cell.ehAguaProfunda && !primeiroTileOceano) {
        primeiroTileOceano = { x: 60, y };
      }
    }
    expect(categoriasVistas.has('caminhos')).toBe(true);
    expect(categoriasVistas.has('areia') || categoriasVistas.has('praia')).toBe(true);
    expect(categoriasVistas.has('agua_profunda')).toBe(true);
    expect(primeiroTileOceano).not.toBeNull();

    // Personagem não consegue caminhar sobre o oceano profundo
    expect(colisao.podeMoverPara(primeiroTileOceano.x, primeiroTileOceano.y)).toBe(false);
    expect(colisao.podeMoverPara(0, 0)).toBe(false);
    expect(colisao.podeMoverPara(14, 14)).toBe(false);
  });

  it('4. CameraController centraliza imediatamente no sprite do protagonista na criação', () => {
    const camMock = {
      setBounds: vi.fn(),
      setZoom: vi.fn(),
      setRoundPixels: vi.fn(),
      centerOn: vi.fn(),
      startFollow: vi.fn()
    };
    const mapa = { largura: 120, altura: 120, tamanhoTile: 32 };
    const camCtrl = new CameraController(camMock, mapa, { zoom: 1.5 });
    const sprite = { x: 60 * 32 + 16, y: 60 * 32 + 16 };

    camCtrl.configurar(sprite);
    expect(camMock.centerOn).toHaveBeenCalledWith(sprite.x, sprite.y);
    expect(camMock.startFollow).toHaveBeenCalledWith(sprite, true, 0.18, 0.18);
  });

  it('9. Entrar e sair de interiores preserva posições terrestres válidas', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });

    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const entTaverna = foosha.entradas.find((e) => e.tipoInterior === 'taverna');
    expect(entTaverna).toBeDefined();

    // Entra na taverna
    const resEntrar = mapManager.transitionManager.executarEntrada(entTaverna, foosha);
    expect(resEntrar.ok).toBe(true);

    const interiorTaverna = mapManager.carregarMapa(entTaverna.mapaDestino, {
      tipoInterior: 'taverna'
    });
    const spawnInt = validator.resolverSpawnSeguro(interiorTaverna, entTaverna.coordDestino);
    expect(spawnInt.infoTerreno.caminhavelAPe).toBe(true);
    expect(spawnInt.infoTerreno.ehAgua).toBe(false);

    // Sai da taverna e valida retorno na porta de Foosha (56, 58)
    const resSair = mapManager.transitionManager.sairDeInterior(interiorTaverna);
    expect(resSair.ok).toBe(true);
    const spawnRetorno = validator.resolverSpawnSeguro(foosha, resSair.payload.destinoCoord);
    expect(spawnRetorno.x).toBe(entTaverna.coordOrigem.x);
    expect(spawnRetorno.y).toBe(entTaverna.coordOrigem.y);
    expect(spawnRetorno.infoTerreno.ehAgua).toBe(false);
    expect(spawnRetorno.infoTerreno.caminhavelAPe).toBe(true);
  });

  it('10. Carregar save antigo com coordenada (14, 14) no oceano redireciona com segurança para a vila', () => {
    const mapManager = new MapManager();
    const mapaFoosha = mapManager.carregarMapa({ id: 'foosha_village' });
    const colisao = new CollisionManager(mapaFoosha);

    // Coordenada (14, 14) de saves antigos agora é oceano profundo no mapa 120x120
    const checkAntigo = validator.validarSpawnTerrestre(mapaFoosha, 14, 14, colisao);
    expect(checkAntigo.valido).toBe(false);
    expect(checkAntigo.infoTerreno.ehAguaProfunda).toBe(true);

    // SpawnValidator redireciona automaticamente para o centro válido da vila (60, 60)
    const recuperado = validator.resolverSpawnSeguro(mapaFoosha, { x: 14, y: 14 }, {
      collisionManager: colisao
    });
    expect(recuperado.ajustado).toBe(true);
    expect(recuperado.x).toBe(60);
    expect(recuperado.y).toBe(60);
    expect(recuperado.infoTerreno.caminhavelAPe).toBe(true);
  });

  it('11. Teletransporte do Modo Desenvolvedor bloqueia água/oceano em modo terrestre e valida destinos', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const mapManager = new MapManager({ bus, playerService });
    const foosha = mapManager.carregarMapa({ id: 'foosha_village' });

    const islandRegistry = new IslandRegistry(bus);
    new IslandLoader(islandRegistry).carregarCatalogoPadrao();

    const appMock = {
      playerService,
      mapManager,
      islandRegistry,
      sceneManager: { cenaAtual: 'ExplorationScene' },
      obterCenaAtiva: () => null
    };

    const devMgr = new DevModeManager(appMock, bus);

    // Tentar teletransportar para o oceano (14, 14) em modo terrestre deve ser bloqueado com motivo claro
    const resOceano = devMgr.teletransportar({ destinoTipo: 'coordenadas', x: 14, y: 14 });
    expect(resOceano.ok).toBe(false);
    expect(resOceano.motivo).toMatch(/água|oceano|terrestre/i);

    // Tentar teletransportar para dentro de uma parede de construção (55, 57) deve ser bloqueado
    const resParede = devMgr.teletransportar({ destinoTipo: 'coordenadas', x: 55, y: 57 });
    expect(resParede.ok).toBe(false);

    // Teletransporte para posição terrestre válida (60, 64) funciona e atualiza posição do jogador
    const resTerra = devMgr.teletransportar({ destinoTipo: 'coordenadas', x: 60, y: 64 });
    expect(resTerra.ok).toBe(true);
    expect(playerService.obterEstado().posicaoIlha).toEqual({ x: 60, y: 64 });
  });

  it('12. Validação multi-região (Shells Town 160x160, Alabasta 280x280 e erro controlado em mapa 100% água)', () => {
    const mapManager = new MapManager();

    const shells = mapManager.carregarMapa({
      id: 'shells_town',
      nome: 'Shells Town (Base 153)',
      categoriaTamanho: 'ilha_pequena'
    });
    expect(shells.largura).toBe(160);
    expect(shells.altura).toBe(160);
    expect(shells.geografia.percentualTerraSeca).toBeGreaterThan(50);
    const spawnShells = validator.resolverSpawnSeguro(shells, shells.pontosEntrada.padrao);
    expect(spawnShells.infoTerreno.caminhavelAPe).toBe(true);
    expect(spawnShells.infoTerreno.ehAgua).toBe(false);

    const alabasta = mapManager.carregarMapa({
      id: 'alabasta',
      nome: 'Reino de Alabasta',
      categoriaTamanho: 'ilha_grande',
      bioma: 'deserto'
    });
    expect(alabasta.largura).toBe(280);
    expect(alabasta.altura).toBe(280);
    expect(alabasta.geografia.percentualTerraSeca).toBeGreaterThan(50);
    const spawnAlabasta = validator.resolverSpawnSeguro(alabasta, alabasta.pontosEntrada.padrao);
    expect(spawnAlabasta.infoTerreno.caminhavelAPe).toBe(true);
    expect(spawnAlabasta.infoTerreno.ehAgua).toBe(false);

    // Mapa artificial 100% oceano deve lançar erro controlado em vez de spawnar silenciosamente na água
    const mapaSoAgua = {
      id: 'oceano_puro',
      nome: 'Oceano Sem Terra',
      largura: 6,
      altura: 6,
      ehInterior: false,
      camadas: {
        terreno: Array.from({ length: 6 }, () => Array(6).fill(TIPOS_TILE.AGUA_PROFUNDA)),
        objetos: Array.from({ length: 6 }, () => Array(6).fill(TIPOS_TILE.VAZIO)),
        colisao: Array.from({ length: 6 }, () => Array(6).fill(1))
      },
      pontosEntrada: { padrao: { x: 3, y: 3 } }
    };
    expect(() => validator.resolverSpawnSeguro(mapaSoAgua, { x: 3, y: 3 })).toThrow(
      /Nenhuma posição terrestre caminhável/
    );
  });
});
