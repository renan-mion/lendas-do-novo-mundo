/**
 * Seleciona e instancia eventos terrestres (emboscadas ou tentativas de roubo)
 * filtrando grupos hostis compatíveis com a região, domínio territorial,
 * condição de procurado pela Marinha e construindo a composição real de inimigos.
 */
export class WorldEventSpawner {
  constructor(registry) {
    this.registry = registry;
  }

  selecionarGrupoHostil(ilhaId, regiaoId, contexto = {}, rng = Math.random) {
    const ctx =
      typeof contexto === 'string'
        ? { faccaoJogador: contexto }
        : contexto || {};

    const faccaoJogador = ctx.faccaoJogador || 'pirata';
    const ilhaEstado = ctx.ilhaEstado || null;
    const recompensaCapitao = ctx.recompensaCapitao ?? 0;
    const estaProcurado = Boolean(ctx.procurado || recompensaCapitao > 0);
    const permitirMarinhaNarrativa = Boolean(ctx.eventoNarrativoMarinha);

    const cfg = this.registry.obterConfigIlha(ilhaId);
    const todos = cfg.gruposPossiveis || [];
    if (todos.length === 0) {
      return {
        id: 'grp_bandidos_generico',
        nome: 'Bando de Saqueadores Locais',
        faccao: 'pirata',
        tipoPreferido: 'emboscada',
        dificuldade: 1,
        recompensaBerries: 500,
        recompensaXp: 40,
        composicao: [
          { nome: 'Líder Saqueador', categoriaInimigo: 'chefe_bandido', hpMax: 24, defesa: 11, danoBase: 6, movimentoMax: 5 },
          { nome: 'Saqueador Local', categoriaInimigo: 'bandido', hpMax: 18, defesa: 10, danoBase: 5, movimentoMax: 5 }
        ]
      };
    }

    const elegiveisPorNotoriedade = todos.filter((g) => {
      const ehGrupoMarinha = g.faccao === 'marinheiro' || Boolean(g.requerProcurado);
      if (ehGrupoMarinha && !estaProcurado && !permitirMarinhaNarrativa) {
        return false;
      }
      if (ilhaEstado?.conquistada && g.faccao !== faccaoJogador && g.faccao === 'marinheiro') {
        return false;
      }
      return true;
    });

    if (elegiveisPorNotoriedade.length === 0) {
      return null;
    }

    let filtrados = elegiveisPorNotoriedade.filter((g) => {
      if (Array.isArray(g.regioes) && g.regioes.length > 0 && regiaoId) {
        return g.regioes.includes(regiaoId);
      }
      return true;
    });

    if (filtrados.length === 0) {
      filtrados = elegiveisPorNotoriedade;
    }

    const escolhido = structuredClone(filtrados[Math.floor(rng() * filtrados.length)]);

    if (escolhido.faccao === 'marinheiro' && recompensaCapitao >= 15000000) {
      escolhido.dificuldade = (escolhido.dificuldade || 1) + 1;
    }

    return escolhido;
  }

  construirUnidadesDoGrupo(grupo) {
    const ehMarinha = grupo.faccao === 'marinheiro';
    const dif = Math.max(1, grupo.dificuldade || 1);
    const composicao =
      Array.isArray(grupo.composicao) && grupo.composicao.length > 0
        ? grupo.composicao
        : [
            {
              nome: ehMarinha ? 'Oficial da Marinha' : 'Líder dos Bandidos',
              categoriaInimigo: ehMarinha ? 'oficial_marinha' : 'chefe_bandido',
              hpMax: 22 + dif * 6,
              defesa: 10 + dif,
              danoBase: 6 + dif,
              movimentoMax: 5
            },
            {
              nome: ehMarinha ? 'Fuzileiro Naval' : 'Bandido da Estrada',
              categoriaInimigo: ehMarinha ? 'soldado_marinha' : 'bandido',
              hpMax: 16 + dif * 4,
              defesa: 9 + dif,
              danoBase: 4 + dif,
              movimentoMax: 5
            }
          ];

    return composicao.map((membro, idx) => {
      const corRoupa = ehMarinha
        ? '#f8fafc'
        : idx === 0
        ? '#7f1d1d'
        : '#b45309';
      const corCalca = ehMarinha ? '#1d4ed8' : '#1e293b';
      const acessorio = ehMarinha ? 'bone_marinha' : 'bandana';
      const hpMax = membro.hpMax || 20;

      return {
        id: `${grupo.id}_membro_${idx + 1}`,
        nome: membro.nome,
        lado: 'inimigo',
        faccao: grupo.faccao || 'pirata',
        categoriaInimigo: membro.categoriaInimigo || (ehMarinha ? 'soldado_marinha' : 'bandido'),
        dificuldade: dif,
        hpAtual: hpMax,
        hpMax,
        defesa: membro.defesa || 10,
        movimentoMax: membro.movimentoMax || 5,
        movimentoRestante: membro.movimentoMax || 5,
        acaoDisponivel: true,
        usuarioAkuma: false,
        danoBase: membro.danoBase || 5,
        aparencia: membro.aparencia || {
          corPele: idx % 2 === 0 ? '#e0ac69' : '#f1c27d',
          corCabelo: idx === 0 ? '#0f172a' : '#475569',
          corRoupa,
          corCalca,
          acessorio
        },
        racaId: 'humano',
        modoZoan: false,
        status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
      };
    });
  }

  gerarEncontro(ilhaId, contexto = {}, rng = Math.random) {
    const cfg = this.registry.obterConfigIlha(ilhaId);
    const grupo = this.selecionarGrupoHostil(ilhaId, contexto.regiaoDef?.id || null, contexto, rng);
    if (!grupo) {
      return null;
    }

    const rolagemTipo = rng();
    const tipo =
      grupo.tipoPreferido === 'roubo' && rolagemTipo < 0.7
        ? 'roubo'
        : rolagemTipo < (cfg.proporcaoEmboscada ?? 0.65)
        ? 'emboscada'
        : 'roubo';

    const unidadesInimigas = this.construirUnidadesDoGrupo(grupo);

    return {
      id: `evt_${tipo}_${grupo.id}_${Date.now()}`,
      tipo,
      ilhaId,
      regiaoId: contexto.regiaoDef?.id || null,
      grupo,
      unidadesInimigas
    };
  }
}
