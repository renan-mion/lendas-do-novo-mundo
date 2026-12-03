import { describe, it, expect, beforeEach } from 'vitest';
import { StorageService, VERSAO_SCHEMA_SAVE, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Salvamento v5 e migração de saves antigos (Etapa 9)', () => {
  let mapa;
  let storageMock;

  beforeEach(() => {
    mapa = new Map();
    storageMock = {
      getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
      setItem: (k, v) => mapa.set(k, String(v)),
      removeItem: (k) => mapa.delete(k)
    };
  });

  const envelopeV4 = (jogador) =>
    JSON.stringify({ versao: 4, atualizadoEm: '2026-01-01T00:00:00.000Z', dados: { cenaAtual: 'ExplorationScene', jogador } });

  it('usa o schema 5 e a chave nova por padrão', () => {
    expect(VERSAO_SCHEMA_SAVE).toBe(5);
    expect(CHAVE_SAVE_PADRAO).toBe('lendas_novo_mundo_save_v5');
  });

  it('migra save v4 antigo com Akuma no Mi e Haki preservando tudo', () => {
    storageMock.setItem('lendas_novo_mundo_save_v4', envelopeV4({
      nome: 'Veterano', nivel: 9, xp: 120, faccao: 'pirata',
      atributos: { forca: 20 },
      akumaNoMi: { id: 'gomu_gomu', nome: 'Gomu Gomu', dominio: { nivelAtual: 3 } },
      haki: [{ id: 'haki_armamento', nivelDominio: 2 }],
      habilidades: [{ id: 'golpes_metralhadora', nome: 'Golpes Metralhadora', tipo: 'ativa' }],
      equipamentos: { arma: { id: 'espada_cutelo' }, armadura: null, acessorio: null },
      inventario: [{ id: 'pocao', quantidade: 2 }]
    }));

    const service = new StorageService(new EventBus(), CHAVE_SAVE_PADRAO, storageMock);
    const salvo = service.carregar();
    const j = salvo.jogador;

    expect(salvo.versaoMigradaDe).toBe(4);
    expect(j.rotaId).toBe('pirate');
    expect(j.nome).toBe('Veterano');
    expect(j.nivel).toBe(9);
    expect(j.akumaNoMi.dominio.nivelAtual).toBe(3);
    expect(j.haki[0].nivelDominio).toBe(2);
    expect(j.habilidades).toHaveLength(1);
    expect(j.equipamentos.arma.id).toBe('espada_cutelo');
    expect(j.poderes).toEqual({
      akumaNoMi: { adquirida: true, frutaId: 'gomu_gomu' },
      haki: { tipos: ['haki_armamento'] }
    });
  });

  it('preserva saves antigos de marinheiro sem convertê-los em pirata', () => {
    storageMock.setItem('lendas_novo_mundo_save_v4', envelopeV4({ nome: 'Oficial', faccao: 'marinheiro' }));
    const j = new StorageService(null, CHAVE_SAVE_PADRAO, storageMock).carregar().jogador;
    expect(j.rotaId).toBe('marine');
    expect(j.faccao).toBe('marinheiro');
  });

  it('migra save v3 e v2 sem campos novos', () => {
    storageMock.setItem('lendas_novo_mundo_save_v3', JSON.stringify({ jogador: { nome: 'Antigo v3', nivel: 2 } }));
    const salvo = new StorageService(null, CHAVE_SAVE_PADRAO, storageMock).carregar();
    expect(salvo.jogador.nome).toBe('Antigo v3');
    expect(salvo.jogador.rotaId).toBe('pirate');
    expect(salvo.jogador.habilidades).toEqual([]);
    expect(salvo.jogador.haki).toEqual([]);
    expect(salvo.jogador.akumaNoMi).toBeNull();
  });

  it('grava em v5 sem apagar o save antigo e prefere o save novo ao carregar', () => {
    const antigo = envelopeV4({ nome: 'Antigo', nivel: 1 });
    storageMock.setItem('lendas_novo_mundo_save_v4', antigo);
    const service = new StorageService(null, CHAVE_SAVE_PADRAO, storageMock);

    service.salvar({
      jogador: {
        nome: 'Novo', rotaId: 'pirate', faccao: 'pirata', nivel: 5, xp: 33,
        atributos: { forca: 14 }, habilidades: [{ id: 'golpe_reforcado' }], akumaNoMi: null, haki: []
      }
    });

    expect(storageMock.getItem('lendas_novo_mundo_save_v4')).toBe(antigo);
    const envelope = JSON.parse(storageMock.getItem(CHAVE_SAVE_PADRAO));
    expect(envelope.versao).toBe(5);

    const carregado = service.carregar();
    expect(carregado.versaoMigradaDe).toBe(5);
    expect(carregado.jogador).toMatchObject({
      nome: 'Novo', rotaId: 'pirate', nivel: 5, xp: 33, atributos: { forca: 14 }
    });
    expect(carregado.jogador.habilidades).toEqual([{ id: 'golpe_reforcado' }]);
    expect(carregado.jogador.poderes.akumaNoMi.adquirida).toBe(false);
  });

  it('remover apaga a chave nova e as legadas', () => {
    storageMock.setItem('lendas_novo_mundo_save_v4', envelopeV4({ nome: 'A' }));
    const service = new StorageService(null, CHAVE_SAVE_PADRAO, storageMock);
    service.salvar({ jogador: { nome: 'B' } });
    service.remover();
    expect(service.existeSave()).toBe(false);
  });
});
