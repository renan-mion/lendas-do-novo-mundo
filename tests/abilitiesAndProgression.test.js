import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { DataLoaderService } from '../src/services/configuration/DataLoaderService.js';
import { CharacterCreationService } from '../src/systems/character/CharacterCreationService.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { AbilityManager } from '../src/systems/abilities/AbilityManager.js';
import { AbilityRegistry } from '../src/systems/abilities/AbilityRegistry.js';
import { AbilityValidator } from '../src/systems/abilities/AbilityValidator.js';
import { AkumaNoMiSystem } from '../src/systems/fruits/AkumaNoMiSystem.js';
import { HakiSystem } from '../src/systems/haki/HakiSystem.js';
import { InventorySystem } from '../src/systems/inventory/InventorySystem.js';
import { EquipmentSystem } from '../src/systems/equipment/EquipmentSystem.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { EventBus } from '../src/core/EventBus.js';

describe('Habilidades e progressão sem poderes especiais (Etapa 9)', () => {
  let catalogos;
  let bus;
  let abilityManager;

  beforeAll(async () => {
    catalogos = await new DataLoaderService(new EventBus()).carregarTodos();
  });

  beforeEach(() => {
    bus = new EventBus();
    abilityManager = new AbilityManager(catalogos, bus);
  });

  const criarJogador = (racaId = 'homem_peixe', classeId = 'brigao') => {
    const ficha = new CharacterCreationService(catalogos, null, abilityManager).construirFichaPersonagem({
      nome: 'Rael',
      racaId,
      classeId
    });
    const playerService = new PlayerStateService(bus);
    playerService.definirAbilityManager(abilityManager);
    playerService.definirEstado(ficha);
    return playerService;
  };

  it('personagem recém-criado não tem Akuma no Mi, Haki nem habilidades de poder', () => {
    const jogador = criarJogador().obterEstado();
    expect(jogador.akumaNoMi).toBeNull();
    expect(jogador.haki).toEqual([]);
    expect(jogador.podeNadar).toBe(true);
    expect(jogador.poderes).toEqual({ akumaNoMi: { adquirida: false, frutaId: null }, haki: { tipos: [] } });
    expect(jogador.habilidades.length).toBeGreaterThan(0);
    expect(jogador.habilidades.some((h) => ['akuma_no_mi', 'haki'].includes(h.origem))).toBe(false);
    expect(jogador.habilidades.every((h) => h.requisitos === undefined)).toBe(true);
  });

  it('recusa Akuma no Mi ou Haki na criação', () => {
    const service = new CharacterCreationService(catalogos);
    expect(() => service.construirFichaPersonagem({ akumaId: 'mera_mera' })).toThrow(/durante a aventura/);
    expect(() => service.construirFichaPersonagem({ hakiId: 'haki_armamento' })).toThrow(/durante a aventura/);
  });

  it('evolui por XP e nível ganhando habilidades convencionais pela classe', () => {
    const service = criarJogador('homem_peixe', 'brigao');
    const jogador = service.obterEstado();
    expect(jogador.habilidades.some((h) => h.id === 'golpe_reforcado')).toBe(false);

    service.concederXp(100); // nível 2
    expect(jogador.nivel).toBe(2);
    expect(jogador.habilidades.some((h) => h.id === 'golpe_reforcado')).toBe(true);

    service.concederXp(200); // nível 3
    service.concederXp(300); // nível 4
    expect(jogador.nivel).toBe(4);
    expect(jogador.habilidades.some((h) => h.id === 'arremesso_improvisado')).toBe(true);
    expect(jogador.habilidades.some((h) => h.id === 'investida_selvagem')).toBe(true);
    // habilidade de outra classe não é concedida
    expect(jogador.habilidades.some((h) => h.id === 'tiro_de_cobertura')).toBe(false);
    expect(jogador.akumaNoMi).toBeNull();
    expect(jogador.haki).toEqual([]);
  });

  it('mantém pontos de atributo, especialização e equipamentos funcionando sem poderes', () => {
    const service = criarJogador('humano', 'guerreiro');
    const jogador = service.obterEstado();
    service.concederXp(400);
    expect(jogador.nivel).toBeGreaterThanOrEqual(3);
    expect(jogador.pontosAtributoLivres).toBeGreaterThan(0);

    const forcaAntes = jogador.atributos.forca;
    expect(service.progression.investirPontoAtributo(jogador, 'forca')).toBe(true);
    expect(jogador.atributos.forca).toBe(forcaAntes + 1);
    expect(service.progression.escolherEspecializacao(jogador, 'mestre_combate')).toBe(true);

    const inventario = new InventorySystem(catalogos.itens, bus);
    const equipamentos = new EquipmentSystem(inventario, bus);
    inventario.adicionarItem(jogador, 'espada_cutelo', 1);
    expect(equipamentos.equipar(jogador, 'espada_cutelo').ok).toBe(true);
  });

  it('inicia combate tático sem Akuma no Mi, com habilidades convencionais utilizáveis', () => {
    const service = criarJogador('homem_peixe', 'brigao');
    service.concederXp(100);
    const motor = new TacticalCombatEngine(10, 10);
    motor.iniciarBatalha(service.obterEstado(), 'patrulha_marinha', () => 0.5);
    const unidade = motor.obterJogador();
    expect(unidade.usuarioAkuma).toBe(false);
    expect(unidade.habilidades.some((h) => h.id === 'golpe_reforcado')).toBe(true);
  });

  it('valida requisitos de desbloqueio com mensagens claras', () => {
    const jogador = criarJogador('homem_peixe', 'atirador').obterEstado();
    expect(abilityManager.desbloquear(jogador, 'golpe_reforcado').motivo).toMatch(/Nível 2/);
    expect(abilityManager.desbloquear(jogador, 'inexistente').ok).toBe(false);

    jogador.nivel = 4;
    expect(abilityManager.desbloquear(jogador, 'investida_selvagem').motivo).toMatch(/classe/);
    expect(abilityManager.desbloquear(jogador, 'tiro_de_cobertura').ok).toBe(true);
    expect(abilityManager.desbloquear(jogador, 'tiro_de_cobertura').motivo).toMatch(/já foi aprendida/);
  });

  it('rejeita definições de habilidade inválidas', () => {
    const registry = new AbilityRegistry(new AbilityValidator());
    expect(() => registry.registrar({ id: 'x' })).toThrow();
    expect(() => registry.registrar({ id: 'y', nome: 'Y', tipo: 'ativa', origem: 'convencional' })).toThrow(/custo_energia/);
    expect(registry.registrar({ id: 'ok', nome: 'Ok', tipo: 'passiva', origem: 'convencional' })).toBe(true);
    expect(registry.registrar({ id: 'ok', nome: 'Ok', tipo: 'passiva', origem: 'convencional' })).toBe(false);
  });

  it('exige o poder correspondente para habilidades de Akuma no Mi e Haki (preparo para o futuro)', () => {
    const jogador = criarJogador().obterEstado();
    abilityManager.registry.registrar({
      id: 'tecnica_de_fruta_teste', nome: 'Técnica de Fruta', tipo: 'ativa', origem: 'akuma_no_mi',
      custo_energia: 10, alcance: 3, requisitos: {}
    });
    abilityManager.registry.registrar({
      id: 'tecnica_de_haki_teste', nome: 'Técnica de Haki', tipo: 'ativa', origem: 'haki',
      custo_energia: 10, alcance: 1, requisitos: { hakiId: 'haki_armamento' }
    });

    expect(abilityManager.desbloquear(jogador, 'tecnica_de_fruta_teste').motivo).toMatch(/Akuma no Mi/);
    expect(abilityManager.desbloquear(jogador, 'tecnica_de_haki_teste').motivo).toMatch(/Haki/);

    expect(abilityManager.concederAkumaNoMi(jogador, 'mera_mera', new AkumaNoMiSystem()).ok).toBe(true);
    expect(abilityManager.despertarHaki(jogador, 'haki_armamento', new HakiSystem(catalogos.poderes.haki)).ok).toBe(true);
    expect(abilityManager.desbloquear(jogador, 'tecnica_de_fruta_teste').ok).toBe(true);
    expect(abilityManager.desbloquear(jogador, 'tecnica_de_haki_teste').ok).toBe(true);
  });

  it('registra aquisição de poderes sem quebrar as regras dos sistemas existentes', () => {
    const jogador = criarJogador().obterEstado();
    const akuma = new AkumaNoMiSystem();
    expect(abilityManager.concederAkumaNoMi(jogador, 'mera_mera', akuma).ok).toBe(true);
    expect(jogador.poderes.akumaNoMi).toEqual({ adquirida: true, frutaId: 'mera_mera' });
    expect(jogador.podeNadar).toBe(false);
    // comer uma segunda fruta continua sendo fatal/recusado
    expect(abilityManager.concederAkumaNoMi(jogador, 'hie_hie', akuma).ok).toBe(false);
    expect(jogador.poderes.akumaNoMi.frutaId).toBe('mera_mera');

    const haki = new HakiSystem(catalogos.poderes.haki);
    expect(abilityManager.despertarHaki(jogador, 'haki_armamento', haki).ok).toBe(true);
    expect(jogador.poderes.haki.tipos).toEqual(['haki_armamento']);
    expect(abilityManager.despertarHaki(jogador, 'haki_armamento', haki).ok).toBe(false);
  });
});
