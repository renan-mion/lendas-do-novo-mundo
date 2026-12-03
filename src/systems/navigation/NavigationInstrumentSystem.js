import { EVENTOS_JOGO } from '../../core/EventBus.js';

export const TIPOS_INSTRUMENTO = Object.freeze({
  BUSSOLA: 'bussola',
  LOG_POSE: 'log_pose',
  ETERNAL_POSE: 'eternal_pose'
});

const DIRECAO_PARA_CARDEAL = Object.freeze({
  cima: { nome: 'Norte', sigla: 'N', graus: 0 },
  direita: { nome: 'Leste', sigla: 'L', graus: 90 },
  baixo: { nome: 'Sul', sigla: 'S', graus: 180 },
  esquerda: { nome: 'Oeste', sigla: 'O', graus: 270 }
});

/**
 * Sistema modular e expansível de instrumentos de navegação marítima:
 * - Bússola Convencional: orientação por pontos cardeais fora da Grand Line (sem GPS; falha na Grand Line)
 * - Log Pose: registro magnético das rotas ramificadas na Grand Line com estabilização por turnos
 * - Eternal Pose: múltiplos instrumentos independentes fixados permanentemente a ilhas específicas
 */
export class NavigationInstrumentSystem {
  constructor(dadosMundo = { ilhas: [] }, bus = null) {
    this.dadosMundo = dadosMundo;
    this.bus = bus;
    this.resetarParaNovaCampanha();
  }

  atualizarDadosMundo(dadosMundo) {
    if (dadosMundo) this.dadosMundo = dadosMundo;
  }

  resetarParaNovaCampanha() {
    this.instrumentoAtivo = TIPOS_INSTRUMENTO.BUSSOLA;
    this.possuiBussola = true;
    this.possuiLogPose = false;
    this.logPose = {
      ilhaOrigemId: null,
      ilhaDestinoId: null,
      rotaIndice: 0,
      turnosEstabilizacaoAtuais: 0,
      turnosEstabilizacaoNecessarios: 0,
      estabilizado: false
    };
    this.eternalPoses = []; // [{ id, ilhaId, nomeIlha, origemAquisicao, adquiridoEm }]
    this.eternalPoseAtivoId = null;
  }

  ehGrandLine(regiao = '') {
    return String(regiao || '').toLowerCase().includes('grand line');
  }

  obterIlhaPorId(ilhaId) {
    return (this.dadosMundo?.ilhas || []).find((i) => i.id === ilhaId) || null;
  }

  calcularRumoParaAlvo(origemX, origemY, alvoX, alvoY) {
    const dx = alvoX - origemX;
    const dy = alvoY - origemY;
    const distancia = Math.round(Math.hypot(dx, dy));
    if (dx === 0 && dy === 0) {
      return { graus: 0, sigla: '•', nome: 'No Destino', distancia: 0 };
    }

    // 0° = Norte (dy < 0), 90° = Leste (dx > 0), 180° = Sul (dy > 0), 270° = Oeste (dx < 0)
    const rad = Math.atan2(dx, -dy);
    const graus = Math.round(((rad * 180) / Math.PI + 360) % 360);

    const setores = [
      { sigla: 'N', nome: 'Norte' },
      { sigla: 'NE', nome: 'Nordeste' },
      { sigla: 'L', nome: 'Leste' },
      { sigla: 'SE', nome: 'Sudeste' },
      { sigla: 'S', nome: 'Sul' },
      { sigla: 'SO', nome: 'Sudoeste' },
      { sigla: 'O', nome: 'Oeste' },
      { sigla: 'NO', nome: 'Noroeste' }
    ];
    const idx = Math.round(graus / 45) % 8;
    return {
      graus,
      sigla: setores[idx].sigla,
      nome: setores[idx].nome,
      distancia
    };
  }

  concederLogPose(origem = 'cabos_gemeos') {
    if (this.possuiLogPose) return false;
    this.possuiLogPose = true;
    this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
      mensagem: `🧭 Log Pose adquirido (${origem})! Essencial para navegar pelos campos magnéticos da Grand Line.`
    });
    return true;
  }

  /**
   * Calibra/carrega o Log Pose na ilha atual da Grand Line, selecionando uma das rotas
   * magnéticas disponíveis a partir dela (suporta rotas ramificadas).
   */
  registrarChegadaIlhaGrandLine(ilhaId, rotaIndice = 0) {
    const ilha = this.obterIlhaPorId(ilhaId);
    if (!ilha || !['paradise', 'novo_mundo'].includes(ilha.mar)) {
      return { ok: false, motivo: 'Esta ilha não possui campo magnético da Grand Line.' };
    }

    if (!this.possuiLogPose) {
      this.concederLogPose(ilha.nome);
    }

    const rotas = Array.isArray(ilha.proximasRotas) ? ilha.proximasRotas : [];
    const proximoId = rotas[rotaIndice % Math.max(1, rotas.length)] || null;
    const turnosNec = Math.max(1, ilha.turnosEstabilizacao ?? 2);

    this.logPose = {
      ilhaOrigemId: ilha.id,
      ilhaDestinoId: proximoId,
      rotaIndice: rotaIndice % Math.max(1, rotas.length),
      turnosEstabilizacaoAtuais: turnosNec === 1 ? 1 : 0,
      turnosEstabilizacaoNecessarios: turnosNec,
      estabilizado: turnosNec <= 1
    };

    return { ok: true, logPose: structuredClone(this.logPose) };
  }

  avancarEstabilizacaoLogPose(turnos = 1) {
    if (!this.possuiLogPose || !this.logPose.ilhaOrigemId) return false;
    if (this.logPose.estabilizado) return true;

    this.logPose.turnosEstabilizacaoAtuais = Math.min(
      this.logPose.turnosEstabilizacaoNecessarios,
      this.logPose.turnosEstabilizacaoAtuais + Math.max(1, turnos)
    );
    if (this.logPose.turnosEstabilizacaoAtuais >= this.logPose.turnosEstabilizacaoNecessarios) {
      this.logPose.estabilizado = true;
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
        mensagem: '🧭 A agulha do Log Pose estabilizou! O novo campo magnético está pronto para seguir.'
      });
    }
    return this.logPose.estabilizado;
  }

  alternarRotaLogPose() {
    if (!this.possuiLogPose || !this.logPose.ilhaOrigemId) return null;
    const origem = this.obterIlhaPorId(this.logPose.ilhaOrigemId);
    const rotas = Array.isArray(origem?.proximasRotas) ? origem.proximasRotas : [];
    if (rotas.length <= 1) return this.logPose.ilhaDestinoId;

    this.logPose.rotaIndice = (this.logPose.rotaIndice + 1) % rotas.length;
    this.logPose.ilhaDestinoId = rotas[this.logPose.rotaIndice];
    return this.logPose.ilhaDestinoId;
  }

  adquirirEternalPose(ilhaId, origemAquisicao = 'exploracao') {
    const ilha = this.obterIlhaPorId(ilhaId);
    if (!ilha) {
      return { ok: false, motivo: 'Ilha de destino desconhecida para Eternal Pose.' };
    }

    const existente = this.eternalPoses.find((ep) => ep.ilhaId === ilha.id);
    if (existente) {
      return { ok: false, motivo: `Você já possui um Eternal Pose para ${ilha.nome}.`, eternalPose: existente };
    }

    const novo = {
      id: `ep_${ilha.id}`,
      ilhaId: ilha.id,
      nomeIlha: ilha.nome,
      mar: ilha.mar,
      origemAquisicao,
      adquiridoEm: new Date().toISOString()
    };
    this.eternalPoses.push(novo);
    if (!this.eternalPoseAtivoId) {
      this.eternalPoseAtivoId = novo.id;
    }

    this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
      mensagem: `🧭 Novo Eternal Pose adquirido: aponta permanentemente para ${ilha.nome}!`
    });
    return { ok: true, eternalPose: novo };
  }

  listarEternalPoses() {
    return structuredClone(this.eternalPoses);
  }

  selecionarEternalPose(eternalPoseIdOuIlhaId) {
    const encontrado = this.eternalPoses.find(
      (ep) => ep.id === eternalPoseIdOuIlhaId || ep.ilhaId === eternalPoseIdOuIlhaId
    );
    if (!encontrado) {
      return { ok: false, motivo: 'Eternal Pose não encontrado no seu equipamento.' };
    }
    this.eternalPoseAtivoId = encontrado.id;
    this.instrumentoAtivo = TIPOS_INSTRUMENTO.ETERNAL_POSE;
    return { ok: true, eternalPose: structuredClone(encontrado) };
  }

  selecionarInstrumento(tipo, regiaoAtual = '') {
    if (tipo === TIPOS_INSTRUMENTO.BUSSOLA) {
      this.instrumentoAtivo = TIPOS_INSTRUMENTO.BUSSOLA;
      if (this.ehGrandLine(regiaoAtual)) {
        return {
          ok: true,
          aviso: 'Na Grand Line a bússola convencional gira sem controle. Utilize Log Pose ou Eternal Pose.'
        };
      }
      return { ok: true };
    }

    if (tipo === TIPOS_INSTRUMENTO.LOG_POSE) {
      if (!this.possuiLogPose) {
        return { ok: false, motivo: 'Você ainda não possui um Log Pose.' };
      }
      this.instrumentoAtivo = TIPOS_INSTRUMENTO.LOG_POSE;
      return { ok: true };
    }

    if (tipo === TIPOS_INSTRUMENTO.ETERNAL_POSE) {
      if (this.eternalPoses.length === 0) {
        return { ok: false, motivo: 'Você ainda não possui nenhum Eternal Pose.' };
      }
      if (!this.eternalPoseAtivoId) {
        this.eternalPoseAtivoId = this.eternalPoses[0].id;
      }
      this.instrumentoAtivo = TIPOS_INSTRUMENTO.ETERNAL_POSE;
      return { ok: true };
    }

    return { ok: false, motivo: `Instrumento desconhecido: ${tipo}` };
  }

  /**
   * Consulta a leitura atual do instrumento selecionado respeitando rigorosamente
   * as regras regionais (Quatro Blues vs Grand Line) e o sigilo de ilhas desconhecidas.
   */
  consultarOrientacao({ x, y, direcaoNavio = 'cima', regiao = 'East Blue', discoveryManager = null }) {
    const naGrandLine = this.ehGrandLine(regiao);
    const rumoNavio = DIRECAO_PARA_CARDEAL[direcaoNavio] || DIRECAO_PARA_CARDEAL.cima;

    // 1. ETERNAL POSE — aponta permanentemente para sua ilha fixa
    if (this.instrumentoAtivo === TIPOS_INSTRUMENTO.ETERNAL_POSE) {
      const ep =
        this.eternalPoses.find((e) => e.id === this.eternalPoseAtivoId) || this.eternalPoses[0] || null;
      if (!ep) {
        return {
          instrumento: TIPOS_INSTRUMENTO.ETERNAL_POSE,
          operacional: false,
          titulo: 'Eternal Pose',
          statusTexto: 'Nenhum Eternal Pose equipado.',
          rumoNavio,
          agulhaGraus: rumoNavio.graus,
          revelaDestino: false
        };
      }
      const ilhaAlvo = this.obterIlhaPorId(ep.ilhaId);
      const rumo = ilhaAlvo
        ? this.calcularRumoParaAlvo(x, y, ilhaAlvo.x, ilhaAlvo.y)
        : { graus: 0, sigla: '?', nome: 'Indefinido', distancia: 0 };

      return {
        instrumento: TIPOS_INSTRUMENTO.ETERNAL_POSE,
        operacional: true,
        titulo: `Eternal Pose: ${ep.nomeIlha.split('(')[0].trim()}`,
        ilhaDestinoId: ep.ilhaId,
        nomeDestino: ep.nomeIlha,
        direcaoApontada: `${rumo.nome} (${rumo.sigla})`,
        agulhaGraus: rumo.graus,
        distanciaAproximada: rumo.distancia,
        rumoNavio,
        statusTexto: `Fixo permanentemente em ${ep.nomeIlha.split('(')[0].trim()} — siga para ${rumo.nome}.`,
        revelaDestino: true
      };
    }

    // 2. LOG POSE — instrumento oficial da Grand Line
    if (this.instrumentoAtivo === TIPOS_INSTRUMENTO.LOG_POSE) {
      if (!this.possuiLogPose) {
        return {
          instrumento: TIPOS_INSTRUMENTO.LOG_POSE,
          operacional: false,
          titulo: 'Log Pose',
          statusTexto: 'Instrumento ainda não adquirido.',
          rumoNavio,
          agulhaGraus: rumoNavio.graus,
          revelaDestino: false
        };
      }

      if (!naGrandLine) {
        return {
          instrumento: TIPOS_INSTRUMENTO.LOG_POSE,
          operacional: false,
          titulo: 'Log Pose (Inativo nos Blues)',
          statusTexto: 'Fora da Grand Line não há campos magnéticos encadeados. Use a Bússola.',
          rumoNavio,
          agulhaGraus: rumoNavio.graus,
          revelaDestino: false
        };
      }

      const ilhaDestino = this.logPose.ilhaDestinoId
        ? this.obterIlhaPorId(this.logPose.ilhaDestinoId)
        : null;

      if (!ilhaDestino) {
        return {
          instrumento: TIPOS_INSTRUMENTO.LOG_POSE,
          operacional: false,
          titulo: 'Log Pose',
          estabilizado: false,
          statusTexto: 'Sem registro magnético. Ancore em uma ilha da Grand Line para calibrar.',
          rumoNavio,
          agulhaGraus: rumoNavio.graus,
          revelaDestino: false
        };
      }

      const rumo = this.calcularRumoParaAlvo(x, y, ilhaDestino.x, ilhaDestino.y);
      const conhecida = Boolean(discoveryManager?.foiDescoberta?.(ilhaDestino.id));
      const nomeExibido = conhecida ? ilhaDestino.nome : 'Ilha Magnética Desconhecida';

      if (!this.logPose.estabilizado) {
        return {
          instrumento: TIPOS_INSTRUMENTO.LOG_POSE,
          operacional: false,
          titulo: 'Log Pose (Carregando...)',
          estabilizado: false,
          progressoEstabilizacao: `${this.logPose.turnosEstabilizacaoAtuais}/${this.logPose.turnosEstabilizacaoNecessarios}`,
          nomeDestino: 'Aguardando estabilização',
          direcaoApontada: 'Oscilando',
          agulhaGraus: (x * 29 + y * 17) % 360,
          rumoNavio,
          statusTexto: `Carregando campo magnético (${this.logPose.turnosEstabilizacaoAtuais}/${this.logPose.turnosEstabilizacaoNecessarios}).`,
          revelaDestino: false
        };
      }

      return {
        instrumento: TIPOS_INSTRUMENTO.LOG_POSE,
        operacional: true,
        titulo: 'Log Pose (Estabilizado)',
        estabilizado: true,
        progressoEstabilizacao: `${this.logPose.turnosEstabilizacaoNecessarios}/${this.logPose.turnosEstabilizacaoNecessarios}`,
        ilhaDestinoId: conhecida ? ilhaDestino.id : null,
        nomeDestino: nomeExibido,
        direcaoApontada: `${rumo.nome} (${rumo.sigla})`,
        agulhaGraus: rumo.graus,
        rumoNavio,
        statusTexto: `Agulha aponta para ${rumo.nome} (${rumo.sigla}) rumo a ${nomeExibido}.`,
        revelaDestino: conhecida
      };
    }

    // 3. BÚSSOLA CONVENCIONAL — orientação puramente geográfica nos Quatro Blues
    if (naGrandLine) {
      return {
        instrumento: TIPOS_INSTRUMENTO.BUSSOLA,
        operacional: false,
        magnetismoInstavel: true,
        titulo: 'Bússola (Interferência Magnética!)',
        direcaoApontada: 'Instável',
        agulhaGraus: (x * 53 + y * 37) % 360,
        rumoNavio,
        statusTexto: 'Bússolas comuns não funcionam na Grand Line! Equipe um Log Pose ou Eternal Pose.',
        revelaDestino: false
      };
    }

    return {
      instrumento: TIPOS_INSTRUMENTO.BUSSOLA,
      operacional: true,
      magnetismoInstavel: false,
      titulo: 'Bússola Náutica',
      direcaoApontada: `${rumoNavio.nome} (${rumoNavio.sigla})`,
      agulhaGraus: rumoNavio.graus,
      rumoNavio,
      statusTexto: `Curso atual: ${rumoNavio.nome} (${rumoNavio.sigla}) • Região: ${regiao}.`,
      revelaDestino: false
    };
  }

  serializar() {
    return {
      instrumentoAtivo: this.instrumentoAtivo,
      possuiBussola: this.possuiBussola,
      possuiLogPose: this.possuiLogPose,
      logPose: structuredClone(this.logPose),
      eternalPoses: structuredClone(this.eternalPoses),
      eternalPoseAtivoId: this.eternalPoseAtivoId
    };
  }

  restaurar(dadosSalvos) {
    this.resetarParaNovaCampanha();
    if (!dadosSalvos || typeof dadosSalvos !== 'object') return;
    this.instrumentoAtivo = dadosSalvos.instrumentoAtivo || TIPOS_INSTRUMENTO.BUSSOLA;
    this.possuiBussola = dadosSalvos.possuiBussola !== false;
    this.possuiLogPose = Boolean(dadosSalvos.possuiLogPose);
    if (dadosSalvos.logPose) {
      this.logPose = { ...this.logPose, ...structuredClone(dadosSalvos.logPose) };
    }
    if (Array.isArray(dadosSalvos.eternalPoses)) {
      this.eternalPoses = structuredClone(dadosSalvos.eternalPoses);
    }
    this.eternalPoseAtivoId = dadosSalvos.eternalPoseAtivoId || this.eternalPoses[0]?.id || null;
  }
}
