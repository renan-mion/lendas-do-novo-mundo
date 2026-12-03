import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { CHAVES_CENAS } from '../../core/SceneManager.js';
import { TIPOS_INSTRUMENTO } from '../../systems/navigation/NavigationInstrumentSystem.js';

/**
 * Controla o painel compacto de instrumentos náuticos exibido durante a navegação marítima:
 * - Rosa dos ventos visual com pontos cardeais (N, L, S, O) e agulha rotativa
 * - Alternância entre Bússola, Log Pose e Eternal Poses adquiridos
 * - Controle de ritmo de navegação (1x Normal / 2x Cruzeiro Rápido)
 * - Exibição clara de coordenadas, região, clima e estado magnético.
 */
export class NavigationHudController {
  constructor(app, bus) {
    this.app = app;
    this.bus = bus;
    this.ultimaPosicao = null;
    this.iniciado = false;
  }

  iniciar() {
    if (this.iniciado) return;
    this.iniciado = true;

    document.getElementById('btn-inst-bussola')?.addEventListener('click', () => {
      this.selecionarInstrumento(TIPOS_INSTRUMENTO.BUSSOLA);
    });
    document.getElementById('btn-inst-logpose')?.addEventListener('click', () => {
      this.selecionarInstrumento(TIPOS_INSTRUMENTO.LOG_POSE);
    });
    document.getElementById('btn-inst-eternal')?.addEventListener('click', () => {
      this.selecionarInstrumento(TIPOS_INSTRUMENTO.ETERNAL_POSE);
    });
    document.getElementById('select-eternal-pose-hud')?.addEventListener('change', (e) => {
      const id = e.target.value;
      if (id) {
        this.app.navigationInstrumentSystem?.selecionarEternalPose(id);
        this.atualizarExibicao();
      }
    });
    document.getElementById('btn-alternar-cruzeiro')?.addEventListener('click', () => {
      const atual = this.app.shipService?.obterEstado?.().velocidadeCruzeiro || 1;
      const proximo = atual >= 2 ? 1 : 2;
      this.app.shipService?.definirVelocidadeCruzeiro?.(proximo);
      this.atualizarExibicao();
    });

    this.bus?.on(EVENTOS_JOGO.CENA_ALTERADA, ({ atual }) => {
      const painel = document.getElementById('hud-instrumento-navegacao');
      if (!painel) return;
      const mostrar = atual === CHAVES_CENAS.NAVIGATION;
      painel.classList.toggle('oculto', !mostrar);
      if (mostrar) this.atualizarExibicao();
    });

    this.bus?.on(EVENTOS_JOGO.NAVIO_MOVEU, (payload) => {
      this.ultimaPosicao = payload;
      this.atualizarExibicao();
    });
  }

  selecionarInstrumento(tipo) {
    const regiao = this.ultimaPosicao?.regiao || 'East Blue';
    const res = this.app.navigationInstrumentSystem?.selecionarInstrumento(tipo, regiao);
    if (res && !res.ok && res.motivo) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: `🧭 ${res.motivo}` });
    } else if (res?.aviso) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: `⚠️ ${res.aviso}` });
    }
    this.atualizarExibicao();
  }

  atualizarExibicao() {
    const instSys = this.app.navigationInstrumentSystem;
    const shipState = this.app.shipService?.obterEstado?.();
    if (!instSys || !shipState) return;

    const x = this.ultimaPosicao?.x ?? shipState.posicao?.x ?? 185;
    const y = this.ultimaPosicao?.y ?? shipState.posicao?.y ?? 22;
    const direcao = this.ultimaPosicao?.direcao ?? shipState.direcao ?? 'esquerda';
    const regiao = this.ultimaPosicao?.regiao || 'East Blue';

    const leitura = instSys.consultarOrientacao({
      x,
      y,
      direcaoNavio: direcao,
      regiao,
      discoveryManager: this.app.islandDiscoveryManager
    });

    const tituloEl = document.getElementById('hud-inst-titulo');
    const statusEl = document.getElementById('hud-inst-status');
    const agulhaEl = document.getElementById('hud-bussola-agulha');
    const btnCruzeiro = document.getElementById('btn-alternar-cruzeiro');
    const selEp = document.getElementById('select-eternal-pose-hud');

    if (tituloEl) tituloEl.textContent = leitura.titulo || 'Bússola Náutica';
    if (statusEl) statusEl.textContent = leitura.statusTexto || '';
    if (agulhaEl) {
      agulhaEl.style.transform = `rotate(${leitura.agulhaGraus || 0}deg)`;
      agulhaEl.classList.toggle('agulha-instavel', Boolean(leitura.magnetismoInstavel));
    }

    document.getElementById('btn-inst-bussola')?.classList.toggle(
      'ativa',
      instSys.instrumentoAtivo === TIPOS_INSTRUMENTO.BUSSOLA
    );
    const btnLog = document.getElementById('btn-inst-logpose');
    if (btnLog) {
      btnLog.disabled = !instSys.possuiLogPose;
      btnLog.classList.toggle('ativa', instSys.instrumentoAtivo === TIPOS_INSTRUMENTO.LOG_POSE);
    }
    const eps = instSys.listarEternalPoses();
    const btnEp = document.getElementById('btn-inst-eternal');
    if (btnEp) {
      btnEp.disabled = eps.length === 0;
      btnEp.classList.toggle('ativa', instSys.instrumentoAtivo === TIPOS_INSTRUMENTO.ETERNAL_POSE);
    }

    if (selEp) {
      selEp.classList.toggle('oculto', eps.length === 0);
      selEp.innerHTML = eps
        .map(
          (ep) =>
            `<option value="${ep.id}" ${instSys.eternalPoseAtivoId === ep.id ? 'selected' : ''}>${ep.nomeIlha.split('(')[0].trim()}</option>`
        )
        .join('');
    }

    if (btnCruzeiro) {
      const vel = shipState.velocidadeCruzeiro >= 2 ? 2 : 1;
      btnCruzeiro.textContent = vel >= 2 ? '⏩ Ritmo: 2x Rápido' : '⛵ Ritmo: 1x Normal';
    }
  }
}
