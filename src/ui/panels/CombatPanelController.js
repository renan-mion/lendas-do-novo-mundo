import { CHAVES_CENAS } from '../../core/SceneManager.js';
import { AbilityBarView } from '../components/AbilityBarView.js';
import {
  CATALOGO_REACOES_ESPECIAIS,
  POSTURAS_REACAO,
  TIPOS_REACAO_ESPECIAL
} from '../../systems/combat/SpecialReactionsManager.js';

/**
 * Monta os controles táticos do jogador na interface sobreposta quando a CombatScene
 * ou o combate integrado no mundo estão ativos, exibindo ícones Pixel Art HD,
 * Universal Features (Pontos de Sonho, Surto de Cura) e seletor de Reações Especiais.
 */
export class CombatPanelController {
  constructor(app, abilityBarView = new AbilityBarView()) {
    this.app = app;
    this.abilityBarView = abilityBarView;
  }

  construirListaHabilidadesCombate(jogadorUnidade, cenaCombate) {
    const itens = [
      {
        id: 'acao_mover',
        nome: `Mover (${jogadorUnidade.movimentoRestante})`,
        descricao: 'Desloca o personagem pelo grid tático.',
        custoEnergia: 0,
        alcance: jogadorUnidade.movimentoRestante,
        bloqueada: (jogadorUnidade.movimentoRestante || 0) <= 0,
        requisitoTexto: '0 MOV',
        executar: () => cenaCombate.selecionarAcao('mover')
      },
      {
        id: 'acao_atacar',
        nome: 'Ataque Básico',
        descricao: 'Golpe físico corpo a corpo contra um alvo adjacente.',
        custoEnergia: 0,
        alcance: 1,
        bloqueada: !jogadorUnidade.acaoDisponivel,
        requisitoTexto: 'USADO',
        executar: () => cenaCombate.selecionarAcao('atacar')
      }
    ];

    if (jogadorUnidade.akumaNoMi) {
      const f = jogadorUnidade.akumaNoMi;
      itens.push({
        id: f.id,
        nome: f.nome,
        descricao: f.descricao || 'Poder elemental/paramecia/zoan da Akuma no Mi.',
        custoEnergia: f.custo_energia || 15,
        alcance: f.alcance || 3,
        bloqueada: !jogadorUnidade.acaoDisponivel,
        requisitoTexto: 'USADO',
        executar: () => cenaCombate.selecionarAcao('poder', f)
      });
    }

    (jogadorUnidade.haki || []).forEach((h) => {
      itens.push({
        id: h.id,
        nome: h.nomeCurto || h.nome,
        descricao: h.descricao || 'Técnica espiritual de Haki.',
        custoEnergia: h.custo_energia || 15,
        alcance: h.alcance || 1,
        bloqueada: !jogadorUnidade.acaoDisponivel,
        requisitoTexto: 'USADO',
        executar: () => cenaCombate.selecionarAcao('poder', h)
      });
    });

    const habsAtivas = (jogadorUnidade.habilidades || []).filter((h) => h.tipo === 'ativa');
    habsAtivas.forEach((hab) => {
      itens.push({
        id: hab.id,
        nome: hab.nome,
        descricao: hab.descricao || 'Habilidade especial de combate.',
        custoEnergia: hab.custo_energia ?? 10,
        alcance: hab.alcance ?? 1,
        recargaRestante: hab.recargaRestante || 0,
        bloqueada: !jogadorUnidade.acaoDisponivel,
        requisitoTexto: 'USADO',
        executar: () =>
          cenaCombate.selecionarAcao('poder', {
            ...hab,
            dano_base: hab.dano_base ?? 14,
            empurrao:
              hab.empurrao ?? (hab.id === 'forca_bruta' || hab.id === 'dial_impacto' ? 2 : 0),
            efeito_visual: hab.efeito_visual || 'particulas_area',
            paleta_cores: hab.paleta_cores || ['#38bdf8', '#facc15']
          })
      });
    });

    // Exibe também habilidades ainda bloqueadas por nível/requisito para feedback visual claro
    const catalogoDisponivel = this.app.abilityManager?.registry?.listarTodas?.() || [];
    const nivelJog = jogadorUnidade.nivel || 1;
    catalogoDisponivel
      .filter(
        (def) =>
          def.tipo === 'ativa' &&
          !habsAtivas.some((ativa) => ativa.id === def.id) &&
          (def.requisitos?.nivelMinimo || 1) > nivelJog
      )
      .slice(0, 2)
      .forEach((bloq) => {
        itens.push({
          id: bloq.id,
          nome: bloq.nome,
          descricao: bloq.descricao || 'Habilidade avançada ainda não desbloqueada.',
          custoEnergia: bloq.custo_energia ?? 12,
          alcance: bloq.alcance ?? 1,
          bloqueada: true,
          requisitoTexto: `Nv.${bloq.requisitos?.nivelMinimo || '?'}`
        });
      });

    return itens;
  }

  renderizarControlesUniversaisEReacoes(container, jogadorUnidade, cenaCombate, turnoAtual) {
    const engine = cenaCombate.engine;
    const srManager = engine?.specialReactions;

    // 1. Barra de Universal Features (Ponto de Sonho + Surto de Cura)
    const barraUniversal = document.createElement('div');
    barraUniversal.className = 'combate-recursos-universais';
    barraUniversal.style.cssText =
      'display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;align-items:center;';

    const pontosSonho = jogadorUnidade.pontosSonho ?? 0;
    const pontosSonhoMax = jogadorUnidade.pontosSonhoMax ?? Math.max(1, jogadorUnidade.nivel || 1);
    const btnSonho = document.createElement('button');
    btnSonho.type = 'button';
    btnSonho.id = 'btn-combate-ponto-sonho';
    btnSonho.className = `btn-opcao ${jogadorUnidade.pontoSonhoAtivo ? 'btn-interagir' : ''}`;
    btnSonho.disabled = pontosSonho <= 0 && !jogadorUnidade.pontoSonhoAtivo;
    btnSonho.title = 'Gasta 1 Ponto de Sonho para adicionar +1d6 ao próximo ataque ou poder.';
    btnSonho.textContent = jogadorUnidade.pontoSonhoAtivo
      ? `🌟 Sonho ATIVO (+1d6) [${pontosSonho}/${pontosSonhoMax}]`
      : `🌟 Ponto de Sonho (${pontosSonho}/${pontosSonhoMax})`;
    btnSonho.addEventListener('click', () => {
      cenaCombate.alternarPontoSonho?.();
      this.montarAcoes(engine.obterJogador(), turnoAtual);
    });
    barraUniversal.appendChild(btnSonho);

    const surtoDisp = jogadorUnidade.surtoCuraDisponivel !== false;
    const hpCheio = (jogadorUnidade.hpAtual ?? 0) >= (jogadorUnidade.hpMax ?? 1);
    const btnSurto = document.createElement('button');
    btnSurto.type = 'button';
    btnSurto.id = 'btn-combate-surto-cura';
    btnSurto.className = 'btn-opcao';
    btnSurto.disabled = !surtoDisp || hpCheio;
    btnSurto.title = 'Ação bônus (1x/descanso): gasta Dados de Vida para recuperar HP sem perder sua ação.';
    btnSurto.textContent = surtoDisp ? '💚 Surto de Cura' : '💚 Surto (Usado)';
    btnSurto.addEventListener('click', () => {
      cenaCombate.executarSurtoCura?.();
      this.montarAcoes(engine.obterJogador(), turnoAtual);
    });
    barraUniversal.appendChild(btnSurto);

    if ((jogadorUnidade.racaId || jogadorUnidade.raca?.id) === 'mink' && (jogadorUnidade.nivel || 1) >= 3) {
      const btnSulong = document.createElement('button');
      btnSulong.type = 'button';
      btnSulong.id = 'btn-combate-sulong';
      btnSulong.className = jogadorUnidade.sulongAtivo ? 'btn-interagir' : 'btn-opcao';
      btnSulong.disabled = Boolean(jogadorUnidade.sulongAtivo || jogadorUnidade.sulongUsadoNoCombate);
      btnSulong.title = 'Transformação Racial Mink (Nv.3+): +2 Movimento e dano elétrico extra neste combate.';
      btnSulong.textContent = jogadorUnidade.sulongAtivo ? '🌙 Sulong ATIVO' : '🌙 Forma Sulong';
      btnSulong.addEventListener('click', () => {
        cenaCombate.ativarSulong?.();
        this.montarAcoes(engine.obterJogador(), turnoAtual);
      });
      barraUniversal.appendChild(btnSulong);
    }

    const dialsDisp = engine.dialSystem?.listarDialsDisponiveis?.(jogadorUnidade) || [];
    for (const d of dialsDisp) {
      const btnDial = document.createElement('button');
      btnDial.type = 'button';
      btnDial.className = 'btn-opcao';
      btnDial.disabled = d.cargasAtuais <= 0 || (!jogadorUnidade.acaoDisponivel && d.tipoEfeito !== 'impulso_movimento');
      const extraArm = d.danoArmazenado > 0 ? ` [${d.danoArmazenado}⚡]` : '';
      btnDial.textContent = `${d.icone} ${d.nome} (${d.cargasAtuais}/${d.cargasMax})${extraArm}`;
      btnDial.title = d.descricao;
      btnDial.addEventListener('click', () => {
        cenaCombate.usarDial?.(d.id);
        this.montarAcoes(engine.obterJogador(), turnoAtual);
      });
      barraUniversal.appendChild(btnDial);

      if (d.tipoEfeito === 'absorver_e_descarregar') {
        const btnAbs = document.createElement('button');
        btnAbs.type = 'button';
        btnAbs.className = jogadorUnidade.dialAbsorcaoAtivo === d.id ? 'btn-interagir' : 'btn-opcao';
        btnAbs.disabled = d.cargasAtuais <= 0;
        btnAbs.textContent = jogadorUnidade.dialAbsorcaoAtivo === d.id ? `🛡️ Absorvendo (${d.nome})` : `🛡️ Absorver (${d.nome})`;
        btnAbs.addEventListener('click', () => {
          cenaCombate.prepararAbsorcaoDial?.(d.id);
          this.montarAcoes(engine.obterJogador(), turnoAtual);
        });
        barraUniversal.appendChild(btnAbs);
      }
    }

    container.appendChild(barraUniversal);

    // 2. Barra de Reações Especiais (2/rodada, usos = Bônus de Proficiência por descanso curto)
    const barraReacoes = document.createElement('div');
    barraReacoes.className = 'combate-reacoes-especiais';
    barraReacoes.style.cssText =
      'display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;padding-top:6px;border-top:1px solid rgba(148,163,184,0.25);align-items:center;';

    const rotulo = document.createElement('span');
    rotulo.style.cssText = 'font-size:12px;color:#cbd5e1;font-weight:600;margin-right:4px;';
    rotulo.textContent = `⚡ Reações (${jogadorUnidade.reacoesRodadaRestantes ?? 2}/${jogadorUnidade.reacoesRodadaMax ?? 2}):`;
    barraReacoes.appendChild(rotulo);

    const posturaAtual = jogadorUnidade.posturaReacao || POSTURAS_REACAO.NENHUMA;
    const opcoesPostura = [
      { id: POSTURAS_REACAO.AUTO, label: 'Auto', icone: '🤖', titulo: 'Escolhe automaticamente a melhor Reação Especial válida.' },
      ...CATALOGO_REACOES_ESPECIAIS.map((r) => {
        const restantes = srManager ? srManager.obterUsosRestantes(jogadorUnidade, r.id) : 2;
        const precisaEscudo =
          r.id === TIPOS_REACAO_ESPECIAL.GOLPE_ESCUDO &&
          srManager &&
          !srManager.possuiEscudoEquipado(jogadorUnidade);
        return {
          id: r.id,
          label: `${r.nomeCurto} (${restantes})`,
          icone: r.icone,
          titulo: precisaEscudo ? `${r.descricao} (Requer escudo equipado)` : r.descricao,
          desabilitado: restantes <= 0 || precisaEscudo
        };
      }),
      { id: POSTURAS_REACAO.NENHUMA, label: 'Off', icone: '⏸️', titulo: 'Desativa disparo automático de Reações Especiais.' }
    ];

    for (const op of opcoesPostura) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.posturaReacao = op.id;
      btn.className = posturaAtual === op.id ? 'btn-interagir' : 'btn-opcao';
      btn.style.cssText = 'padding:4px 8px;font-size:12px;';
      btn.disabled = Boolean(op.desabilitado);
      btn.title = op.titulo;
      btn.textContent = `${op.icone} ${op.label}`;
      btn.addEventListener('click', () => {
        cenaCombate.definirPosturaReacao?.(op.id);
        this.montarAcoes(engine.obterJogador(), turnoAtual);
      });
      barraReacoes.appendChild(btn);
    }

    container.appendChild(barraReacoes);
  }

  montarAcoes(jogadorUnidade, turnoAtual) {
    const tituloEl = document.getElementById('dialogo-titulo');
    const textoEl = document.getElementById('dialogo-texto');
    const opcoesEl = document.getElementById('dialogo-opcoes');
    const btnFechar = document.getElementById('btn-fechar-dialogo');

    if (!tituloEl || !textoEl || !opcoesEl || !jogadorUnidade) return;
    btnFechar?.classList.add('oculto');

    const expCena = this.app.obterCenaAtiva(CHAVES_CENAS.EXPLORATION);
    const cenaCombate =
      expCena?.worldCombat?.estaAtivo?.()
        ? expCena.worldCombat
        : this.app.obterCenaAtiva(CHAVES_CENAS.COMBAT);
    if (!cenaCombate) return;

    const acaoSel = cenaCombate.engine?.acaoSelecionada;
    const acaoSelecionadaId =
      acaoSel?.tipo === 'poder'
        ? acaoSel.dados?.id
        : acaoSel?.tipo === 'atacar'
        ? 'acao_atacar'
        : 'acao_mover';

    const inimigosVivos = (cenaCombate.engine?.unidades || []).filter((u) => u.lado === 'inimigo' && u.hpAtual > 0);
    const resumoInimigos = inimigosVivos
      .map((i) => {
        const badgeReacao = i.reacoesEspeciaisChefe ? ' 👑' : '';
        return `${i.nome}${badgeReacao}: ${i.hpAtual}/${i.hpMax} HP`;
      })
      .join(' • ');

    tituloEl.textContent = turnoAtual === 'jogador' ? '⚔️ Seu Turno Tático' : '⏳ Turno Inimigo...';
    textoEl.textContent =
      turnoAtual === 'jogador'
        ? `Selecione uma técnica e clique no grid. ${resumoInimigos ? `| Alvos: ${resumoInimigos}` : ''}`
        : 'Aguarde a movimentação e ataque dos adversários.';
    opcoesEl.innerHTML = '';

    if (turnoAtual !== 'jogador') return;

    const itens = this.construirListaHabilidadesCombate(jogadorUnidade, cenaCombate);
    this.abilityBarView.renderizarGrade(
      opcoesEl,
      itens,
      {
        energiaAtual: jogadorUnidade.energiaAtual ?? 0,
        acaoSelecionadaId
      },
      (itemSelecionado) => {
        itemSelecionado.executar?.();
        this.montarAcoes(jogadorUnidade, turnoAtual);
      }
    );

    this.renderizarControlesUniversaisEReacoes(opcoesEl, jogadorUnidade, cenaCombate, turnoAtual);

    const btnPassar = document.createElement('button');
    btnPassar.type = 'button';
    btnPassar.className = 'btn-interagir btn-passar-turno';
    btnPassar.textContent = '⏭️ Encerrar Turno';
    btnPassar.addEventListener('click', () => cenaCombate.encerrarTurnoJogador());
    opcoesEl.appendChild(btnPassar);
  }
}
