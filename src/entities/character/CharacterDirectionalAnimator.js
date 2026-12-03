import {
  DIRECOES_PERSONAGEM,
  ESTADOS_ANIMACAO_PERSONAGEM
} from './appearance/CharacterAppearanceContract.js';
import { ORDEM_CAMADAS_POR_DIRECAO } from './appearance/CharacterLayerComposer.js';

export const ESTADOS_ANIMACAO_CONTROLE = Object.freeze({
  PARADO: 'parado',
  CAMINHADA: 'caminhada',
  CORRIDA: 'corrida',
  ATAQUE: 'ataque',
  DANO: 'dano',
  MORTE: 'morte'
});

const MAPA_ESTADO_PARA_CONTRATO = Object.freeze({
  parado: 'idle',
  caminhada: 'walk',
  corrida: 'run',
  ataque: 'attack',
  dano: 'hurt',
  morte: 'death'
});

/**
 * Prioridade de estados para impedir interrupções indevidas:
 * - `morte` (100) nunca é interrompida por `dano`, `caminhada` ou `parado` (só via `reviver()`).
 * - `ataque` (60) não é interrompido por `dano` leve nem por `parado` até concluir.
 * - `dano` (40) não interrompe `morte` nem `ataque`.
 */
const PRIORIDADE_ESTADO = Object.freeze({
  parado: 10,
  caminhada: 20,
  corrida: 25,
  dano: 40,
  ataque: 60,
  morte: 100
});

/**
 * Controlador unificado de animações direcionais para personagens (Jogador e NPCs — Etapa 24.3).
 *
 * Responsabilidades:
 * - Suporte às 4 direções (`baixo`, `cima`, `esquerda`, `direita`)
 * - Estados `parado`, `caminhada`, `corrida`, `ataque`, `dano` e `morte`
 * - Detecção real do layout do spritesheet (3x4 procedural, 4x4 modular, 4x5 ação ou custom)
 *   sem jamais inventar frames inexistentes
 * - Fallbacks seguros quando determinada animação ou direção não possui frames dedicados
 * - Política estrita de espelhamento (`permiteEspelhamento`): nunca espelha peças/armas assimétricas
 * - Sincronização de ordem de camadas (`ORDEM_CAMADAS_POR_DIRECAO`) e âncora por frame.
 */
export class CharacterDirectionalAnimator {
  constructor(scene, chaveTextura, opcoes = {}) {
    this.scene = scene;
    this.chaveTextura = chaveTextura;
    this.prefixo = opcoes.prefixo || `anim_${chaveTextura}`;
    this.direcoesDisponiveis = Array.isArray(opcoes.direcoesDisponiveis) && opcoes.direcoesDisponiveis.length > 0
      ? [...opcoes.direcoesDisponiveis]
      : [...DIRECOES_PERSONAGEM];
    this.framesPorDirecao = opcoes.framesPorDirecao || this.detectarFramesPorDirecao(chaveTextura, opcoes);
    this.totalFrames = opcoes.totalFrames || this.detectarTotalFrames(chaveTextura, this.framesPorDirecao);
    this.animacoesCustom = opcoes.animacoesCustom ? structuredClone(opcoes.animacoesCustom) : null;
    this.permiteEspelhamento = opcoes.permiteEspelhamento !== false;
    this.possuiCamadaAssimetrica = Boolean(opcoes.possuiCamadaAssimetrica);
    this.camadasComVersoesProprias = new Set(opcoes.camadasComVersoesProprias || []);

    this.estadoAtual = ESTADOS_ANIMACAO_CONTROLE.PARADO;
    this.direcaoAtual = opcoes.direcaoInicial || 'baixo';
    this.ultimaOrientacaoHorizontal =
      opcoes.direcaoInicial === 'direita' ? 'direita' : 'esquerda';
    this.frameRelativoAtual = 0;
    this.morto = false;
    this.emAcaoBloqueante = false;
    this.animacoesRegistradas = new Map();

    this.registrarAnimacoes();
  }

  detectarFramesPorDirecao(chaveTextura, opcoes = {}) {
    if (opcoes.modoVisual === 'modular') return 4;
    if (chaveTextura === 'protagonista_foosha_hd') return 4;
    return 3;
  }

  detectarTotalFrames(chaveTextura, framesPorDirecao) {
    if (chaveTextura === 'protagonista_foosha_hd') return 20;
    const tex = this.scene?.textures?.get?.(chaveTextura);
    if (tex && typeof tex.frameTotal === 'number' && tex.frameTotal > 1) {
      // Phaser inclui '__BASE' em frameTotal
      return Math.max(framesPorDirecao * 4, tex.frameTotal - 1);
    }
    return framesPorDirecao * this.direcoesDisponiveis.length;
  }

  obterLinhaBaseDirecao(direcao) {
    const idx = this.direcoesDisponiveis.indexOf(direcao);
    if (idx >= 0) return idx * this.framesPorDirecao;
    return 0;
  }

  /**
   * Avalia de forma rigorosa se o espelhamento horizontal (flipX) é permitido
   * para a direção solicitada.
   *
   * Regras:
   * - Se a direção já existe nativamente no spritesheet -> NÃO espelha.
   * - Se `permiteEspelhamento === false` ou houver arma/acessório/marca assimétrica -> NÃO espelha.
   * - Se houver camadas com versões próprias para cada lado -> NÃO espelha indiscriminadamente.
   */
  ehModoLateralUnificado(dirsDisp = this.direcoesDisponiveis) {
    return (
      Array.isArray(dirsDisp) &&
      dirsDisp.length > 0 &&
      !dirsDisp.includes('baixo') &&
      !dirsDisp.includes('cima') &&
      (dirsDisp.includes('esquerda') || dirsDisp.includes('direita'))
    );
  }

  resolverOrientacaoHorizontalLateral(direcaoSolicitada) {
    if (direcaoSolicitada === 'esquerda' || direcaoSolicitada === 'direita') {
      this.ultimaOrientacaoHorizontal = direcaoSolicitada;
      return direcaoSolicitada;
    }
    return this.ultimaOrientacaoHorizontal === 'direita' ? 'direita' : 'esquerda';
  }

  avaliarEspelhamento(direcaoSolicitada, opcoesPeca = {}) {
    const dir = DIRECOES_PERSONAGEM.includes(direcaoSolicitada) ? direcaoSolicitada : 'baixo';
    const dirsDisp = opcoesPeca.direcoesDisponiveis || this.direcoesDisponiveis;

    // Modo lateral 3/4 unificado (somente esquerda nativa + flipX para direita; vertical mantém última horizontal)
    if (this.ehModoLateralUnificado(dirsDisp)) {
      const horiz = this.resolverOrientacaoHorizontalLateral(dir);
      if (dirsDisp.includes(horiz)) {
        return {
          direcaoEfetiva: horiz,
          espelharX: false,
          usouFallbackDirecao: false,
          motivo: horiz === dir ? 'direcao_nativa' : 'vertical_mantem_orientacao_horizontal'
        };
      }
      const nativa = dirsDisp.includes('esquerda') ? 'esquerda' : 'direita';
      return {
        direcaoEfetiva: nativa,
        espelharX: horiz !== nativa,
        usouFallbackDirecao: false,
        motivo: 'espelhamento_horizontal_lateral_3_4'
      };
    }

    if (dirsDisp.includes(dir)) {
      return {
        direcaoEfetiva: dir,
        espelharX: false,
        usouFallbackDirecao: false,
        motivo: 'direcao_nativa'
      };
    }

    const bloqueadoPorAssimetria =
      opcoesPeca.permiteEspelhamento === false ||
      this.permiteEspelhamento === false ||
      Boolean(opcoesPeca.assimetrica) ||
      this.possuiCamadaAssimetrica ||
      this.camadasComVersoesProprias.size > 0;

    if (!bloqueadoPorAssimetria) {
      if (dir === 'direita' && dirsDisp.includes('esquerda')) {
        return {
          direcaoEfetiva: 'esquerda',
          espelharX: true,
          usouFallbackDirecao: false,
          motivo: 'espelhamento_valido_esquerda_para_direita'
        };
      }
      if (dir === 'esquerda' && dirsDisp.includes('direita')) {
        return {
          direcaoEfetiva: 'direita',
          espelharX: true,
          usouFallbackDirecao: false,
          motivo: 'espelhamento_valido_direita_para_esquerda'
        };
      }
    }

    // Fallback seguro sem espelhamento inválido
    const fallbackDir = dirsDisp.includes('baixo') ? 'baixo' : dirsDisp[0] || 'baixo';
    return {
      direcaoEfetiva: fallbackDir,
      espelharX: false,
      usouFallbackDirecao: true,
      motivo: bloqueadoPorAssimetria
        ? 'espelhamento_bloqueado_assimetria'
        : 'direcao_indisponivel_fallback'
    };
  }

  /**
   * Verifica quais frames reais existem no spritesheet para cada estado/direção,
   * sem nunca criar referências a índices inexistentes.
   */
  resolverDefinicaoAnimacao(estado, direcao) {
    const dirInfo = this.avaliarEspelhamento(direcao);
    const dirEfetiva = dirInfo.direcaoEfetiva;
    const base = this.obterLinhaBaseDirecao(dirEfetiva);
    const maxFrame = Math.max(0, this.totalFrames - 1);
    const clampFrame = (f) => Math.max(0, Math.min(maxFrame, f));

    // 1. Verifica definição customizada explícita (ex.: folha lateral 3/4 ou folha modular)
    const chaveCustomSolicitada = `${estado}_${direcao}`;
    const chaveCustomDir = this.animacoesCustom?.[chaveCustomSolicitada]?.frames?.length
      ? chaveCustomSolicitada
      : `${estado}_${dirEfetiva}`;
    if (this.animacoesCustom?.[chaveCustomDir]?.frames?.length) {
      const cfg = this.animacoesCustom[chaveCustomDir];
      const espelharCustom =
        typeof cfg.espelharX === 'boolean' ? cfg.espelharX : dirInfo.espelharX;
      return {
        frames: cfg.frames.map(clampFrame),
        frameRate: cfg.frameRate ?? 10,
        repeat: cfg.repeat ?? (estado === 'caminhada' || estado === 'corrida' ? -1 : 0),
        usouFallback: false,
        espelharX: espelharCustom,
        direcaoEfetiva: dirEfetiva
      };
    }

    const f0 = clampFrame(base);
    const f1 = clampFrame(base + Math.min(1, this.framesPorDirecao - 1));
    const f2 = clampFrame(base + Math.min(2, this.framesPorDirecao - 1));
    const f3 = this.framesPorDirecao >= 4 ? clampFrame(base + 3) : f0;

    if (estado === ESTADOS_ANIMACAO_CONTROLE.PARADO) {
      return {
        frames: [f0],
        frameRate: 1,
        repeat: 0,
        usouFallback: dirInfo.usouFallbackDirecao,
        espelharX: dirInfo.espelharX,
        direcaoEfetiva: dirEfetiva
      };
    }

    if (estado === ESTADOS_ANIMACAO_CONTROLE.CAMINHADA) {
      const seq = this.framesPorDirecao >= 4 ? [f1, f0, f3, f0] : [f1, f0, f2, f0];
      return {
        frames: seq,
        frameRate: 8,
        repeat: -1,
        usouFallback: dirInfo.usouFallbackDirecao,
        espelharX: dirInfo.espelharX,
        direcaoEfetiva: dirEfetiva
      };
    }

    if (estado === ESTADOS_ANIMACAO_CONTROLE.CORRIDA) {
      // Fallback controlado sobre os quadros reais de caminhada em cadência acelerada
      const seq = this.framesPorDirecao >= 4 ? [f1, f2, f3, f0] : [f1, f2, f1, f0];
      return {
        frames: seq,
        frameRate: 12,
        repeat: -1,
        usouFallback: true,
        espelharX: dirInfo.espelharX,
        direcaoEfetiva: dirEfetiva
      };
    }

    if (estado === ESTADOS_ANIMACAO_CONTROLE.ATAQUE) {
      // Se for o spritesheet 4x5 (protagonista_foosha_hd) com linha dedicada de ataque 16..19
      if (this.chaveTextura === 'protagonista_foosha_hd' && this.totalFrames >= 20) {
        return {
          frames: [16, 17, 18, 19],
          frameRate: 14,
          repeat: 0,
          usouFallback: false,
          espelharX: dirInfo.espelharX,
          direcaoEfetiva: dirEfetiva
        };
      }
      // Fallback direcional usando os frames reais da própria direção (respeita orientação!)
      return {
        frames: [f1, f2, f0],
        frameRate: 14,
        repeat: 0,
        usouFallback: true,
        espelharX: dirInfo.espelharX,
        direcaoEfetiva: dirEfetiva
      };
    }

    if (estado === ESTADOS_ANIMACAO_CONTROLE.DANO) {
      return {
        frames: [f2, f0],
        frameRate: 10,
        repeat: 0,
        usouFallback: true,
        espelharX: dirInfo.espelharX,
        direcaoEfetiva: dirEfetiva
      };
    }

    if (estado === ESTADOS_ANIMACAO_CONTROLE.MORTE) {
      return {
        frames: [f0],
        frameRate: 4,
        repeat: 0,
        usouFallback: true,
        espelharX: dirInfo.espelharX,
        direcaoEfetiva: dirEfetiva
      };
    }

    return {
      frames: [f0],
      frameRate: 1,
      repeat: 0,
      usouFallback: true,
      espelharX: false,
      direcaoEfetiva: dirEfetiva
    };
  }

  chaveAnimacao(estado, direcao) {
    if (estado === ESTADOS_ANIMACAO_CONTROLE.CAMINHADA) {
      return `${this.prefixo}_andar_${direcao}`;
    }
    return `${this.prefixo}_${estado}_${direcao}`;
  }

  registrarAnimacoes() {
    const estados = Object.values(ESTADOS_ANIMACAO_CONTROLE);

    for (const estado of estados) {
      for (const dir of DIRECOES_PERSONAGEM) {
        const def = this.resolverDefinicaoAnimacao(estado, dir);
        const chave = this.chaveAnimacao(estado, dir);
        this.animacoesRegistradas.set(chave, { estado, direcao: dir, ...def });

        if (this.scene?.anims && typeof this.scene.anims.exists === 'function' && typeof this.scene.anims.create === 'function') {
          if (!this.scene.anims.exists(chave)) {
            this.scene.anims.create({
              key: chave,
              frames: def.frames.map((frame) => ({ key: this.chaveTextura, frame })),
              frameRate: def.frameRate,
              repeat: def.repeat
            });
          }
        }
      }
    }

    // Alias legado `${prefixo}_ataque` preservado para retrocompatibilidade com chamadas antigas
    const chaveAtaqueLegado = `${this.prefixo}_ataque`;
    const defAtaquePadrao = this.resolverDefinicaoAnimacao(ESTADOS_ANIMACAO_CONTROLE.ATAQUE, 'direita');
    this.animacoesRegistradas.set(chaveAtaqueLegado, {
      estado: ESTADOS_ANIMACAO_CONTROLE.ATAQUE,
      direcao: 'direita',
      ...defAtaquePadrao
    });
    if (this.scene?.anims && !this.scene.anims.exists?.(chaveAtaqueLegado)) {
      this.scene.anims.create?.({
        key: chaveAtaqueLegado,
        frames: defAtaquePadrao.frames.map((frame) => ({ key: this.chaveTextura, frame })),
        frameRate: defAtaquePadrao.frameRate,
        repeat: 0
      });
    }
  }

  podeTransicionarPara(novoEstado, forcar = false) {
    if (forcar) return true;
    if (this.morto && novoEstado !== ESTADOS_ANIMACAO_CONTROLE.MORTE) {
      return false;
    }
    // Dano não interrompe ataque nem morte
    if (
      novoEstado === ESTADOS_ANIMACAO_CONTROLE.DANO &&
      this.emAcaoBloqueante &&
      PRIORIDADE_ESTADO[this.estadoAtual] > PRIORIDADE_ESTADO.dano
    ) {
      return false;
    }
    // Parado/caminhada/corrida não interrompem ação bloqueante em andamento
    if (
      this.emAcaoBloqueante &&
      PRIORIDADE_ESTADO[novoEstado] < PRIORIDADE_ESTADO[this.estadoAtual]
    ) {
      return false;
    }
    return true;
  }

  aplicarAnimacaoNoSprite(sprite, estado, direcao, opcoes = {}) {
    const dir = DIRECOES_PERSONAGEM.includes(direcao) ? direcao : this.direcaoAtual || 'baixo';
    if (!this.podeTransicionarPara(estado, Boolean(opcoes.forcar))) {
      return {
        executada: false,
        motivo: `Estado "${estado}" bloqueado pelo estado ativo "${this.estadoAtual}".`,
        estadoAtual: this.estadoAtual,
        direcao: this.direcaoAtual
      };
    }

    if (dir === 'esquerda' || dir === 'direita') {
      this.ultimaOrientacaoHorizontal = dir;
    }

    const chave = this.chaveAnimacao(estado, dir);
    const meta = this.animacoesRegistradas.get(chave) || this.resolverDefinicaoAnimacao(estado, dir);

    this.estadoAtual = estado;
    this.direcaoAtual = dir;
    this.frameRelativoAtual = 0;

    if (estado === ESTADOS_ANIMACAO_CONTROLE.MORTE) {
      this.morto = true;
      this.emAcaoBloqueante = true;
    } else if (estado === ESTADOS_ANIMACAO_CONTROLE.ATAQUE || estado === ESTADOS_ANIMACAO_CONTROLE.DANO) {
      this.emAcaoBloqueante = true;
    } else {
      this.emAcaoBloqueante = false;
    }

    if (sprite) {
      sprite.setFlipX?.(Boolean(meta.espelharX));

      const podeTocarAnimPhaser =
        typeof sprite.play === 'function' &&
        Boolean(this.scene?.anims?.exists?.(chave));

      if (podeTocarAnimPhaser) {
        const ehLoop = estado === ESTADOS_ANIMACAO_CONTROLE.CAMINHADA || estado === ESTADOS_ANIMACAO_CONTROLE.CORRIDA;
        if (!ehLoop || sprite.anims?.currentAnim?.key !== chave) {
          sprite.play(chave, true);
        }
      } else {
        // Fallback seguro para sprites sem AnimationState (ex.: NPCs ou mocks simples)
        sprite.setFrame?.(meta.frames[0] ?? 0);
      }

      if (
        (estado === ESTADOS_ANIMACAO_CONTROLE.ATAQUE ||
          estado === ESTADOS_ANIMACAO_CONTROLE.DANO ||
          estado === ESTADOS_ANIMACAO_CONTROLE.MORTE) &&
        typeof opcoes.aoConcluir === 'function'
      ) {
        let concluido = false;
        const finalizar = () => {
          if (concluido) return;
          concluido = true;
          if (estado !== ESTADOS_ANIMACAO_CONTROLE.MORTE) {
            this.emAcaoBloqueante = false;
          }
          opcoes.aoConcluir({ estado, direcao: dir, usouFallback: meta.usouFallback });
        };

        if (podeTocarAnimPhaser && typeof sprite.once === 'function') {
          sprite.once('animationcomplete', finalizar);
        } else {
          finalizar();
        }
      }
    } else if (typeof opcoes.aoConcluir === 'function') {
      if (estado !== ESTADOS_ANIMACAO_CONTROLE.MORTE) this.emAcaoBloqueante = false;
      opcoes.aoConcluir({ estado, direcao: dir, usouFallback: meta.usouFallback });
    }

    return {
      executada: true,
      chaveAnimacao: chave,
      estado,
      estadoContrato: MAPA_ESTADO_PARA_CONTRATO[estado] || 'idle',
      direcao: dir,
      direcaoEfetiva: meta.direcaoEfetiva,
      espelharX: Boolean(meta.espelharX),
      usouFallback: Boolean(meta.usouFallback),
      frames: [...meta.frames],
      ordemCamadas: ORDEM_CAMADAS_POR_DIRECAO[dir] || ORDEM_CAMADAS_POR_DIRECAO.baixo
    };
  }

  reproduzirRepouso(sprite, direcao = this.direcaoAtual) {
    return this.aplicarAnimacaoNoSprite(sprite, ESTADOS_ANIMACAO_CONTROLE.PARADO, direcao);
  }

  reproduzirCaminhada(sprite, direcao = this.direcaoAtual) {
    return this.aplicarAnimacaoNoSprite(sprite, ESTADOS_ANIMACAO_CONTROLE.CAMINHADA, direcao);
  }

  reproduzirCorrida(sprite, direcao = this.direcaoAtual) {
    return this.aplicarAnimacaoNoSprite(sprite, ESTADOS_ANIMACAO_CONTROLE.CORRIDA, direcao);
  }

  reproduzirAtaque(sprite, aoConcluir = null, direcao = this.direcaoAtual) {
    return this.aplicarAnimacaoNoSprite(sprite, ESTADOS_ANIMACAO_CONTROLE.ATAQUE, direcao, {
      aoConcluir
    });
  }

  reproduzirDano(sprite, aoConcluir = null, direcao = this.direcaoAtual) {
    return this.aplicarAnimacaoNoSprite(sprite, ESTADOS_ANIMACAO_CONTROLE.DANO, direcao, {
      aoConcluir
    });
  }

  reproduzirMorte(sprite, aoConcluir = null, direcao = this.direcaoAtual) {
    return this.aplicarAnimacaoNoSprite(sprite, ESTADOS_ANIMACAO_CONTROLE.MORTE, direcao, {
      forcar: true,
      aoConcluir
    });
  }

  reviver(sprite, direcao = this.direcaoAtual) {
    this.morto = false;
    this.emAcaoBloqueante = false;
    return this.aplicarAnimacaoNoSprite(sprite, ESTADOS_ANIMACAO_CONTROLE.PARADO, direcao, {
      forcar: true
    });
  }

  /**
   * Atualiza a textura alvo do animador (ex.: troca procedural <-> modular) preservando
   * estado e direção atuais sem provocar deslocamento físico.
   */
  reconfigurarTextura(novaChaveTextura, opcoes = {}) {
    this.chaveTextura = novaChaveTextura;
    this.prefixo = opcoes.prefixo || `anim_${novaChaveTextura}`;
    if (opcoes.framesPorDirecao) this.framesPorDirecao = opcoes.framesPorDirecao;
    else this.framesPorDirecao = this.detectarFramesPorDirecao(novaChaveTextura, opcoes);
    this.totalFrames = opcoes.totalFrames || this.detectarTotalFrames(novaChaveTextura, this.framesPorDirecao);
    if (opcoes.direcoesDisponiveis) this.direcoesDisponiveis = [...opcoes.direcoesDisponiveis];
    if (opcoes.animacoesCustom !== undefined) {
      this.animacoesCustom = opcoes.animacoesCustom ? structuredClone(opcoes.animacoesCustom) : null;
    }
    if (opcoes.permiteEspelhamento !== undefined) {
      this.permiteEspelhamento = Boolean(opcoes.permiteEspelhamento);
    }
    this.animacoesRegistradas.clear();
    this.registrarAnimacoes();
  }

  obterEstadoSincronizado() {
    const estadoContrato = MAPA_ESTADO_PARA_CONTRATO[this.estadoAtual] || 'idle';
    return {
      estado: this.estadoAtual,
      animacao: ESTADOS_ANIMACAO_PERSONAGEM.includes(estadoContrato) ? estadoContrato : 'idle',
      direcao: this.direcaoAtual,
      frameIndex: this.frameRelativoAtual,
      morto: this.morto,
      ordemCamadas: ORDEM_CAMADAS_POR_DIRECAO[this.direcaoAtual] || ORDEM_CAMADAS_POR_DIRECAO.baixo
    };
  }
}
