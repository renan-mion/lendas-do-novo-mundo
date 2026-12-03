import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { CharacterCreationService } from '../src/systems/character/CharacterCreationService.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { AbilityManager } from '../src/systems/abilities/AbilityManager.js';
import { AkumaNoMiSystem } from '../src/systems/fruits/AkumaNoMiSystem.js';
import { HakiManager } from '../src/systems/haki/HakiManager.js';
import { EVENTOS_HAKI } from '../src/systems/haki/HakiEvents.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { StorageService } from '../src/services/persistence/StorageService.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Etapa 15 — Sistema de Haki, Treinamento e Despertar do Haki do Rei', () => {
  let catalogos;
  let bus;
  let abilityManager;
  let hakiManager;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    bus = new EventBus();
    abilityManager = new AbilityManager(catalogos, bus);
    hakiManager = new HakiManager({ bus });
    hakiManager.vincularAbilityManager(abilityManager);
  });

  function criarJogador(opcoes = {}) {
    const creator = new CharacterCreationService(catalogos, null, abilityManager);
    const attrs = creator.criarAtributosBase();
    attrs.carisma = opcoes.carisma ?? 13;
    attrs.forca = opcoes.forca ?? 13;
    attrs.sabedoria = opcoes.sabedoria ?? 12;

    const ficha = creator.construirFichaPersonagem({
      nome: opcoes.nome || 'Monkey D. Rael',
      racaId: opcoes.racaId || 'humano',
      classeId: opcoes.classeId || 'brigao',
      atributosBase: attrs,
      pontosRestantes: 0
    });

    const service = new PlayerStateService(bus);
    service.definirAbilityManager(abilityManager);
    service.definirHakiManager(hakiManager);
    service.definirEstado(ficha);
    return service;
  }

  it('1. Ausência inicial de Haki e impossibilidade de obter Haki apenas subindo de nível comum', () => {
    const playerService = criarJogador();
    const jogador = playerService.obterEstado();

    expect(jogador.haki).toEqual([]);
    expect(jogador.poderes.haki.tipos).toEqual([]);
    expect(hakiManager.possuiHaki(jogador)).toBe(false);

    // Subir para nível 3 não concede Observação nem Armamento automaticamente
    playerService.concederXp(100, { rng: () => 0.99 });
    playerService.concederXp(200, { rng: () => 0.99 });
    expect(jogador.nivel).toBe(3);
    expect(jogador.haki).toEqual([]);

    // Desbloqueio direto sem treinamento deve ser recusado pelo HakiValidator
    const direto = hakiManager.unlockResolver.desbloquear(jogador, 'haki_armamento', {
      viaTreinamento: false
    });
    expect(direto.ok).toBe(false);
    expect(direto.motivo).toMatch(/treinamento/i);
  });

  it('2. Treinamento de Haki da Observação e Armamento exige nível, Berries, Energia e treinador', () => {
    const playerService = criarJogador();
    const jogador = playerService.obterEstado();

    // Nível 1 não atende requisito mínimo (Nível 2)
    const falhaNivel = hakiManager.treinar(jogador, 'treino_obs_despertar', {
      localId: 'poi_dojo_foosha'
    });
    expect(falhaNivel.ok).toBe(false);
    expect(falhaNivel.motivo).toMatch(/Nível 2/);

    // Sobe para Nível 2
    playerService.concederXp(100, { rng: () => 0.99 });
    expect(jogador.nivel).toBe(2);

    // Sem Berries suficientes falha
    jogador.berries = 100;
    const falhaBerries = hakiManager.treinar(jogador, 'treino_obs_despertar', {
      localId: 'poi_dojo_foosha'
    });
    expect(falhaBerries.ok).toBe(false);
    expect(falhaBerries.motivo).toMatch(/Berries/i);

    // Com Berries e Energia adequados, desperta Haki da Observação
    jogador.berries = 2500;
    const treinoObs = hakiManager.treinar(jogador, 'treino_obs_despertar', {
      localId: 'poi_dojo_foosha'
    });
    expect(treinoObs.ok).toBe(true);
    expect(hakiManager.possuiHaki(jogador, 'haki_observacao')).toBe(true);
    expect(jogador.berries).toBe(1700);
    expect(jogador.habilidades.some((h) => h.id === 'kenbun_leitura_presenca')).toBe(true);
    expect(hakiManager.trainingService.historicoTreinos).toHaveLength(1);
  });

  it('3. Evolução gradual e regras distintas entre Observação, Armamento e Rei', () => {
    const playerService = criarJogador();
    const jogador = playerService.obterEstado();
    jogador.nivel = 4;
    jogador.berries = 10000;
    jogador.energiaMax = 120;
    jogador.energiaAtual = 120;

    // Treina Observação e evolui para Nível de Domínio 2
    expect(hakiManager.treinar(jogador, 'treino_obs_despertar', { localId: 'poi_dojo_foosha' }).ok).toBe(true);
    expect(hakiManager.treinar(jogador, 'treino_obs_aperfeicoamento', { localId: 'poi_dojo_foosha' }).ok).toBe(true);
    expect(hakiManager.treinar(jogador, 'treino_obs_aperfeicoamento', { localId: 'poi_dojo_foosha' }).ok).toBe(true);

    const obs = hakiManager.obterHakiJogador(jogador, 'haki_observacao');
    expect(obs.nivelDominio).toBe(2);

    // Treina Armamento e evolui para Nível de Domínio 2
    expect(hakiManager.treinar(jogador, 'treino_arm_despertar', { localId: 'poi_dojo_foosha' }).ok).toBe(true);
    expect(hakiManager.treinar(jogador, 'treino_arm_aperfeicoamento', { localId: 'poi_dojo_foosha' }).ok).toBe(true);
    expect(hakiManager.treinar(jogador, 'treino_arm_aperfeicoamento', { localId: 'poi_dojo_foosha' }).ok).toBe(true);

    const arm = hakiManager.obterHakiJogador(jogador, 'haki_armamento');
    expect(arm.nivelDominio).toBe(2);

    const mods = hakiManager.calcularModificadoresCombate(jogador);
    expect(mods.possuiObservacao).toBe(true);
    expect(mods.raioPercepcao).toBe(5);
    expect(mods.bonusPrecisao).toBe(2);
    expect(mods.possuiArmamento).toBe(true);
    expect(mods.bonusDanoFisico).toBe(6);
    expect(mods.bonusDefesa).toBe(2);
    expect(mods.anulaIntangibilidadeLogia).toBe(true);
  });

  it('4. Elegibilidade, crescimento progressivo da probabilidade por nível e limite máximo do Haki do Rei', () => {
    const jogador = criarJogador({ carisma: 13 }).obterEstado();

    // Abaixo do nível 5: chance 0 e inelegível
    jogador.nivel = 4;
    expect(hakiManager.kingAwakeningManager.calcularChanceAtual(jogador)).toBe(0);
    expect(hakiManager.avaliarDespertarHakiDoRei(jogador, { rng: () => 0.001 }).tentada).toBe(false);

    // Nível 5: chance inicial = 0.03 (3%)
    jogador.nivel = 5;
    const c5 = hakiManager.kingAwakeningManager.calcularChanceAtual(jogador);
    expect(c5).toBeCloseTo(0.03, 5);

    // Nível 6: cresce para 0.055 (5.5%)
    jogador.nivel = 6;
    const c6 = hakiManager.kingAwakeningManager.calcularChanceAtual(jogador);
    expect(c6).toBeGreaterThan(c5);
    expect(c6).toBeCloseTo(0.055, 5);

    // Nível 10: cresce ainda mais (0.03 + 5*0.025 + 0.02 = 0.175)
    jogador.nivel = 10;
    const c10 = hakiManager.kingAwakeningManager.calcularChanceAtual(jogador);
    expect(c10).toBeGreaterThan(c6);

    // Nível 50: respeita o teto máximo configurado (0.45 = 45%, nunca garantia absoluta)
    jogador.nivel = 50;
    const c50 = hakiManager.kingAwakeningManager.calcularChanceAtual(jogador);
    expect(c50).toBe(0.45);
    expect(c50).toBeLessThan(1);
  });

  it('5. Proteção contra repetição por reload e despertar único com evento de apresentação', () => {
    const despertadoSpy = vi.fn();
    const apresentacaoSpy = vi.fn();
    bus.on(EVENTOS_HAKI.HAKI_REI_DESPERTADO, despertadoSpy);
    bus.on(EVENTOS_HAKI.HAKI_REI_APRESENTACAO, apresentacaoSpy);

    const jogador = criarJogador({ carisma: 14 }).obterEstado();
    jogador.nivel = 5;

    // 1ª tentativa no nível 5 falha (rolagem 0.80 >= 0.03)
    const t1 = hakiManager.avaliarDespertarHakiDoRei(jogador, {
      gatilho: 'subida_nivel',
      rng: () => 0.8
    });
    expect(t1.tentada).toBe(true);
    expect(t1.despertou).toBe(false);

    // Tentar repetir o mesmo nível/gatilho (ex.: recarregando ou forçando nova avaliação) é bloqueado
    const t1Repetida = hakiManager.avaliarDespertarHakiDoRei(jogador, {
      gatilho: 'subida_nivel',
      rng: () => 0.0001
    });
    expect(t1Repetida.tentada).toBe(false);
    expect(t1Repetida.tentativaJaRealizada).toBe(true);

    // Avança para o nível 6 e desperta com rolagem baixa (0.01 < 0.055)
    jogador.nivel = 6;
    const t2 = hakiManager.avaliarDespertarHakiDoRei(jogador, {
      gatilho: 'subida_nivel',
      rng: () => 0.01
    });
    expect(t2.tentada).toBe(true);
    expect(t2.despertou).toBe(true);
    expect(hakiManager.possuiHaki(jogador, 'haki_rei')).toBe(true);
    expect(jogador.habilidades.some((h) => h.id === 'haoshoku_pulso_conquistador')).toBe(true);
    expect(despertadoSpy).toHaveBeenCalledTimes(1);
    expect(apresentacaoSpy).toHaveBeenCalledTimes(1);
    expect(apresentacaoSpy.mock.calls[0][0].efeitoVisual).toBe('onda_choque_haoshoku');

    // Após despertar, nunca pode despertar uma segunda vez
    jogador.nivel = 7;
    const t3 = hakiManager.avaliarDespertarHakiDoRei(jogador, {
      gatilho: 'subida_nivel',
      rng: () => 0.0001
    });
    expect(t3.tentada).toBe(false);
    expect(jogador.haki.filter((h) => h.id === 'haki_rei')).toHaveLength(1);
  });

  it('6. Combate tático: Armamento anula Logia, Observação esquiva e Haki do Rei nocauteia fracos', () => {
    const jogador = criarJogador({ carisma: 14 }).obterEstado();
    jogador.nivel = 6;
    hakiManager.despertarPorTreinamento(jogador, 'haki_armamento');
    hakiManager.despertarPorTreinamento(jogador, 'haki_observacao');
    hakiManager.avaliarDespertarHakiDoRei(jogador, { rng: () => 0.01 });

    const engine = new TacticalCombatEngine(10, 10);
    engine.abilitySystem.hakiManager = hakiManager;

    const inimigos = [
      {
        id: 'inimigo_logia',
        nome: 'Oficial Logia',
        lado: 'inimigo',
        nivel: 6,
        x: 3,
        y: 5,
        hpAtual: 40,
        hpMax: 40,
        defesa: 12,
        movimentoMax: 5,
        movimentoRestante: 5,
        acaoDisponivel: true,
        usuarioAkuma: true,
        akumaNoMi: { id: 'moku_moku', categoria: 'Logia' },
        danoBase: 7,
        status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
      },
      {
        id: 'inimigo_fraco',
        nome: 'Recruta Comum',
        lado: 'inimigo',
        nivel: 1,
        x: 2,
        y: 4,
        hpAtual: 15,
        hpMax: 15,
        defesa: 9,
        movimentoMax: 5,
        movimentoRestante: 5,
        acaoDisponivel: true,
        usuarioAkuma: false,
        danoBase: 4,
        status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
      }
    ];

    engine.iniciarBatalha(jogador, 'patrulha_marinha', () => 0.5, inimigos);
    const uJog = engine.obterJogador();

    // Usa Haki do Rei: recruta fraco (nv 1 vs nv 6) desmaia instantaneamente; Oficial Logia fica intimidado e atordoado
    const pulsoRei = uJog.habilidades.find((h) => h.id === 'haoshoku_pulso_conquistador');
    engine.selecionarAcao('poder', pulsoRei);
    const resRei = engine.executarJogadaCelula(uJog.x, uJog.y);
    expect(resRei.executada).toBe(true);
    expect(engine.unidades.find((u) => u.id === 'inimigo_fraco').hpAtual).toBe(0);
    const logia = engine.unidades.find((u) => u.id === 'inimigo_logia');
    expect(logia.status.atordoado).toBe(true);
    expect(logia.status.intimidado).toBe(true);

    // Próximo turno: jogador usa Revestimento Koka (Armamento) contra o usuário de Logia e causa dano real
    uJog.acaoDisponivel = true;
    const koka = uJog.habilidades.find((h) => h.id === 'buso_revestimento_koka');
    const hpLogiaAntes = logia.hpAtual;
    engine.selecionarAcao('poder', koka);
    const resKoka = engine.executarJogadaCelula(logia.x, logia.y);
    expect(resKoka.executada).toBe(true);
    expect(logia.hpAtual).toBeLessThan(hpLogiaAntes);
  });

  it('7. Independência entre Haki e Akuma no Mi e persistência completa (save/load)', () => {
    const mapStorage = new Map();
    const storageMock = {
      getItem: (k) => (mapStorage.has(k) ? mapStorage.get(k) : null),
      setItem: (k, v) => mapStorage.set(k, String(v)),
      removeItem: (k) => mapStorage.delete(k)
    };
    const storage = new StorageService(bus, 'save_haki_test', storageMock);

    const playerService = criarJogador({ carisma: 14 });
    const jogador = playerService.obterEstado();
    jogador.nivel = 6;
    jogador.berries = 5000;

    // Jogador tem Haki sem Akuma no Mi
    expect(hakiManager.treinar(jogador, 'treino_arm_despertar', { localId: 'poi_dojo_foosha' }).ok).toBe(true);
    expect(hakiManager.avaliarDespertarHakiDoRei(jogador, { rng: () => 0.01 }).despertou).toBe(true);
    expect(jogador.akumaNoMi).toBeNull();
    expect(jogador.podeNadar).toBe(true);

    // Depois consome Akuma no Mi sem perder o Haki já conquistado
    const akumaSys = new AkumaNoMiSystem();
    expect(abilityManager.concederAkumaNoMi(jogador, 'gomu_gomu', akumaSys).ok).toBe(true);
    expect(jogador.akumaNoMi.id).toBe('gomu_gomu');
    expect(hakiManager.possuiHaki(jogador, 'haki_armamento')).toBe(true);
    expect(hakiManager.possuiHaki(jogador, 'haki_rei')).toBe(true);

    // Salva campanha
    storage.salvar({
      cenaAtual: 'ExplorationScene',
      jogador,
      haki: hakiManager.serializar()
    });

    // Restaura em nova instância do HakiManager
    const salvo = storage.carregar();
    const hakiManagerRestaurado = new HakiManager({ bus });
    hakiManagerRestaurado.restaurar(salvo.haki, salvo.jogador);

    expect(salvo.jogador.haki).toHaveLength(2);
    expect(hakiManagerRestaurado.trainingService.historicoTreinos).toHaveLength(1);
    expect(hakiManagerRestaurado.kingAwakeningManager.estado.despertado).toBe(true);
    expect(hakiManagerRestaurado.kingAwakeningManager.estado.tentativas).toHaveLength(1);
    expect(salvo.jogador.habilidades.some((h) => h.id === 'buso_revestimento_koka')).toBe(true);
    expect(salvo.jogador.habilidades.some((h) => h.id === 'haoshoku_pulso_conquistador')).toBe(true);
  });
});
