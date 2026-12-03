import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { TacticalCombatEngine } from '../../systems/combat/TacticalCombatEngine.js';
import { WorldCombatBoardAdapter } from '../../systems/combat/WorldCombatBoardAdapter.js';
import { AmbushFormationResolver } from '../../systems/combat/AmbushFormationResolver.js';
import { WorldCombatOverlayRenderer } from '../../rendering/combat/WorldCombatOverlayRenderer.js';
import { CombatVFXManager } from '../../rendering/effects/CombatVFXManager.js';
import { DECISOES_FINALIZACAO } from '../../systems/combat/EnemyFinisherManager.js';

/**
 * Controlador de Combate Tático Integrado ao Mapa de Exploração:
 * - Apresenta imediatamente todo o grupo da emboscada/roubo ao redor do jogador
 * - Transiciona esses mesmos inimigos diretamente para o combate tático sobre o mapa real
 * - Mantém fonte única de verdade sincronizada de HP/Energia/Universal Features/Reações Especiais
 * - Trata morte (0 HP) com tela obrigatória de Derrota / Game Over + chance de "Não Abandonarei Meus Sonhos"
 * - Trata vitória com tela obrigatória de finalização e corpos saqueáveis persistentes.
 */
export class WorldCombatController {
  constructor(scene, servicos = {}) {
    this.scene = scene;
    this.bus = servicos.bus || null;
    this.playerService = servicos.playerService || null;
    this.hakiManager = servicos.hakiManager || null;
    this.worldEventManager = servicos.worldEventManager || null;
    this.enemyFinisherManager = servicos.enemyFinisherManager || null;
    this.enemyLootManager = servicos.enemyLootManager || null;

    this.formationResolver = new AmbushFormationResolver();
    this.overlay = new WorldCombatOverlayRenderer(
      scene,
      scene.textureFactory,
      scene.mapaAtual?.tamanhoTile || 32
    );
    this.vfxManager = new CombatVFXManager(scene, scene.mapaAtual?.tamanhoTile || 32);

    this.ativo = false;
    this.animando = false;
    this.aguardandoFinalizacao = false;
    this.aguardandoDerrota = false;
    this.emboscadaPendente = null;
    this.engine = null;
    this.boardAdapter = null;
    this.tipoEncontro = null;
    this.encontroDados = null;
    this.combateId = null;
    this.celulaHover = null;
    this.pointerHandlers = [];
  }

  estaAtivo() {
    return this.ativo;
  }

  sincronizarEstadoJogadorGlobal() {
    const uJogador = this.engine?.obterJogador?.();
    const estadoGlobal = this.playerService?.obterEstado?.();
    if (!uJogador || !estadoGlobal) return;

    estadoGlobal.hpMax = Math.max(estadoGlobal.hpMax, uJogador.hpMax || estadoGlobal.hpMax);
    estadoGlobal.hpAtual = Math.max(0, Math.min(estadoGlobal.hpMax, uJogador.hpAtual));
    estadoGlobal.energiaAtual = Math.max(0, Math.min(estadoGlobal.energiaMax, uJogador.energiaAtual));
    estadoGlobal.pontosSonho = uJogador.pontosSonho ?? estadoGlobal.pontosSonho;
    estadoGlobal.pontosSonhoMax = uJogador.pontosSonhoMax ?? estadoGlobal.pontosSonhoMax;
    estadoGlobal.surtoCuraDisponivel = uJogador.surtoCuraDisponivel !== false;
    estadoGlobal.reacoesEspeciaisUsos = structuredClone(uJogador.reacoesEspeciaisUsos || {});
    estadoGlobal.posturaReacao = uJogador.posturaReacao || estadoGlobal.posturaReacao;
    this.playerService.notificarAtualizacao();
  }

  renderizarCorposSalvosDoMapa(mapaId) {
    if (!this.enemyLootManager || !mapaId) return;
    const corpos = this.enemyLootManager.listarCorposNoMapa(mapaId);
    for (const corpo of corpos) {
      this.overlay.renderizarCorpoPersistente(corpo);
    }
  }

  normalizarUnidadesInimigas(unidadesBrutas = [], tipoEncontro = 'bando_pirata') {
    const prefixo = this.combateId || `emb_${Date.now()}`;
    return unidadesBrutas.map((ini, idx) => {
      const hpMax = Math.max(1, ini.hpMax || ini.hpAtual || 20);
      const mov = Math.max(1, ini.movimentoMax || ini.movimento || 5);
      return {
        ...ini,
        id: ini.id || `inimigo_${prefixo}_${idx + 1}`,
        nome: ini.nome || `Adversário ${idx + 1}`,
        lado: 'inimigo',
        hpMax,
        hpAtual: Math.max(1, Math.min(hpMax, ini.hpAtual ?? hpMax)),
        defesa: ini.defesa ?? 10,
        movimentoMax: mov,
        movimentoRestante: mov,
        danoBase: ini.danoBase ?? 6,
        acaoDisponivel: true,
        racaId: ini.racaId || 'humano',
        aparencia: ini.aparencia || {
          corPele: idx % 2 === 0 ? '#e0ac69' : '#f1c27d',
          corCabelo: '#0f172a',
          corRoupa: tipoEncontro === 'patrulha_marinha' ? '#f8fafc' : '#991b1b',
          corCalca: '#1e293b',
          acessorio: tipoEncontro === 'patrulha_marinha' ? 'bone_marinha' : 'bandana'
        },
        status: {
          esquivaGarantida: false,
          armamentoAtivo: false,
          atordoado: false,
          ...(ini.status || {})
        }
      };
    });
  }

  async apresentarGrupoEmboscada(encontro) {
    if (this.ativo || !encontro) return [];

    const mapa = this.scene.mapaAtual;
    const playerCtrl = this.scene.playerController;
    const jogadorEstado = this.playerService.obterEstado();
    const posJog = {
      x: playerCtrl?.tileX ?? jogadorEstado.posicaoIlha?.x ?? 60,
      y: playerCtrl?.tileY ?? jogadorEstado.posicaoIlha?.y ?? 60
    };

    const tipoEncontro = encontro?.grupo?.faccao === 'marinheiro' ? 'patrulha_marinha' : 'bando_pirata';
    const unidadesBase =
      Array.isArray(encontro.unidadesInimigas) && encontro.unidadesInimigas.length > 0
        ? this.normalizarUnidadesInimigas(structuredClone(encontro.unidadesInimigas), tipoEncontro)
        : this.normalizarUnidadesInimigas(
            new TacticalCombatEngine(10, 10).criarInimigos(jogadorEstado.faccao, tipoEncontro),
            tipoEncontro
          );

    const posicionados = this.formationResolver.posicionarInimigosAoRedor({
      mapaDados: mapa,
      collisionManager: this.scene.collisionManager,
      jogadorX: posJog.x,
      jogadorY: posJog.y,
      inimigos: unidadesBase
    });

    this.overlay.limparCombateAtivo();
    this.emboscadaPendente = {
      encontroId: encontro.id,
      tipoEncontro,
      posJog,
      inimigos: posicionados
    };

    await this.overlay.animarEntradaInimigos(posicionados);
    for (const ini of posicionados) {
      this.overlay.exibirTextoFlutuante(ini.x, ini.y, '❗', '#facc15');
    }

    return posicionados;
  }

  dispensarGrupoEmboscada() {
    if (this.ativo || !this.emboscadaPendente) return;
    this.emboscadaPendente = null;
    this.overlay.limparCombateAtivo();
  }

  async iniciarCombateNoMundo({
    tipoEncontro = 'patrulha_marinha',
    encontroDados = null,
    rng = Math.random
  } = {}) {
    if (this.ativo) return false;

    const mapa = this.scene.mapaAtual;
    const playerCtrl = this.scene.playerController;
    const jogadorEstado = this.playerService.obterEstado();
    const posJog = {
      x: playerCtrl?.tileX ?? jogadorEstado.posicaoIlha?.x ?? 60,
      y: playerCtrl?.tileY ?? jogadorEstado.posicaoIlha?.y ?? 60
    };

    this.ativo = true;
    this.animando = true;
    this.aguardandoFinalizacao = false;
    this.aguardandoDerrota = false;
    this.tipoEncontro = tipoEncontro;
    this.encontroDados = encontroDados;
    this.combateId = `wcmb_${Date.now()}`;

    playerCtrl?.definirBloqueioDialogo?.(true);

    this.boardAdapter = new WorldCombatBoardAdapter(
      mapa,
      this.scene.collisionManager,
      posJog,
      9
    );
    this.engine = new TacticalCombatEngine(mapa.largura, mapa.altura, this.boardAdapter);
    if (this.hakiManager) {
      this.engine.abilitySystem.hakiManager = this.hakiManager;
    }

    let inimigosPosicionados;
    const reutilizarEmboscada =
      this.emboscadaPendente &&
      Array.isArray(this.emboscadaPendente.inimigos) &&
      this.emboscadaPendente.inimigos.length > 0 &&
      (!encontroDados?.encontroId ||
        encontroDados.encontroId === this.emboscadaPendente.encontroId);

    if (reutilizarEmboscada) {
      inimigosPosicionados = structuredClone(this.emboscadaPendente.inimigos);
      this.emboscadaPendente = null;
    } else {
      this.emboscadaPendente = null;
      const inimigosBrutos =
        Array.isArray(encontroDados?.unidadesInimigas) && encontroDados.unidadesInimigas.length > 0
          ? structuredClone(encontroDados.unidadesInimigas)
          : this.engine.criarInimigos(jogadorEstado.faccao, tipoEncontro);

      const inimigosBase = this.normalizarUnidadesInimigas(inimigosBrutos, tipoEncontro);
      inimigosPosicionados = this.formationResolver.posicionarInimigosAoRedor({
        mapaDados: mapa,
        collisionManager: this.scene.collisionManager,
        jogadorX: posJog.x,
        jogadorY: posJog.y,
        inimigos: inimigosBase
      });
    }

    this.engine.iniciarBatalha(jogadorEstado, tipoEncontro, rng, inimigosPosicionados, {
      preservarTabuleiro: true,
      posicaoJogador: posJog
    });

    const inimigosEngine = this.engine.unidades.filter((u) => u.lado === 'inimigo');

    this.scene.cameraController?.definirZoom?.(1.6);
    this.scene.cameraController?.centralizarImediatamente?.(playerCtrl?.sprite);

    this.bus?.emit('combate:mundo_iniciado', {
      combateId: this.combateId,
      tipoEncontro,
      posicaoJogador: posJog,
      inimigos: inimigosEngine
    });
    this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
      mensagem: `⚔️ Combate tático iniciado no cenário atual (${mapa.nome}) contra ${inimigosEngine.length} inimigo(s)!`
    });

    if (reutilizarEmboscada && this.overlay.spritesInimigos.size === inimigosEngine.length) {
      for (const ini of inimigosEngine) {
        const reg = this.overlay.spritesInimigos.get(ini.id);
        if (reg) {
          reg.unidade = ini;
          this.overlay.sincronizarBarraHp(reg);
        } else {
          this.overlay.criarSpriteInimigo(ini);
        }
      }
    } else {
      this.overlay.limparCombateAtivo();
      await this.overlay.animarEntradaInimigos(inimigosEngine);
    }

    this.registrarEntradaPonteiro();
    this.animando = false;
    this.sincronizarEstadoJogadorGlobal();
    this.atualizarDestaquesVisuais();
    this.notificarUI();
    return true;
  }

  registrarEntradaPonteiro() {
    this.removerEntradaPonteiro();
    if (!this.scene?.input?.on) return;

    const resolverCoordsPonteiro = (pointer) => {
      const cam = this.scene?.cameras?.main;
      if (cam && typeof pointer?.positionToCamera === 'function') {
        const pt = pointer.positionToCamera(cam);
        return this.overlay.mundoParaTile(pt.x, pt.y);
      }
      return this.overlay.mundoParaTile(pointer.worldX, pointer.worldY);
    };

    const onMove = (pointer) => {
      if (!this.ativo || this.animando || this.aguardandoFinalizacao || this.aguardandoDerrota) return;
      const { gx, gy } = resolverCoordsPonteiro(pointer);
      if (!this.celulaHover || this.celulaHover.gx !== gx || this.celulaHover.gy !== gy) {
        this.celulaHover = { gx, gy };
        this.atualizarDestaquesVisuais();
      }
    };

    const onDown = (pointer) => {
      if (!this.ativo || this.animando || this.aguardandoFinalizacao || this.aguardandoDerrota) return;
      const { gx, gy } = resolverCoordsPonteiro(pointer);
      this.executarCliqueCelula(gx, gy);
    };

    this.scene.input.on('pointermove', onMove);
    this.scene.input.on('pointerdown', onDown);
    this.pointerHandlers = [
      () => this.scene.input.off('pointermove', onMove),
      () => this.scene.input.off('pointerdown', onDown)
    ];
  }

  removerEntradaPonteiro() {
    while (this.pointerHandlers.length > 0) {
      this.pointerHandlers.pop()();
    }
  }

  selecionarAcao(tipo, dados = null) {
    if (!this.ativo || this.animando || this.aguardandoFinalizacao || this.aguardandoDerrota) return;
    if (this.engine.turnoAtual !== 'jogador') return;
    this.engine.selecionarAcao(tipo, dados);
    this.atualizarDestaquesVisuais();
  }

  alternarPontoSonho() {
    if (!this.ativo || this.animando || this.aguardandoFinalizacao || this.aguardandoDerrota) return null;
    const res = this.engine.alternarPontoSonho();
    const uJog = this.engine.obterJogador();
    if (res?.sucesso && res.ativo && uJog) {
      this.overlay.exibirTextoFlutuante(uJog.x, uJog.y, '🌟 SONHO +1d6', '#facc15');
    }
    if (res?.log) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.log });
    }
    this.sincronizarEstadoJogadorGlobal();
    this.notificarUI();
    return res;
  }

  executarSurtoCura() {
    if (!this.ativo || this.animando || this.aguardandoFinalizacao || this.aguardandoDerrota) return null;
    const res = this.engine.executarSurtoCura();
    const uJog = this.engine.obterJogador();
    if (res?.sucesso && uJog) {
      this.overlay.exibirTextoFlutuante(uJog.x, uJog.y, `+${res.curaReal} HP (SURTO)`, '#22c55e');
    }
    if (res?.log) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.log });
    }
    this.sincronizarEstadoJogadorGlobal();
    this.notificarUI();
    return res;
  }

  usarDial(dialId) {
    if (!this.ativo || this.animando || this.aguardandoFinalizacao || this.aguardandoDerrota) return null;
    const res = this.engine.usarDial(dialId);
    const uJog = this.engine.obterJogador();
    if (res?.sucesso && uJog) {
      this.overlay.exibirTextoFlutuante(uJog.x, uJog.y, `${res.dial?.icone || '🐚'} ${res.dial?.nome || 'DIAL'}!`, '#38bdf8');
      this.sincronizarEstadoJogadorGlobal();
    }
    for (const msg of res?.logs || []) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: msg });
    }
    this.atualizarDestaquesVisuais();
    this.notificarUI();
    return res;
  }

  prepararAbsorcaoDial(dialId) {
    if (!this.ativo || this.animando) return null;
    const res = this.engine.prepararAbsorcaoDial(dialId);
    if (res?.mensagem || res?.motivo) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
    }
    this.notificarUI();
    return res;
  }

  ativarSulong() {
    if (!this.ativo || this.animando || this.aguardandoFinalizacao || this.aguardandoDerrota) return null;
    const res = this.engine.ativarSulong();
    const uJog = this.engine.obterJogador();
    if (res?.sucesso && uJog) {
      this.overlay.exibirTextoFlutuante(uJog.x, uJog.y, '🌙 SULONG!', '#e0f2fe');
    }
    if (res?.log) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.log });
    }
    this.atualizarDestaquesVisuais();
    this.notificarUI();
    return res;
  }

  definirPosturaReacao(postura) {
    if (!this.ativo || !this.engine) return false;
    const ok = this.engine.definirPosturaReacao(postura);
    if (ok) {
      this.sincronizarEstadoJogadorGlobal();
      this.notificarUI();
    }
    return ok;
  }

  atualizarDestaquesVisuais() {
    if (!this.ativo || !this.engine || this.animando || this.aguardandoFinalizacao || this.aguardandoDerrota) {
      this.overlay.limparDestaques();
      return;
    }
    if (this.engine.turnoAtual !== 'jogador') {
      this.overlay.limparDestaques();
      return;
    }

    const validas = this.engine.calcularCelulasValidas();
    const modo = this.engine.acaoSelecionada?.tipo || 'mover';
    this.overlay.renderizarAlcance(validas, modo, this.celulaHover);
  }

  async executarCliqueCelula(gx, gy) {
    if (!this.ativo || this.animando || this.aguardandoFinalizacao || this.aguardandoDerrota) return;
    if (this.engine.turnoAtual !== 'jogador') return;
    const uJogAtual = this.engine.obterJogador();
    if (!uJogAtual || uJogAtual.hpAtual <= 0) return;

    const hpAntes = new Map(this.engine.unidades.map((u) => [u.id, u.hpAtual]));
    const resultado = this.engine.executarJogadaCelula(gx, gy);
    if (!resultado.executada) {
      if (resultado.logs?.length) {
        resultado.logs.forEach((msg) => this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: msg }));
      }
      return;
    }

    this.animando = true;
    this.overlay.limparDestaques();

    try {
      if (resultado.tipo === 'mover') {
        const playerCtrl = this.scene.playerController;
        const caminho = resultado.caminho || [{ x: gx, y: gy }];
        await this.overlay.animarPassosSprite(
          playerCtrl?.sprite,
          caminho,
          (_passo, dir) => {
            if (playerCtrl) {
              playerCtrl.direcao = dir;
              playerCtrl.animations?.reproduzirCaminhada?.(playerCtrl.sprite, dir);
            }
          },
          105
        );
        if (playerCtrl) {
          playerCtrl.tileX = gx;
          playerCtrl.tileY = gy;
          playerCtrl.animations?.reproduzirRepouso?.(playerCtrl.sprite, playerCtrl.direcao);
          playerCtrl.atualizarProfundidade?.();
          this.playerService.atualizarPosicaoIlha(this.scene.mapaAtual.id, gx, gy, playerCtrl.direcao);
        }
      } else {
        if (this.scene.playerController?.animations?.reproduzirAtaque) {
          await new Promise((resolve) => {
            let resolvido = false;
            const concluir = () => {
              if (resolvido) return;
              resolvido = true;
              this.scene.playerController.animations.reproduzirRepouso(
                this.scene.playerController.sprite,
                this.scene.playerController.direcao
              );
              resolve();
            };
            this.scene.playerController.animations.reproduzirAtaque(
              this.scene.playerController.sprite,
              concluir,
              this.scene.playerController.direcao
            );
            setTimeout(concluir, 260);
          });
        }

        if (resultado.vfx) {
          await this.vfxManager.reproduzir({
            tipo: resultado.vfx.tipo,
            origem: resultado.vfx.origem,
            destino: resultado.vfx.destino,
            cores: resultado.vfx.cores
          });
        }

        // Anima reações especiais de chefe (ex: Passo Relâmpago ou Aparar/Contra-Ataque)
        for (const rChefe of resultado.reacoesChefes || []) {
          const regChefe = this.overlay.spritesInimigos.get(rChefe.chefeId);
          if (regChefe && rChefe.novaPosicao) {
            await this.overlay.animarPassosSprite(
              regChefe.sprite,
              [rChefe.novaPosicao],
              () => this.overlay.sincronizarBarraHp(regChefe),
              90
            );
            this.overlay.sincronizarBarraHp(regChefe);
          }
          const alvoCoord = regChefe?.unidade || uJogAtual;
          if (rChefe.textoFlutuante && alvoCoord) {
            this.overlay.exibirTextoFlutuante(
              alvoCoord.x,
              alvoCoord.y,
              rChefe.textoFlutuante,
              rChefe.corTexto || '#f59e0b'
            );
          }
        }

        for (const u of this.engine.unidades) {
          const diff = u.hpAtual - (hpAntes.get(u.id) ?? u.hpAtual);
          if (diff < 0) this.overlay.exibirTextoFlutuante(u.x, u.y, `${diff} HP`, '#ef4444');
          else if (diff > 0) this.overlay.exibirTextoFlutuante(u.x, u.y, `+${diff} HP`, '#22c55e');
        }
        this.overlay.sincronizarTodosInimigos();
      }
    } finally {
      this.animando = false;
    }

    this.sincronizarEstadoJogadorGlobal();
    (resultado.logs || []).forEach((msg) => this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: msg }));

    if (this.verificarEncerramento()) return;

    this.atualizarDestaquesVisuais();
    this.notificarUI();
  }

  async encerrarTurnoJogador() {
    if (!this.ativo || this.animando || this.aguardandoFinalizacao || this.aguardandoDerrota) return;
    if (this.engine.turnoAtual !== 'jogador') return;

    this.animando = true;
    this.overlay.limparDestaques();

    try {
      const { acoesInimigos } = this.engine.processarTurnoInimigos();
      for (const acao of acoesInimigos) {
        const reg = this.overlay.spritesInimigos.get(acao.inimigoId);
        if (reg && Array.isArray(acao.passos) && acao.passos.length > 0) {
          await this.overlay.animarPassosSprite(
            reg.sprite,
            acao.passos,
            () => this.overlay.sincronizarBarraHp(reg),
            110
          );
          this.overlay.sincronizarBarraHp(reg);
        }

        if (acao.ataque) {
          const uJog = this.engine.obterJogador();
          const reacao = acao.ataque.reacaoEspecial;

          if (acao.ataque.esquivado) {
            if (uJog) this.overlay.exibirTextoFlutuante(uJog.x, uJog.y, 'ESQUIVA!', '#38bdf8');
          } else {
            await this.vfxManager.reproduzir({
              tipo: 'projetil',
              origem: acao.ataque.origem,
              destino: acao.ataque.destino,
              cores: ['#ef4444', '#fca5a5']
            });
          }

          if (reacao?.disparada) {
            if (reacao.novaPosicao && this.scene.playerController?.sprite) {
              const playerCtrl = this.scene.playerController;
              await this.overlay.animarPassosSprite(
                playerCtrl.sprite,
                [reacao.novaPosicao],
                (_passo, dir) => {
                  playerCtrl.direcao = dir;
                },
                90
              );
              playerCtrl.tileX = reacao.novaPosicao.x;
              playerCtrl.tileY = reacao.novaPosicao.y;
              playerCtrl.atualizarProfundidade?.();
              this.playerService.atualizarPosicaoIlha(
                this.scene.mapaAtual.id,
                reacao.novaPosicao.x,
                reacao.novaPosicao.y,
                playerCtrl.direcao
              );
            }

            if (uJog && reacao.textoFlutuante) {
              this.overlay.exibirTextoFlutuante(
                uJog.x,
                uJog.y,
                reacao.textoFlutuante,
                reacao.corTexto || '#38bdf8'
              );
            }
            if (reacao.danoContraAtaque && reg?.unidade) {
              this.overlay.exibirTextoFlutuante(
                reg.unidade.x,
                reg.unidade.y,
                `-${reacao.danoContraAtaque} HP`,
                '#facc15'
              );
              this.overlay.sincronizarBarraHp(reg);
            }
          }

          if (!acao.ataque.esquivado && uJog && acao.ataque.dano > 0) {
            this.scene.playerController?.reproduzirDanoVisual?.();
            this.overlay.exibirTextoFlutuante(uJog.x, uJog.y, `-${acao.ataque.dano} HP`, '#ef4444');
          }
          this.sincronizarEstadoJogadorGlobal();
          this.notificarUI();
        }

        (acao.logs || []).forEach((msg) => this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: msg }));
      }
    } finally {
      this.animando = false;
    }

    this.sincronizarEstadoJogadorGlobal();
    this.overlay.sincronizarTodosInimigos();
    if (this.verificarEncerramento()) return;

    this.atualizarDestaquesVisuais();
    this.notificarUI();
  }

  reviverEmCombate(logMensagem) {
    this.aguardandoDerrota = false;
    if (typeof this.scene.playerController?.reviverVisual === 'function') {
      this.scene.playerController.reviverVisual();
    } else {
      const sprJog = this.scene.playerController?.sprite;
      if (sprJog) {
        sprJog.setAngle?.(0);
        sprJog.setAlpha?.(1);
        sprJog.clearTint?.();
      }
    }

    const uJog = this.engine.obterJogador();
    if (uJog) {
      this.overlay.exibirTextoFlutuante(uJog.x, uJog.y, '🔥 +1 HP!', '#facc15');
    }

    this.registrarEntradaPonteiro();
    this.sincronizarEstadoJogadorGlobal();
    if (logMensagem) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: logMensagem });
    }
    this.atualizarDestaquesVisuais();
    this.notificarUI();
  }

  verificarEncerramento() {
    const fim = this.engine.avaliarResultadoBatalha();
    if (!fim.encerrada) return false;

    const uJogador = this.engine.obterJogador();
    const estadoGlobal = this.playerService.obterEstado();

    if (fim.vitoria) {
      estadoGlobal.hpAtual = Math.max(1, Math.min(estadoGlobal.hpMax, uJogador.hpAtual));
      estadoGlobal.energiaAtual = Math.max(0, Math.min(estadoGlobal.energiaMax, uJogador.energiaAtual));
      estadoGlobal.pontosSonho = uJogador.pontosSonho ?? estadoGlobal.pontosSonho;
      estadoGlobal.surtoCuraDisponivel = uJogador.surtoCuraDisponivel !== false;
      estadoGlobal.reacoesEspeciaisUsos = structuredClone(uJogador.reacoesEspeciaisUsos || {});
      estadoGlobal.berries += fim.berriesGanhos;
      this.playerService.concederXp(fim.xpGanho);
      this.playerService.notificarAtualizacao();

      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
        mensagem: `🏆 VITÓRIA! +${fim.xpGanho} XP e +฿ ${fim.berriesGanhos}!`
      });

      const inimigosDerrotados = this.engine.unidades.filter((u) => u.lado === 'inimigo');
      this.aguardandoFinalizacao = true;
      this.overlay.limparDestaques();
      this.removerEntradaPonteiro();

      this.bus?.emit('combate:finalizacao_solicitada', {
        combateId: this.combateId,
        tipoEncontro: this.tipoEncontro,
        encontroDados: this.encontroDados,
        inimigosDerrotados: structuredClone(inimigosDerrotados),
        confirmarDecisoes: (decisoesPorInimigo) => this.confirmarFinalizacao(decisoesPorInimigo)
      });
      return true;
    }

    // DERROTA / MORTE REAL DO JOGADOR (0 HP)
    estadoGlobal.hpAtual = 0;
    estadoGlobal.energiaAtual = Math.max(0, uJogador?.energiaAtual ?? 0);
    estadoGlobal.pontosSonho = uJogador?.pontosSonho ?? estadoGlobal.pontosSonho;
    this.playerService.notificarAtualizacao();

    this.aguardandoDerrota = true;
    this.overlay.limparDestaques();
    this.removerEntradaPonteiro();

    if (typeof this.scene.playerController?.reproduzirMorteVisual === 'function') {
      this.scene.playerController.reproduzirMorteVisual();
    } else {
      const sprJog = this.scene.playerController?.sprite;
      if (sprJog) {
        sprJog.setAngle?.(90);
        sprJog.setAlpha?.(0.75);
        sprJog.setTint?.(0xef4444);
      }
    }
    if (uJogador) {
      this.overlay.exibirTextoFlutuante(uJogador.x, uJogador.y, '☠️ DERROTADO!', '#ef4444');
    }

    this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
      mensagem: `☠️ ${estadoGlobal.nome} caiu em combate com 0 HP!`
    });

    const algoz = this.engine.unidades.find((u) => u.lado === 'inimigo' && u.hpAtual > 0);
    this.bus?.emit('combate:jogador_derrotado', {
      combateId: this.combateId,
      tipoEncontro: this.tipoEncontro,
      nomeJogador: estadoGlobal.nome,
      derrotadoPor: algoz?.nome || 'Forças Hostis',
      podeTentarNaoDesisto: !uJogador?.naoDesistoTentadoNoCombate,
      pontosSonho: uJogador?.pontosSonho || 0,
      tentarNaoAbandonarSonhos: () => {
        const res = this.engine.tentarNaoAbandonarSonhos();
        if (res.sucesso) {
          this.reviverEmCombate(res.log);
        } else if (res.log) {
          this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: res.log });
        }
        return res;
      },
      usarPontoSonhoParaSobreviver: () => {
        const res = this.engine.usarPontoSonhoParaSobreviver();
        if (res.sucesso) {
          this.reviverEmCombate(res.log);
        }
        return res;
      },
      resolverDerrota: (acao) => this.resolverDerrotaJogador(acao)
    });
    return true;
  }

  resolverDerrotaJogador(acao = 'ressurgir_vila') {
    if (!this.aguardandoDerrota) return false;

    const estadoGlobal = this.playerService.obterEstado();
    const sprJog = this.scene.playerController?.sprite;
    if (sprJog) {
      sprJog.setAngle?.(0);
      sprJog.setAlpha?.(1);
      sprJog.clearTint?.();
    }

    if (acao === 'ressurgir_vila') {
      const perdaBerries = Math.min(1000, Math.floor((estadoGlobal.berries || 0) * 0.2));
      estadoGlobal.berries = Math.max(0, (estadoGlobal.berries || 0) - perdaBerries);
      estadoGlobal.hpAtual = Math.max(1, Math.ceil(estadoGlobal.hpMax * 0.5));
      estadoGlobal.energiaAtual = Math.max(10, Math.ceil(estadoGlobal.energiaMax * 0.5));
      estadoGlobal.surtoCuraDisponivel = true;
      estadoGlobal.reacoesEspeciaisUsos = {};

      const padraoVila = this.scene.mapaAtual?.pontosEntrada?.padrao || { x: 60, y: 60 };
      const playerCtrl = this.scene.playerController;
      if (playerCtrl) {
        const tam = this.scene.mapaAtual?.tamanhoTile || 32;
        if (typeof playerCtrl.reviverVisual === 'function') {
          playerCtrl.reviverVisual();
        }
        if (typeof playerCtrl.posicionarNoTile === 'function') {
          playerCtrl.posicionarNoTile(padraoVila.x, padraoVila.y);
        } else {
          playerCtrl.tileX = padraoVila.x;
          playerCtrl.tileY = padraoVila.y;
          playerCtrl.sprite?.setPosition?.(padraoVila.x * tam + tam / 2, padraoVila.y * tam + tam / 2);
          playerCtrl.atualizarProfundidade?.();
        }
        if (this.scene.usaStreamingChunks && this.scene.regionLoader) {
          this.scene.regionLoader.sincronizarRegiao(this.scene.mapaAtual, padraoVila.x, padraoVila.y, 2);
        }
        this.scene.cameraController?.centralizarImediatamente?.(playerCtrl.sprite);
      }
      this.playerService.atualizarPosicaoIlha(this.scene.mapaAtual?.id || 'foosha_village', padraoVila.x, padraoVila.y);
      this.playerService.notificarAtualizacao();

      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
        mensagem:
          perdaBerries > 0
            ? `🏥 Você foi resgatado e acordou na vila (-฿ ${perdaBerries.toLocaleString('pt-BR')}, HP em ${estadoGlobal.hpAtual}/${estadoGlobal.hpMax}).`
            : `🏥 Você foi resgatado e acordou na vila (HP em ${estadoGlobal.hpAtual}/${estadoGlobal.hpMax}).`
      });
    }

    this.concluirCombateERetornarExploracao(false);
    return true;
  }

  async confirmarFinalizacao(decisoesPorInimigo = {}) {
    if (!this.aguardandoFinalizacao) return false;

    const jogador = this.playerService.obterEstado();
    const mapaId = this.scene.mapaAtual?.id || 'foosha_village';
    const inimigos = this.engine.unidades.filter((u) => u.lado === 'inimigo');

    for (const ini of inimigos) {
      const decisao = decisoesPorInimigo[ini.id] || DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE;
      this.enemyFinisherManager?.aplicarDecisao(ini, decisao, {
        combateId: this.combateId,
        ilhaId: mapaId,
        tipoEncontro: this.tipoEncontro,
        jogador
      });

      const corpoRegistrado =
        this.enemyLootManager &&
        (decisao === DECISOES_FINALIZACAO.MATAR || decisao === DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE)
          ? this.enemyLootManager.registrarCorpoDerrotado({
              mapaId,
              combateId: this.combateId,
              inimigo: ini,
              estadoFinal: decisao
            })
          : null;

      await this.overlay.aplicarVisualFinalizacao(ini.id, decisao, corpoRegistrado);
    }

    this.concluirCombateERetornarExploracao(true);
    return true;
  }

  concluirCombateERetornarExploracao(vitoria) {
    this.ativo = false;
    this.animando = false;
    this.aguardandoFinalizacao = false;
    this.aguardandoDerrota = false;
    this.emboscadaPendente = null;
    this.removerEntradaPonteiro();
    this.overlay.limparCombateAtivo();
    this.boardAdapter?.limparTemporarios?.();

    this.worldEventManager?.registrarPosCombate?.();
    this.scene.cameraController?.definirZoom?.(1.5);
    this.scene.playerController?.definirBloqueioDialogo?.(false);
    this.scene.playerController?.sincronizarEstadoEAlvo?.();

    this.bus?.emit(EVENTOS_JOGO.COMBATE_ENCERRADO, {
      vitoria,
      tipoEncontro: this.tipoEncontro,
      encontroDados: this.encontroDados,
      integradoNoMundo: true
    });
    this.bus?.emit('combate:mundo_encerrado', { vitoria });
  }

  notificarUI() {
    if (!this.engine) return;
    this.bus?.emit(EVENTOS_JOGO.COMBATE_ESTADO_ATUALIZADO, {
      turno: this.engine.turnoAtual,
      jogador: this.engine.obterJogador(),
      unidades: this.engine.unidades,
      integradoNoMundo: true
    });
  }

  destruir() {
    this.removerEntradaPonteiro();
    this.emboscadaPendente = null;
    this.overlay.limparTudo();
    this.ativo = false;
    this.aguardandoFinalizacao = false;
    this.aguardandoDerrota = false;
  }
}
