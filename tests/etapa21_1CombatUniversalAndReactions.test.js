import { describe, it, expect } from 'vitest';
import { UniversalFeaturesService } from '../src/systems/combat/UniversalFeaturesService.js';
import {
  SpecialReactionsManager,
  TIPOS_REACAO_ESPECIAL,
  POSTURAS_REACAO
} from '../src/systems/combat/SpecialReactionsManager.js';
import { TacticalCombatEngine } from '../src/systems/combat/TacticalCombatEngine.js';
import { PlayerStateService } from '../src/systems/character/PlayerStateService.js';
import { BossFactory } from '../src/systems/bosses/BossFactory.js';

describe('Etapa 1 - Universal Features e Special Reactions (D&DF Expanded Handbook)', () => {
  it('gerencia Pontos de Sonho, Surto de Cura e Não Abandonarei Meus Sonhos', () => {
    const uf = new UniversalFeaturesService();
    const unidade = uf.inicializarUnidadeCombate(
      {
        nome: 'Rael',
        nivel: 4,
        hpAtual: 10,
        hpMax: 40,
        classe: { id: 'brigao' },
        atributos: { forca: 14, constituicao: 14 }
      },
      { nivel: 4, pontosSonho: 4, surtoCuraDisponivel: true }
    );

    // 1. Surto de Cura (nível 4 => 2 dados de vida d12 + mod CON +2)
    const cura = uf.executarSurtoCura(unidade, () => 0.5); // rola 7 em cada d12 => (7+2)*2 = 18
    expect(cura.sucesso).toBe(true);
    expect(cura.dadosGastos).toBe(2);
    expect(cura.curaReal).toBe(18);
    expect(unidade.hpAtual).toBe(28);
    expect(uf.executarSurtoCura(unidade).sucesso).toBe(false); // 1x por descanso

    // 2. Ponto de Sonho (+1d6 no golpe)
    const ativ = uf.alternarPontoSonho(unidade);
    expect(ativ.ativo).toBe(true);
    const cons = uf.consumirPontoSonhoEmRolagem(unidade, () => 0.99); // rola 6
    expect(cons.aplicado).toBe(true);
    expect(cons.bonus).toBe(6);
    expect(unidade.pontosSonho).toBe(3);

    // 3. Não Abandonarei Meus Sonhos (falha no d20 => converte com Ponto de Sonho)
    unidade.hpAtual = 0;
    const falha = uf.tentarNaoAbandonarSonhos(unidade, () => 0.2); // rola 5 (< 12)
    expect(falha.sucesso).toBe(false);
    expect(falha.podeConverterComSonho).toBe(true);

    const conversao = uf.usarPontoSonhoEmTesteMorte(unidade);
    expect(conversao.sucesso).toBe(true);
    expect(unidade.hpAtual).toBe(1);
    expect(unidade.pontosSonho).toBe(2);
  });

  it('reseta Pontos de Sonho para o novo nível ao subir de nível em PlayerStateService', () => {
    const ps = new PlayerStateService();
    const estado = ps.obterEstado();
    estado.pontosSonho = 0;
    estado.surtoCuraDisponivel = false;
    estado.reacoesEspeciaisUsos = { aparar_golpe: 2 };

    const subiu = ps.concederXp(500);
    expect(subiu).toBe(true);
    expect(estado.pontosSonho).toBe(estado.nivel);
    expect(estado.surtoCuraDisponivel).toBe(true);
    expect(estado.reacoesEspeciaisUsos).toEqual({});
  });

  it('executa as 5 Special Reactions respeitando limite de 2/rodada e proficiência por descanso', () => {
    const boardMock = { largura: 10, altura: 10, celulaCaminhavel: () => true };
    const sr = new SpecialReactionsManager(boardMock);
    const jogador = sr.inicializarUnidadeJogador(
      {
        id: 'jogador',
        nome: 'Zoro',
        nivel: 3, // prof = +2
        x: 5,
        y: 5,
        hpAtual: 30,
        hpMax: 30,
        movimentoMax: 6,
        atributos: { forca: 14, destreza: 16 },
        equipamentos: { arma: { nome: 'Katana', bonus: { dano: 2 } }, escudo: { nome: 'Escudo de Ferro', ehEscudo: true } },
        status: {}
      },
      { posturaReacao: TIPOS_REACAO_ESPECIAL.APARAR_GOLPE }
    );
    const inimigo = { id: 'e1', nome: 'Pirata', x: 5, y: 6, hpAtual: 20, hpMax: 20, danoBase: 8, status: {} };

    // Aparar Golpe (corpo a corpo)
    const rAparar = sr.processarReacaoJogador({
      jogador,
      atacante: inimigo,
      ataque: { esquivado: false },
      danoOriginal: 12,
      rng: () => 0.4 // d10 = 5 + nv 3 = 8 de redução => dano final 4
    });
    expect(rAparar.disparada).toBe(true);
    expect(rAparar.danoFinal).toBe(4);
    expect(jogador.reacoesRodadaRestantes).toBe(1);

    // Passo Relâmpago (2ª reação na rodada)
    jogador.posturaReacao = TIPOS_REACAO_ESPECIAL.PASSO_RELAMPAGO;
    const rPasso = sr.processarReacaoJogador({
      jogador,
      atacante: inimigo,
      ataque: { esquivado: false },
      danoOriginal: 10,
      rng: () => 0.9 // d20 = 19 + 3 + 2 = 24 >= CD => anula dano e afasta
    });
    expect(rPasso.disparada).toBe(true);
    expect(rPasso.danoFinal).toBe(0);
    expect(rPasso.novaPosicao).not.toBeNull();
    expect(jogador.reacoesRodadaRestantes).toBe(0);

    // 3ª tentativa na mesma rodada é bloqueada
    const rBloq = sr.processarReacaoJogador({
      jogador,
      atacante: inimigo,
      ataque: { esquivado: false },
      danoOriginal: 10,
      rng: () => 0.9
    });
    expect(rBloq.disparada).toBe(false);

    // Nova rodada: testa Golpe de Escudo e Contra-Ataque
    sr.reiniciarRodada([jogador]);
    jogador.x = 5;
    jogador.y = 5;
    jogador.posturaReacao = TIPOS_REACAO_ESPECIAL.GOLPE_ESCUDO;
    const rEscudo = sr.processarReacaoJogador({
      jogador,
      atacante: inimigo,
      ataque: { esquivado: false },
      danoOriginal: 6,
      rng: () => 0.5
    });
    expect(rEscudo.disparada).toBe(true);
    expect(inimigo.status.caido).toBe(true);
    expect(inimigo.status.atordoado).toBe(true);

    jogador.posturaReacao = TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE;
    const hpIniAntes = inimigo.hpAtual;
    const rContra = sr.processarReacaoJogador({
      jogador,
      atacante: inimigo,
      ataque: { esquivado: true },
      danoOriginal: 0,
      rng: () => 0.5
    });
    expect(rContra.disparada).toBe(true);
    expect(inimigo.hpAtual).toBeLessThan(hpIniAntes);
  });

  it('integra Boss Special Reactions geradas pela BossFactory no TacticalCombatEngine', () => {
    const factory = new BossFactory(
      { resolverStatusChefe: () => ({ nivel: 5, hpMax: 80, defesa: 14, danoBase: 10 }) },
      {
        resolverSuportesAtivos: () => ({
          bonusAtributos: { hpMax: 0, danoBase: 0, defesa: 0 },
          recuperacaoPorTurno: 0,
          habilidadesExtras: [],
          reforcosUnidades: []
        })
      }
    );

    const { unidades } = factory.criarEncontroChefePrincipal(
      { id: 'shells_town', chefePrincipal: { id: 'morgan', nome: 'Capitão Morgan', movimento: 5 } },
      [],
      {}
    );
    const chefe = unidades[0];
    chefe.x = 3;
    chefe.y = 5;
    chefe.reacoesEspeciaisChefe.chanceAtivacao = 1; // força ativação no teste

    const engine = new TacticalCombatEngine(10, 10);
    const ps = new PlayerStateService();
    const jogadorEstado = ps.obterEstado();
    jogadorEstado.posturaReacao = POSTURAS_REACAO.AUTO;

    engine.iniciarBatalha(jogadorEstado, 'chefe_principal', () => 0.1, [chefe], {
      posicaoJogador: { x: 2, y: 5 }
    });
    engine.selecionarAcao('atacar');

    const res = engine.executarJogadaCelula(3, 5, () => 0.1);
    expect(res.executada).toBe(true);
    expect(res.reacoesChefes.length).toBe(1);
    expect(res.reacoesChefes[0].disparada).toBe(true);
  });
});
