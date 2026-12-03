import Phaser from 'phaser';
import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { PlayerAnimations } from './PlayerAnimations.js';
import { PlayerInteractions } from './PlayerInteractions.js';
import { CharacterPhysicalAnchorService } from '../character/CharacterPhysicalAnchorService.js';

const DELTAS_DIRECAO = Object.freeze({
  cima: { dx: 0, dy: -1 },
  baixo: { dx: 0, dy: 1 },
  esquerda: { dx: -1, dy: 0 },
  direita: { dx: 1, dy: 0 }
});

/**
 * Controla o personagem jogável em top-down (Etapa 24.3):
 * - Separação estrita entre posição física (pés / colisão 1x1 / interação / Y-Sort)
 *   e representação visual (origem do sprite, rig, formato corporal e escala) via CharacterPhysicalAnchorService
 * - Movimentação suave interpolada entre tiles, colisão em grid e controles preservados
 * - Animações direcionais (parado, caminhada, corrida, ataque, dano e morte) com fallback seguro
 * - Troca segura entre spritesheet procedural e modular sem deslocar a posição física.
 */
export class PlayerController {
  constructor(scene, opcoes) {
    this.scene = scene;
    this.mapa = opcoes.mapa;
    this.collisionManager = opcoes.collisionManager;
    this.playerService = opcoes.playerService;
    this.textureFactory = opcoes.textureFactory;
    this.bus = opcoes.bus;
    this.interactions = new PlayerInteractions(opcoes.interactionManager);
    this.anchorService =
      opcoes.anchorService ||
      new CharacterPhysicalAnchorService({ tamanhoTile: opcoes.mapa?.tamanhoTile || 32 });
    this.depthResolver = this.anchorService.depthResolver;

    const estado = this.playerService.obterEstado();
    const posInicial = opcoes.posicaoInicial || estado.posicaoIlha || this.mapa.pontosEntrada.padrao;

    this.tileX = posInicial.x;
    this.tileY = posInicial.y;
    this.direcao = estado.direcao || 'baixo';
    this.ultimaOrientacaoHorizontal =
      this.direcao === 'direita' ? 'direita' : 'esquerda';
    this.movendo = false;
    this.atacando = false;
    this.emDano = false;
    this.morto = false;
    this.correndo = false;
    this.bloqueadoPorDialogo = false;
    this.bloqueadoPorCarregamento = false;
    this.direcaoDpadPressionada = null;
    this.ultimoDisparoInteracaoMs = 0;
    this.bloqueioTransicaoAteMs = Date.now() + 300;

    const racaId = estado.raca?.id || estado.aparencia?.anatomia?.racaId || estado.aparencia?.racaId || 'humano';
    const ap = estado.aparencia || {};
    const assinaturaAparencia = [
      racaId,
      ap.corPeleId || ap.corPele || 'padrao',
      ap.cabeloId || 'cabelo',
      ap.corCabelo || 'preto',
      ap.vestuario?.top?.id || ap.corRoupa || 'top',
      ap.vestuario?.bottom?.id || ap.corCalca || 'bottom',
      ap.vestuario?.accessory?.id || ap.acessorio || 'acc'
    ]
      .join('_')
      .replace(/[^a-zA-Z0-9_-]/g, '');

    this.chaveTexturaAtual = `player_sprite_${assinaturaAparencia}`;
    opcoes.textureFactory.gerarSpritesheetPersonagem(this.chaveTexturaAtual, ap, racaId);

    this.perfilFisico = this.anchorService.resolverPerfilPersonagem({
      aparencia: ap,
      racaId,
      modoVisual: opcoes.modoVisual || 'procedural'
    });

    const fisicaInicial = this.anchorService.calcularPosicaoFisica(
      this.tileX,
      this.tileY,
      this.mapa.tamanhoTile
    );

    this.sprite = this.scene.add.sprite(
      fisicaInicial.peMundoX,
      fisicaInicial.peMundoY,
      this.chaveTexturaAtual,
      0
    );
    this.sincronizarAncoraSprite();

    const possuiAssimetria = Boolean(
      (ap.cabecaERosto?.marcasFaciais || []).includes('marca_cicatriz_olho') ||
        ap.acessoriosEEquipamentos?.eyewear?.id === 'eye_tapa_olho'
    );

    this.animations = new PlayerAnimations(this.scene, this.chaveTexturaAtual, {
      modoVisual: this.perfilFisico.modoVisual,
      direcaoInicial: this.direcao,
      possuiCamadaAssimetrica: possuiAssimetria
    });
    this.animations.reproduzirRepouso(this.sprite, this.direcao);

    this.configurarControles();
    this.sincronizarEstadoEAlvo();
  }

  /**
   * Retorna a referência física imutável (pés, centro de colisão e área 1x1 tile) do protagonista.
   */
  obterPosicaoFisica() {
    return this.anchorService.calcularPosicaoFisica(
      this.tileX,
      this.tileY,
      this.mapa?.tamanhoTile || 32
    );
  }

  /**
   * Resolve uma âncora do rig (`arma`, `maoPrincipal`, `cabeca`, `costas`, `pes`, etc.)
   * em coordenadas reais de mundo, acompanhando direção e animação atuais.
   */
  obterAncoraMundo(ponto = 'arma', categoriaPeca = null) {
    const estadoAnim = this.animations?.obterEstadoSincronizado?.() || {
      animacao: 'idle',
      direcao: this.direcao,
      frameIndex: 0
    };
    return this.anchorService.resolverAncoraNoMundo({
      tileX: this.tileX,
      tileY: this.tileY,
      perfil: this.perfilFisico,
      ponto,
      direcao: this.direcao,
      animacao: estadoAnim.animacao,
      frameIndex: estadoAnim.frameIndex,
      categoriaPeca,
      tamanhoTile: this.mapa?.tamanhoTile || 32
    });
  }

  sincronizarAncoraSprite() {
    return this.anchorService.aplicarNoSprite(
      this.sprite,
      this.tileX,
      this.tileY,
      this.perfilFisico,
      {
        tamanhoTile: this.mapa?.tamanhoTile || 32,
        deslocamentoProfundidade: 0.004
      }
    );
  }

  /**
   * Posiciona o protagonista diretamente em um tile (ex.: ressurgimento ou teletransporte)
   * usando estritamente a âncora física dos pés.
   */
  posicionarNoTile(tileX, tileY, direcao = null) {
    this.tileX = tileX;
    this.tileY = tileY;
    if (direcao) this.direcao = direcao;
    return this.sincronizarAncoraSprite();
  }

  /**
   * Alterna a spritesheet do protagonista (ex.: procedural 32x32 <-> modular 64x64/64x72)
   * mantendo 100% estáveis `tileX`, `tileY`, `(peMundoX, peMundoY)` e área de colisão.
   */
  trocarSpritesheet(novaChaveTextura, metadadosVisual = {}) {
    if (!novaChaveTextura || !this.sprite) return false;

    const estado = this.playerService?.obterEstado?.() || {};
    const ap = metadadosVisual.aparencia || estado.aparencia || {};
    const racaId = metadadosVisual.racaId || estado.raca?.id || ap.racaId || 'humano';

    this.chaveTexturaAtual = novaChaveTextura;
    this.perfilFisico = this.anchorService.resolverPerfilPersonagem({
      aparencia: ap,
      racaId,
      rigId: metadadosVisual.rigId,
      formatoCorpo: metadadosVisual.formatoCorpo,
      modoVisual: metadadosVisual.modoVisual || 'procedural',
      frameWidth: metadadosVisual.frameWidth,
      frameHeight: metadadosVisual.frameHeight,
      escalaRender: metadadosVisual.escalaRender,
      ancoraFisica: metadadosVisual.ancoraFisica
    });

    this.sprite.setTexture?.(novaChaveTextura, 0);
    this.sincronizarAncoraSprite();

    this.animations?.reconfigurarTextura?.(novaChaveTextura, {
      modoVisual: this.perfilFisico.modoVisual,
      direcaoInicial: this.ultimaOrientacaoHorizontal,
      framesPorDirecao: metadadosVisual.framesPorDirecao,
      totalFrames: metadadosVisual.totalFrames,
      direcoesDisponiveis: metadadosVisual.direcoesDisponiveis,
      animacoesCustom: metadadosVisual.animacoesCustom,
      permiteEspelhamento: metadadosVisual.permiteEspelhamento
    });

    if (!this.morto) {
      this.animations?.reproduzirRepouso?.(this.sprite, this.direcao);
    }
    return true;
  }

  atualizarProfundidade() {
    this.sprite.setDepth(this.anchorService.calcularProfundidadeYSort(this.tileY, 0.004));
  }

  configurarControles() {
    if (!this.scene.input?.keyboard) return;

    this.cursores = this.scene.input.keyboard.createCursorKeys();
    this.teclasWasd = this.scene.input.keyboard.addKeys({
      cima: Phaser.Input.Keyboard.KeyCodes.W,
      baixo: Phaser.Input.Keyboard.KeyCodes.S,
      esquerda: Phaser.Input.Keyboard.KeyCodes.A,
      direita: Phaser.Input.Keyboard.KeyCodes.D,
      interagir: Phaser.Input.Keyboard.KeyCodes.E,
      espaco: Phaser.Input.Keyboard.KeyCodes.SPACE,
      atacar: Phaser.Input.Keyboard.KeyCodes.F
    });

    this.teclasWasd.interagir.on('down', () => this.tentarInteragir());
    this.teclasWasd.espaco.on('down', () => this.tentarInteragir());
    this.teclasWasd.atacar.on('down', () => this.executarAtaqueBasicoVisual());
  }

  definirBloqueioDialogo(bloqueado) {
    this.bloqueadoPorDialogo = bloqueado;
    if (bloqueado && !this.movendo && !this.atacando && !this.morto) {
      this.animations.reproduzirRepouso(this.sprite, this.direcao);
    }
  }

  definirBloqueioCarregamento(bloqueado) {
    this.bloqueadoPorCarregamento = Boolean(bloqueado);
    if (this.bloqueadoPorCarregamento && !this.movendo && !this.atacando && !this.morto) {
      this.animations.reproduzirRepouso(this.sprite, this.direcao);
    }
  }

  definirDirecaoExterna(direcao) {
    this.direcaoDpadPressionada = direcao;
  }

  estaBloqueadoPorUi() {
    return Boolean(
      this.bloqueadoPorDialogo ||
        this.bloqueadoPorCarregamento ||
        this.morto ||
        this.scene.registry?.get('menuNavigator')?.estaAtivo?.()
    );
  }

  tentarInteragir(ignorarBloqueioInicial = false) {
    if (this.movendo || this.atacando || this.estaBloqueadoPorUi()) return;
    const agora = Date.now();
    if (!ignorarBloqueioInicial && agora < this.bloqueioTransicaoAteMs) return;
    if (agora - this.ultimoDisparoInteracaoMs < 220) return;
    this.ultimoDisparoInteracaoMs = agora;
    this.interactions.executarInteracao();
  }

  executarAtaqueBasicoVisual() {
    if (this.movendo || this.atacando || this.estaBloqueadoPorUi()) return;
    this.atacando = true;
    this.animations.reproduzirAtaque(
      this.sprite,
      () => {
        this.atacando = false;
        if (!this.morto) {
          this.animations.reproduzirRepouso(this.sprite, this.direcao);
        }
      },
      this.direcao
    );
  }

  reproduzirDanoVisual(direcao = this.direcao, aoConcluir = null) {
    if (this.morto || this.atacando) {
      aoConcluir?.({ executada: false });
      return { executada: false };
    }
    this.emDano = true;

    // Deslocamento procedural temporário para trás (oposto à orientação horizontal), sem sprite adicional
    const orientHoriz =
      direcao === 'direita' || direcao === 'esquerda'
        ? direcao
        : this.ultimaOrientacaoHorizontal || 'esquerda';
    const recuoPx = orientHoriz === 'direita' ? -5 : 5;
    if (this.sprite && typeof this.sprite.x === 'number') {
      const baseX = this.sprite.x;
      if (this.scene?.tweens?.add) {
        this.scene.tweens.add({
          targets: this.sprite,
          x: baseX + recuoPx,
          duration: 75,
          yoyo: true,
          ease: 'Quad.easeOut',
          onComplete: () => {
            if (this.sprite) this.sprite.x = baseX;
          }
        });
      } else {
        this.sprite.x = baseX + recuoPx;
      }
    }

    return this.animations.reproduzirDano(
      this.sprite,
      (info) => {
        this.emDano = false;
        if (!this.morto && !this.movendo && !this.atacando) {
          this.animations.reproduzirRepouso(this.sprite, this.direcao);
        }
        aoConcluir?.(info);
      },
      direcao
    );
  }

  reproduzirMorteVisual(direcao = this.direcao, aoConcluir = null) {
    this.morto = true;
    this.movendo = false;
    this.atacando = false;
    this.emDano = false;

    const res = this.animations.reproduzirMorte(this.sprite, aoConcluir, direcao);
    // Fallback visual preservado quando o spritesheet não possui frames dedicados de morte
    if (res.usouFallback && this.sprite) {
      this.sprite.setAngle?.(90);
      this.sprite.setAlpha?.(0.75);
      this.sprite.setTint?.(0xef4444);
    }
    return res;
  }

  reviverVisual(direcao = this.direcao) {
    this.morto = false;
    this.movendo = false;
    this.atacando = false;
    this.emDano = false;
    if (this.sprite) {
      this.sprite.setAngle?.(0);
      this.sprite.setAlpha?.(1);
      this.sprite.clearTint?.();
    }
    this.sincronizarAncoraSprite();
    return this.animations.reviver(this.sprite, direcao);
  }

  atualizar() {
    if (this.movendo || this.atacando || this.estaBloqueadoPorUi()) return;

    const direcao = this.lerDirecaoEntrada();
    if (!direcao) {
      this.animations.reproduzirRepouso(this.sprite, this.direcao);
      return;
    }

    this.tentarMover(direcao);
  }

  lerDirecaoEntrada() {
    if (this.direcaoDpadPressionada) {
      return this.direcaoDpadPressionada;
    }
    const inputMgr = this.scene.registry?.get('inputManager');
    const dirInput = inputMgr?.obterDirecaoMovimento?.();
    if (dirInput) {
      return dirInput;
    }
    if (!this.cursores || !this.teclasWasd) return null;

    if (this.cursores.up.isDown || this.teclasWasd.cima.isDown) return 'cima';
    if (this.cursores.down.isDown || this.teclasWasd.baixo.isDown) return 'baixo';
    if (this.cursores.left.isDown || this.teclasWasd.esquerda.isDown) return 'esquerda';
    if (this.cursores.right.isDown || this.teclasWasd.direita.isDown) return 'direita';
    return null;
  }

  tentarMover(direcao) {
    this.direcao = direcao;
    if (direcao === 'esquerda' || direcao === 'direita') {
      this.ultimaOrientacaoHorizontal = direcao;
    }
    const delta = DELTAS_DIRECAO[direcao];
    if (!delta) return;

    const destinoX = this.tileX + delta.dx;
    const destinoY = this.tileY + delta.dy;

    if (!this.collisionManager.podeMoverPara(destinoX, destinoY, 'jogador')) {
      // Virar de direção sem mover preserva exatamente a posição física dos pés
      this.animations.reproduzirRepouso(this.sprite, this.direcao);
      this.sincronizarEstadoEAlvo();
      return;
    }

    this.movendo = true;
    this.tileX = destinoX;
    this.tileY = destinoY;
    if (this.correndo) {
      this.animations.reproduzirCorrida(this.sprite, this.direcao);
    } else {
      this.animations.reproduzirCaminhada(this.sprite, this.direcao);
    }

    const fisicaDestino = this.anchorService.calcularPosicaoFisica(
      this.tileX,
      this.tileY,
      this.mapa.tamanhoTile
    );

    this.scene.tweens.add({
      targets: this.sprite,
      x: fisicaDestino.peMundoX,
      y: fisicaDestino.peMundoY,
      duration: 140,
      ease: 'Linear',
      onComplete: () => {
        this.movendo = false;
        this.atualizarProfundidade();
        this.sincronizarEstadoEAlvo();
      }
    });
  }

  sincronizarEstadoEAlvo() {
    if (!this.mapa.ehInterior) {
      this.playerService.atualizarPosicaoIlha(
        this.mapa.id,
        this.tileX,
        this.tileY,
        this.direcao
      );
    }

    const alvo = this.interactions.sincronizarAlvo(this.tileX, this.tileY, this.direcao);

    this.bus?.emit(EVENTOS_JOGO.JOGADOR_MOVEU, {
      ilhaId: this.mapa.id,
      x: this.tileX,
      y: this.tileY,
      direcao: this.direcao,
      alvoProximo: alvo
    });
  }

  destruir() {
    this.teclasWasd?.interagir?.removeAllListeners?.();
    this.teclasWasd?.espaco?.removeAllListeners?.();
    this.teclasWasd?.atacar?.removeAllListeners?.();
    this.sprite?.destroy();
  }
}
