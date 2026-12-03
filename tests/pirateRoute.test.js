import { describe, it, expect, vi, beforeAll } from 'vitest';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { CharacterCreationService } from '../src/systems/character/CharacterCreationService.js';
import { RouteRegistry } from '../src/systems/progression/RouteRegistry.js';
import { RouteRules } from '../src/systems/progression/RouteRules.js';
import { RouteManager } from '../src/systems/progression/RouteManager.js';
import { EVENTOS_ROTA } from '../src/systems/progression/routeEvents.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Rota Pirata (Etapa 9)', () => {
  let catalogos;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  it('registra Pirata como jogável e as rotas futuras apenas como estrutura', () => {
    const registry = new RouteRegistry();
    expect(registry.listar().map((r) => r.id).sort()).toEqual(['bounty_hunter', 'marine', 'pirate']);
    expect(registry.listarJogaveis().map((r) => r.id)).toEqual(['pirate']);

    ['marine', 'bounty_hunter'].forEach((id) => {
      const rota = registry.obter(id);
      expect(rota.status).toBe('futura');
      expect(rota.missoesEspecificas).toEqual([]);
      expect(rota.recompensasEspecificas).toEqual([]);
    });
  });

  it('carrega rotas e habilidades convencionais no catálogo validado', () => {
    expect(catalogos.rotas).toHaveLength(3);
    expect(catalogos.habilidadesConvencionais.habilidades.length).toBeGreaterThan(0);
  });

  it('cria personagem na rota Pirata por padrão, mantendo a facção legada', () => {
    const ficha = new CharacterCreationService(catalogos).construirFichaPersonagem({ nome: 'Teste' });
    expect(ficha.rotaId).toBe('pirate');
    expect(ficha.faccao).toBe('pirata');
    expect(ficha.aparencia.acessorio).toBe('chapeu_pirata');
  });

  it('aceita o parâmetro legado faccao: "pirata" e recusa rotas futuras', () => {
    const service = new CharacterCreationService(catalogos);
    expect(service.construirFichaPersonagem({ faccao: 'pirata' }).rotaId).toBe('pirate');
    expect(() => service.construirFichaPersonagem({ rotaId: 'marine' })).toThrow(/não está disponível/);
    expect(() => service.construirFichaPersonagem({ faccao: 'marinheiro' })).toThrow(/não está disponível/);
    expect(() => service.construirFichaPersonagem({ rotaId: 'inexistente' })).toThrow(/desconhecida/);
  });

  it('emite eventos ao definir e ao recusar uma rota', () => {
    const bus = new EventBus();
    const definida = vi.fn();
    const recusada = vi.fn();
    bus.on(EVENTOS_ROTA.ROTA_DEFINIDA, definida);
    bus.on(EVENTOS_ROTA.ROTA_RECUSADA, recusada);

    const manager = new RouteManager(bus);
    const jogador = { nome: 'Rael' };
    expect(manager.definirRotaInicial(jogador, 'pirate').ok).toBe(true);
    expect(manager.definirRotaInicial({ nome: 'X' }, 'marine').ok).toBe(false);

    expect(definida).toHaveBeenCalledWith({ rotaId: 'pirate', jogadorNome: 'Rael' });
    expect(recusada).toHaveBeenCalledTimes(1);
  });

  it('deduz a rota de um jogador antigo pela facção legada', () => {
    const manager = new RouteManager();
    expect(manager.obterRotaId({ faccao: 'pirata' })).toBe('pirate');
    expect(manager.obterRotaId({ faccao: 'marinheiro' })).toBe('marine');
    expect(manager.obterRotaId({})).toBe('pirate');
  });

  it('permite que uma rota futura declare restrições próprias (extensibilidade)', () => {
    const registry = new RouteRegistry([
      {
        id: 'teste_restrita',
        nome: 'Teste',
        status: 'futura',
        faccaoLegada: 'teste',
        regras: {
          equipamentos: { categoriasBloqueadas: ['arma_de_fogo'], itensBloqueados: ['espada_x'] },
          atividades: { bloqueadas: ['saquear'] }
        }
      }
    ]);
    const regras = new RouteRules(registry);
    expect(regras.permiteEquipamento('teste_restrita', { id: 'a', categoria: 'arma_de_fogo' })).toBe(false);
    expect(regras.permiteEquipamento('teste_restrita', { id: 'espada_x', categoria: 'arma' })).toBe(false);
    expect(regras.permiteAtividade('teste_restrita', 'saquear')).toBe(false);
    // Pirata não tem restrições
    expect(regras.permiteEquipamento('pirate', { id: 'a', categoria: 'arma_de_fogo' })).toBe(true);
    expect(() => registry.registrar({ id: 'ruim' })).toThrow();
  });
});
