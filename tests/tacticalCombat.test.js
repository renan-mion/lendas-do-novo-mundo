import { describe, it, expect } from 'vitest';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { TERRENOS_COMBATE } from '../src/systems/combat/CombatBoard.js';
import poderesDados from '../src/data/abilities/poderes.json';

function criarJogadorTeste(extras = {}) {
  return {
    nome: 'Monkey D. Rael',
    faccao: 'pirata',
    hpAtual: 30,
    hpMax: 30,
    energiaAtual: 60,
    energiaMax: 60,
    defesa: 12,
    movimento: 6,
    atributos: { forca: 14, destreza: 12, constituicao: 12 },
    raca: { id: 'humano', nome: 'Humano' },
    akumaNoMi: null,
    haki: [...poderesDados.haki],
    habilidades: [],
    aparencia: {},
    ...extras
  };
}

describe('Motor de Combate Tático em Grid (Parte B)', () => {
  it('deve movimentar unidades respeitando alcance, obstáculos e restrição de água para Akuma no Mi', () => {
    const gomu = poderesDados.akuma_no_mi.find((f) => f.id === 'gomu_gomu');
    const engine = new TacticalCombatEngine(10, 10);
    engine.iniciarBatalha(criarJogadorTeste({ akumaNoMi: gomu }), 'abordagem_naval', () => 0.5);

    const jogador = engine.obterJogador();
    expect(jogador.x).toBe(2);
    expect(jogador.y).toBe(5);

    // Borda (0, 5) é água na abordagem naval; usuário de Akuma não pode entrar voluntariamente
    const validas = engine.calcularCelulasValidas();
    expect(validas.some((c) => c.x === 0 && c.y === 5)).toBe(false);

    // Move para (4, 5) — distância 2
    const res = engine.executarJogadaCelula(4, 5);
    expect(res.executada).toBe(true);
    expect(jogador.x).toBe(4);
    expect(jogador.movimentoRestante).toBe(4);
  });

  it('deve executar knockback e afogar instantaneamente inimigo com Akuma no Mi jogado na água', () => {
    const gomu = poderesDados.akuma_no_mi.find((f) => f.id === 'gomu_gomu');
    const engine = new TacticalCombatEngine(10, 10);
    engine.iniciarBatalha(criarJogadorTeste({ akumaNoMi: gomu }), 'abordagem_naval', () => 0.5);

    const jogador = engine.obterJogador();
    const chefe = engine.unidades.find((u) => u.id === 'inimigo_chefe');

    // Posiciona jogador em (5, 4) e chefe naval (usuário de Akuma) em (6, 4)
    // Empurrão de 3 casas joga o chefe para (7,4) -> (8,4) -> (9,4 Água!)
    jogador.x = 5;
    jogador.y = 4;
    chefe.x = 6;
    chefe.y = 4;
    expect(chefe.usuarioAkuma).toBe(true);

    engine.selecionarAcao('poder', gomu);
    const res = engine.executarJogadaCelula(6, 4);

    expect(res.executada).toBe(true);
    expect(chefe.x).toBe(9);
    expect(chefe.hpAtual).toBe(0);
    expect(res.logs.some((l) => l.includes('MALDIÇÃO DO MAR'))).toBe(true);
  });

  it('deve alterar o terreno com Hie Hie no Mi e ativar transformação Zoan com cura da Fênix', () => {
    const hie = poderesDados.akuma_no_mi.find((f) => f.id === 'hie_hie');
    const fenix = poderesDados.akuma_no_mi.find((f) => f.id === 'tori_tori_fenix');
    const engine = new TacticalCombatEngine(10, 10);

    engine.iniciarBatalha(criarJogadorTeste({ akumaNoMi: hie, hpAtual: 15 }), 'patrulha_marinha', () => 0.5);
    engine.selecionarAcao('poder', hie);
    engine.executarJogadaCelula(4, 5);
    expect(engine.board.obterTerreno(4, 5)).toBe(TERRENOS_COMBATE.GELO);

    // Testa transformação Zoan Mítica Fênix
    const jogador = engine.obterJogador();
    jogador.acaoDisponivel = true;
    engine.selecionarAcao('poder', fenix);
    engine.executarJogadaCelula(jogador.x, jogador.y);
    expect(jogador.modoZoan).toBe(true);
    expect(jogador.hpAtual).toBe(30);
  });

  it('deve processar turno inimigo com Haki da Observação, Haki do Armamento e encerrar batalha com vitória', () => {
    const engine = new TacticalCombatEngine(10, 10);
    engine.iniciarBatalha(criarJogadorTeste(), 'patrulha_marinha', () => 0.5);

    const jogador = engine.obterJogador();
    const obs = poderesDados.haki.find((h) => h.id === 'haki_observacao');

    // Ativa Haki da Observação
    engine.selecionarAcao('poder', obs);
    engine.executarJogadaCelula(jogador.x, jogador.y);
    expect(jogador.status.esquivaGarantida).toBe(true);

    // Mantém apenas o soldado adjacente para isolar o teste da esquiva única do Haki da Observação
    const chefe = engine.unidades.find((u) => u.id === 'inimigo_chefe');
    chefe.hpAtual = 0;
    const soldado = engine.unidades.find((u) => u.id === 'inimigo_soldado_1');
    soldado.x = jogador.x + 1;
    soldado.y = jogador.y;
    const hpAntes = jogador.hpAtual;

    const turnoInimigo = engine.processarTurnoInimigos();
    expect(jogador.hpAtual).toBe(hpAntes);
    expect(jogador.status.esquivaGarantida).toBe(false);
    expect(turnoInimigo.resultado.encerrada).toBe(false);

    // Derrota todos os inimigos e valida condição de vitória
    engine.unidades.filter((u) => u.lado === 'inimigo').forEach((u) => {
      u.hpAtual = 0;
    });
    const fimVitoria = engine.avaliarResultadoBatalha();
    expect(fimVitoria.encerrada).toBe(true);
    expect(fimVitoria.vitoria).toBe(true);
    expect(fimVitoria.xpGanho).toBe(80);
  });
});
