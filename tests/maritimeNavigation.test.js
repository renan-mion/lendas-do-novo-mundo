import { describe, it, expect, vi } from 'vitest';
import { OceanWorldGenerator } from '../src/systems/navigation/OceanWorldGenerator.js';
import { RouteAndPoseSystem } from '../src/systems/navigation/RouteAndPoseSystem.js';
import { ShipStateService, CONDICOES_CLIMA } from '../src/systems/navigation/ShipStateService.js';
import { MaritimeEventManager } from '../src/systems/navigation/MaritimeEventManager.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { EventBus, EVENTOS_JOGO } from '../src/core/EventBus.js';
import { TILES_OCEANO } from '../src/world/tiles/OceanTileCatalog.js';
import mundoDados from '../src/data/world/mundo_one_piece.json';

describe('Sistema de Navegação Marítima (Parte A — Grande Oceano 210x130)', () => {
  it('deve gerar o grande mapa marítimo com Red Line, Calm Belt, Reverse Mountain e ilhas oficiais', () => {
    const gen = new OceanWorldGenerator();
    const mapa = gen.gerar(mundoDados, () => 0.5);

    expect(mapa.largura).toBe(210);
    expect(mapa.altura).toBe(130);
    expect(mapa.matriz[64][104]).toBe(TILES_OCEANO.REVERSE_MOUNTAIN);
    expect(mapa.matriz[52][140]).toBe(TILES_OCEANO.CALM_BELT);
    expect(mapa.matriz[20][104]).toBe(TILES_OCEANO.RED_LINE);
    expect(mapa.matriz[22][185]).toBe(TILES_OCEANO.ILHA_OCEANO);
    expect(mapa.ilhasPorCoord['185,22'].id).toBe('foosha_village');
  });

  it('deve identificar regiões corretamente e respeitar Log Pose na Grand Line e Eternal Pose', () => {
    const route = new RouteAndPoseSystem(mundoDados);

    expect(route.identificarRegiao(185, 22)).toBe('East Blue');
    expect(route.identificarRegiao(65, 25)).toBe('North Blue');
    expect(route.identificarRegiao(60, 104)).toBe('West Blue');
    expect(route.identificarRegiao(172, 104)).toBe('South Blue');
    expect(route.identificarRegiao(130, 64)).toBe('Grand Line (Paraíso)');
    expect(route.identificarRegiao(40, 64)).toBe('Grand Line (Novo Mundo)');
    expect(route.identificarRegiao(140, 52)).toBe('Calm Belt');

    // Fora da Grand Line não usa Log Pose como GPS automático
    expect(route.calcularProximaIlhaLogPose(185, 22)).toBeNull();

    // Dentro da Grand Line aponta para a próxima ilha magnética
    const logPose = route.calcularProximaIlhaLogPose(115, 64);
    expect(logPose?.tipo).toBe('Log Pose');
    expect(logPose?.ilha.id).toBe('little_garden');

    // Eternal Pose aponta permanentemente para sua ilha de destino em qualquer mar
    const eternalPose = route.calcularProximaIlhaLogPose(185, 22, 'alabasta');
    expect(eternalPose?.tipo).toBe('Eternal Pose');
    expect(eternalPose?.ilha.id).toBe('alabasta');
  });

  it('deve gerenciar suprimentos do navio conforme clima e acionar evento de deriva em 0%', () => {
    const bus = new EventBus();
    const playerService = new PlayerStateService(bus);
    const shipService = new ShipStateService(bus);
    const route = new RouteAndPoseSystem(mundoDados);
    const eventManager = new MaritimeEventManager(playerService, shipService, route, bus);

    shipService.obterEstado().climaAtual = CONDICOES_CLIMA.TEMPESTADE;
    shipService.consumirSuprimentos(1);
    expect(shipService.obterEstado().suprimentos).toBe(98);

    shipService.obterEstado().suprimentos = 0;
    const eventoDeriva = eventManager.gerarEventoSemSuprimentos();
    expect(eventoDeriva.titulo).toContain('Navio à Deriva');
    expect(eventoDeriva.obrigatorio).toBe(true);
    expect(eventoDeriva.permiteFechar).toBe(false);

    // Pescar em alto-mar recupera 15 suprimentos
    eventoDeriva.opcoes[0].executar();
    expect(shipService.obterEstado().suprimentos).toBe(15);
  });

  it('deve permitir desembarcar em ilha e solicitar abordagem naval em navio hostil', () => {
    const bus = new EventBus();
    const transicaoSpy = vi.fn();
    const combateSpy = vi.fn();
    bus.on(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, transicaoSpy);
    bus.on(EVENTOS_JOGO.COMBATE_SOLICITADO, combateSpy);

    const gen = new OceanWorldGenerator();
    const mapa = gen.gerar(mundoDados, () => 0.5);
    const playerService = new PlayerStateService(bus);
    const shipService = new ShipStateService(bus);
    const route = new RouteAndPoseSystem(mundoDados);
    const eventManager = new MaritimeEventManager(playerService, shipService, route, bus);

    const eventoIlha = eventManager.avaliarTile(TILES_OCEANO.ILHA_OCEANO, 185, 22, mapa);
    eventoIlha.opcoes[0].executar();
    expect(transicaoSpy).toHaveBeenCalledWith(
      expect.objectContaining({ destinoTipo: 'ilha' })
    );

    const eventoInimigo = eventManager.avaliarTile(TILES_OCEANO.NAVIO_INIMIGO, 150, 30, mapa, vi.fn());
    eventoInimigo.opcoes[0].executar();
    expect(combateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ tipoEncontro: 'abordagem_naval' })
    );
  });
});
