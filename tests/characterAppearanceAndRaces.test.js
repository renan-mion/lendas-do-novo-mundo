import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppearanceManager } from '../src/entities/character/appearance/AppearanceManager.js';
import { CharacterAppearancePreviewRenderer } from '../src/rendering/animation/CharacterAppearancePreviewRenderer.js';
import { ORDEM_CAMADAS_PERSONAGEM } from '../src/entities/character/appearance/CharacterLayerComposer.js';
import { CharacterCreationService } from '../src/systems/character/CharacterCreationService.js';
import { CharacterCreationScreenController } from '../src/ui/screens/CharacterCreationScreenController.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { RouteManager } from '../src/systems/progression/RouteManager.js';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { StorageService, CHAVE_SAVE_PADRAO } from '../src/services/persistence/StorageService.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Etapa 12 — Personalização Avançada de Personagens e Raças', () => {
  let catalogos;
  let appearanceManager;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    appearanceManager = new AppearanceManager();
  });

  it('deve fornecer opções visuais, características corporais e cores de pele exclusivas por raça', () => {
    const coresHumano = appearanceManager.raceResolver.listarCoresPelePermitidas('humano').map((c) => c.id);
    const coresHomemPeixe = appearanceManager.raceResolver.listarCoresPelePermitidas('homem_peixe').map((c) => c.id);
    const coresMink = appearanceManager.raceResolver.listarCoresPelePermitidas('mink').map((c) => c.id);

    expect(coresHumano).toContain('pele_clara_pessego');
    expect(coresHumano).not.toContain('pele_azul_marinho');
    expect(coresHomemPeixe).toContain('pele_azul_marinho');
    expect(coresHomemPeixe).not.toContain('pele_clara_pessego');
    expect(coresMink).toContain('pelagem_laranja_tigre');

    const defCeu = appearanceManager.raceResolver.obterDefinicaoRacial('habitante_do_ceu');
    expect(defCeu.elementosRaciais[0].id).toBe('asas_celestiais');
  });

  it('deve bloquear combinações incompatíveis de cor de pele, cabelo e vestuário', () => {
    // Cor de pele exclusiva de Homem-Peixe aplicada a Humano deve falhar
    expect(() =>
      appearanceManager.construirAparencia('humano', { corPeleId: 'pele_azul_marinho' }, true)
    ).toThrow(/não é permitida/);

    // Saia Corsária não é compatível com Homem-Peixe ou Ciborgue na definição configurada
    expect(() =>
      appearanceManager.construirAparencia(
        'homem_peixe',
        {
          corPeleId: 'pele_azul_marinho',
          vestuario: { bottom: { id: 'bottom_saia_corsaria', cor: '#991b1b' } }
        },
        true
      )
    ).toThrow(/não é compatível/);

    // Topete de aço do Ciborgue conflita com Chapéu de Palha
    expect(() =>
      appearanceManager.construirAparencia(
        'ciborgue',
        {
          corPeleId: 'pele_bronzeada',
          cabeloId: 'cabelo_topete_aco',
          vestuario: { accessory: { id: 'acc_chapeu_palha', cor: '#facc15' } }
        },
        true
      )
    ).toThrow(/conflita/);
  });

  it('deve compor camadas reutilizáveis em ordem correta e sincronizar quadros de animação (caminhada, ataque, dano)', () => {
    const apMink = appearanceManager.construirAparencia('mink', {
      corPeleId: 'pelagem_dourada_leao',
      cabeloId: 'juba_mink',
      vestuario: {
        top: { id: 'top_casaco_capitao', cor: '#7f1d1d' },
        bottom: { id: 'bottom_calca_aventureiro', cor: '#1e293b' },
        footwear: { id: 'footwear_botas_couro', cor: '#451a03' },
        accessory: { id: 'acc_bandana_pirata', cor: '#0f172a' }
      }
    });

    const plano = apMink.composicaoCamadas;
    const nomesCamadas = plano.camadas.map((c) => c.camada);
    expect(nomesCamadas).toEqual(ORDEM_CAMADAS_PERSONAGEM);

    // Sincroniza quadros de animação de caminhada, ataque e dano em todas as camadas
    for (const anim of ['walk', 'attack', 'hurt']) {
      const quadros = appearanceManager.layerComposer.sincronizarQuadroAnimacao(plano, {
        animacao: anim,
        direcao: 'direita',
        frameIndex: 2
      });
      expect(quadros.every((q) => q.animacao === anim && q.direcao === 'direita' && q.frameIndex === 2)).toBe(true);
    }

    // Renderiza pré-visualização no canvas usando o mesmo compositor
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 96;
    const previewRenderer = new CharacterAppearancePreviewRenderer(appearanceManager);
    const renderizado = previewRenderer.desenharNoCanvas(canvas, apMink, {
      animacao: 'walk',
      direcao: 'baixo',
      frameIndex: 1
    });
    expect(renderizado).toHaveLength(ORDEM_CAMADAS_PERSONAGEM.length);
  });

  it('deve atualizar a interface de criação de personagem conforme a raça selecionada', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));

    const bus = new EventBus();
    const app = {
      dataLoader: { cache: catalogos },
      routeManager: new RouteManager(bus),
      abilityManager: null,
      appearanceManager,
      playerService: new PlayerStateService(bus),
      shipService: { sincronizarComJogador: () => {} },
      bountyManager: { inicializarParaJogador: () => {} },
      reputationSystem: { inicializarParaFaccao: () => {} },
      questManager: { inicializarCampanha: () => {} },
      crewSystem: { definirEstado: () => {} },
      sceneManager: { irPara: () => {} }
    };

    const tela = new CharacterCreationScreenController(app, bus);
    tela.registrarEventos();
    tela.abrir();

    // Seleciona raça Homem-Peixe e verifica que apenas cores aquáticas aparecem no seletor de pele
    const selRaca = document.getElementById('criacao-raca');
    selRaca.value = 'homem_peixe';
    selRaca.dispatchEvent(new Event('change'));

    const opcoesPele = [...document.getElementById('criacao-cor-pele').options].map((o) => o.value);
    expect(opcoesPele).toContain('pele_azul_marinho');
    expect(opcoesPele).not.toContain('pele_clara_pessego');
    expect(document.getElementById('criacao-tracos-raciais').textContent).toContain('Guelras laterais');

    tela.confirmarCriacao();
    const jogador = app.playerService.obterEstado();
    expect(jogador.raca.id).toBe('homem_peixe');
    expect(jogador.aparencia.corPeleId).toBe('pele_azul_marinho');
    expect(jogador.aparencia.vestuario.top.id).toBe('side_top_adventurer');
  });

  it('deve persistir a aparência completa no save e manter compatibilidade com personagens antigos', () => {
    const creator = new CharacterCreationService(catalogos, null, null, appearanceManager);
    const ficha = creator.construirFichaPersonagem({
      nome: 'Zoro Mink',
      racaId: 'mink',
      classeId: 'guerreiro',
      aparencia: {
        corPeleId: 'pelagem_preta_pantera',
        cabeloId: 'juba_mink',
        corCabelo: '#15803d',
        vestuario: {
          top: { id: 'top_colete_marujo', cor: '#0f766e' },
          bottom: { id: 'bottom_bermuda_pirata', cor: '#0f172a' },
          footwear: { id: 'footwear_botas_couro', cor: '#334155' },
          accessory: { id: 'acc_bandana_pirata', cor: '#15803d' }
        }
      }
    });

    const mapaStorage = new Map();
    const storageMock = {
      getItem: (k) => (mapaStorage.has(k) ? mapaStorage.get(k) : null),
      setItem: (k, v) => mapaStorage.set(k, String(v)),
      removeItem: (k) => mapaStorage.delete(k)
    };
    const storage = new StorageService(new EventBus(), CHAVE_SAVE_PADRAO, storageMock);

    storage.salvar({ cenaAtual: 'ExplorationScene', jogador: ficha });
    const carregado = storage.carregar();

    expect(carregado.jogador.aparencia.corPeleId).toBe('pelagem_preta_pantera');
    expect(carregado.jogador.aparencia.vestuario.top.id).toBe('top_colete_marujo');
    // Não deve serializar objetos temporários de renderização no save
    expect(carregado.jogador.aparencia.composicaoCamadas).toBeUndefined();

    // Compatibilidade com personagem antigo (save v3/v4 sem vestuario estruturado)
    storageMock.setItem(
      'lendas_novo_mundo_save_v4',
      JSON.stringify({
        versao: 4,
        dados: {
          jogador: {
            nome: 'Pirata Legado',
            raca: { id: 'humano', nome: 'Humano' },
            aparencia: {
              corPele: '#e0ac69',
              corCabelo: '#0f172a',
              corRoupa: '#2563eb',
              corCalca: '#78350f',
              acessorio: 'chapeu_pirata'
            }
          }
        }
      })
    );
    storageMock.removeItem(CHAVE_SAVE_PADRAO);

    const legadoCarregado = storage.carregar();
    expect(legadoCarregado.jogador.aparencia.corPeleId).toBe('pele_bronzeada');
    expect(legadoCarregado.jogador.aparencia.vestuario.top.cor).toBe('#2563eb');
    expect(legadoCarregado.jogador.aparencia.vestuario.bottom.cor).toBe('#78350f');
  });
});
