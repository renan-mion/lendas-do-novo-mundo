import { ESTADOS_ENCONTRO_NAVAL } from '../../systems/naval/encounters/NavalEncounterState.js';

/**
 * Interface dedicada aos encontros com patrulhas da Marinha e ao Combate Naval:
 * exibe embarcação do jogador, embarcações inimigas, integridade do casco,
 * distância, estado do encontro, informações da patrulha, ações navais, abordagem e fuga.
 */
export class NavalCombatPanelController {
  constructor(app, bus) {
    this.app = app;
    this.bus = bus;
  }

  abrirModal() {
    const modal = document.getElementById('modal-combate-naval');
    if (modal) modal.classList.remove('oculto');
    this.renderizar();
  }

  fecharModal() {
    const modal = document.getElementById('modal-combate-naval');
    if (modal) modal.classList.add('oculto');
  }

  renderizar() {
    const container = document.getElementById('conteudo-combate-naval');
    if (!container) return;

    const navalCombat = this.app.navalCombatManager;
    const encounterMgr = this.app.navalEncounterManager;
    const shipManager = this.app.shipManager;

    const batalha = navalCombat?.obterBatalhaAtiva();
    const encontro = encounterMgr?.obterEncontroAtivo();
    const navioJog = batalha?.navioJogador || shipManager?.obterNavioJogador();

    if (!batalha && !encontro) {
      this.fecharModal();
      return;
    }

    const cascoJogPct = navioJog?.cascoMax
      ? Math.max(0, Math.round((navioJog.cascoAtual / navioJog.cascoMax) * 100))
      : 100;

    if (batalha && !batalha.encerrado) {
      const inimigosHtml = batalha.naviosInimigos
        .map((ini) => {
          const pct = ini.cascoMax ? Math.max(0, Math.round((ini.cascoAtual / ini.cascoMax) * 100)) : 0;
          const destruido = ini.cascoAtual <= 0;
          return `
            <div class="bloco-sub" style="border-color:${destruido ? '#475569' : '#ef4444'}; opacity:${destruido ? 0.6 : 1};">
              <strong>🚢 ${ini.nome}</strong> ${destruido ? '(AFUNDADO)' : ''}<br/>
              <small>Casco: ${ini.cascoAtual}/${ini.cascoMax} (${pct}%) • Velocidade: ${ini.velocidadeEfetiva || ini.velocidadeBase} nós</small>
            </div>`;
        })
        .join('');

      const infoPatrulhaHtml = batalha.patrulha
        ? `<div class="bloco-sub" style="border-color:#38bdf8;">
             <strong>🎖️ ${batalha.patrulha.nome}</strong><br/>
             <small>Comandante: ${batalha.patrulha.comandante?.nome || 'Oficial'} (Nv.${batalha.patrulha.nivelInimigos}) • Postura: ${batalha.patrulha.comportamento}</small>
           </div>`
        : '';

      const logsRecentes = batalha.logs
        .slice(-4)
        .map((l) => `<li>• ${l}</li>`)
        .join('');
      const klabEst = this.app.klabautermannSystem?.obterEstado?.();
      const fleetEst = this.app.fleetCommandSystem?.obterEstado?.();
      const temFrota = (fleetEst?.divisoes?.length || 0) > 0;
      const btnFrotaHtml = temFrota
        ? `<button type="button" class="btn-opcao" data-naval-act="convocar_frota" ${fleetEst.apoioUsadoNaBatalhaAtual ? 'disabled' : ''}>⚓ Barragem da Grande Frota (${fleetEst.divisoes.length} div.)</button>`
        : '';
      const badgeKlab = klabEst && klabEst.estagio.nivel > 0
        ? `<span class="badge-pontos">👻 ${klabEst.estagio.nome} (${klabEst.vinculo})</span>`
        : '';

      container.innerHTML = `
        <div class="cabecalho-dialogo">
          <span class="badge-pontos">📏 Distância: ${batalha.distancia} milha(s)</span>
          <span class="badge-pontos">Turno #${batalha.turnoNumero}</span>
          ${badgeKlab}
        </div>
        ${infoPatrulhaHtml}
        <div class="grid-2-compacto">
          <div class="bloco-sub" style="border-color:#22c55e;">
            <strong>⛵ ${navioJog.nome} (Seu Navio)</strong><br/>
            <small>Casco: ${navioJog.cascoAtual}/${navioJog.cascoMax} (${cascoJogPct}%) • Vel: ${navioJog.velocidadeEfetiva || navioJog.velocidadeBase}</small>
          </div>
          <div>${inimigosHtml}</div>
        </div>
        <div class="narrativa-opcoes" style="margin-top:0.5rem;">
          <button type="button" class="btn-opcao" data-naval-act="disparar_canhao">💣 Disparar Canhões</button>
          <button type="button" class="btn-opcao" data-naval-act="ataque_especial_naval">🔥 Salva Especial de Artilharia</button>
          ${btnFrotaHtml}
          <button type="button" class="btn-opcao" data-naval-act="manobra_evasiva">🌊 Manobra Evasiva (+Esquiva e Fuga)</button>
          <button type="button" class="btn-opcao" data-naval-act="aproximar" ${batalha.distancia <= 1 ? 'disabled' : ''}>⛵ Aproximar Embarcação (-1 milha)</button>
          <button type="button" class="btn-opcao" data-naval-act="recuar" ${batalha.distancia >= 6 ? 'disabled' : ''}>🧭 Recuar / Ganhar Distância (+1 milha)</button>
          <button type="button" class="btn-opcao" data-naval-act="abordar" ${batalha.distancia > 1 ? 'disabled' : ''}>🪝 Abordar Navio Inimigo (Requer Distância 1)</button>
          <button type="button" class="btn-opcao" data-naval-act="tentar_fuga">💨 Tentar Fuga do Combate</button>
        </div>
        <ul class="lista-log" style="margin-top:0.5rem;">${logsRecentes}</ul>
      `;

      container.querySelectorAll('[data-naval-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const acao = btn.dataset.navalAct;
          const res = navalCombat.executarAcao(acao);
          if (!res.ok && res.motivo) {
            this.app.bus?.emit('ui:log_registrado', { mensagem: `⚠️ ${res.motivo}` });
          }
          if (res.encerrado) {
            this.fecharModal();
            return;
          }
          if (res.abordagemIniciada) {
            this.fecharModal();
            return;
          }
          this.renderizar();
        });
      });
      return;
    }

    if (encontro && encontro.estadoAtual === ESTADOS_ENCONTRO_NAVAL.PERSEGUICAO_INICIADA) {
      const ini = encontro.patrulha?.embarcacoes?.[0];
      container.innerHTML = `
        <div class="bloco-sub" style="border-color:#f59e0b;">
          <strong>🚨 PERSEGUIÇÃO DA MARINHA EM CURSO!</strong><br/>
          <small>Patrulha: ${encontro.patrulha.nome} • Comandante: ${encontro.patrulha.comandante?.nome || 'Oficial'} (Nv.${encontro.patrulha.nivelInimigos})</small><br/>
          <small>Distância: ${encontro.distancia} milha(s) • Seu Casco: ${navioJog.cascoAtual}/${navioJog.cascoMax} (${cascoJogPct}%)</small>
          ${ini ? `<br/><small>Navio Inimigo: ${ini.nome} (Casco: ${ini.cascoAtual}/${ini.cascoMax})</small>` : ''}
        </div>
        <div class="narrativa-opcoes">
          <button type="button" class="btn-opcao" id="btn-naval-fugir-perseguicao">💨 Forçar Velas e Tentar Escapar</button>
          <button type="button" class="btn-opcao" id="btn-naval-enfrentar-patrulha">⚔️ Virar Bombordo e Iniciar Combate Naval</button>
        </div>
      `;

      document.getElementById('btn-naval-fugir-perseguicao')?.addEventListener('click', () => {
        const res = encounterMgr.processarTurnoPerseguicao(navioJog, {
          tentarFugir: true,
          clima: this.app.shipService.obterEstado().climaAtual
        });
        if (res.escapou) {
          this.fecharModal();
        } else if (res.estadoAtual === ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO) {
          navalCombat.iniciarCombate({
            navioJogador: navioJog,
            naviosInimigos: encontro.patrulha.embarcacoes,
            patrulha: encontro.patrulha,
            distanciaInicial: encontro.distancia,
            clima: this.app.shipService.obterEstado().climaAtual,
            regiao: encontro.patrulha.regiao
          });
          this.renderizar();
        } else {
          this.renderizar();
        }
      });

      document.getElementById('btn-naval-enfrentar-patrulha')?.addEventListener('click', () => {
        encounterMgr.forcarInicioCombate();
        navalCombat.iniciarCombate({
          navioJogador: navioJog,
          naviosInimigos: encontro.patrulha.embarcacoes,
          patrulha: encontro.patrulha,
          distanciaInicial: encontro.distancia,
          clima: this.app.shipService.obterEstado().climaAtual,
          regiao: encontro.patrulha.regiao
        });
        this.renderizar();
      });
    }
  }
}
