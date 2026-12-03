import Phaser from 'phaser';
import { INFO_TILES_OCEANO } from '../../world/tiles/OceanTileCatalog.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';

const DELTAS = Object.freeze({
  cima: { dx: 0, dy: -1 },
  baixo: { dx: 0, dy: 1 },
  esquerda: { dx: -1, dy: 0 },
  direita: { dx: 1, dy: 0 }
});

/**
 * Entidade independente do Navio na cena marítima:
 * - Deslocamento cuja duração depende da velocidade real do navio, clima e ritmo de cruzeiro (1x/2x)
 * - Atualiza descoberta gradual de ilhas (detectada/descoberta) por raio de percepção
 * - Consulta e emite leitura real dos instrumentos (Bússola, Log Pose ou Eternal Pose)
 * - Bloqueia passagem na Red Line e dispara eventos marítimos obrigatórios/únicos.
 */
export class ShipController {
  constructor(scene, opcoes) {
    this.scene = scene;
    this.mapaOceano = opcoes.mapaOceano;
    this.shipService = opcoes.shipService;
    this.playerService = opcoes.playerService;
    this.routeSystem = opcoes.routeSystem;
    this.eventManager = opcoes.eventManager;
    this.discoveryManager = opcoes.discoveryManager || null;
    this.instrumentSystem = opcoes.instrumentSystem || null;
    this.bus = opcoes.bus;

    const estadoNavio = this.shipService.obterEstado();
    this.tileX = estadoNavio.posicao.x;
    this.tileY = estadoNavio.posicao.y;
    this.direcaoAtual = estadoNavio.direcao || 'esquerda';
    this.movendo = false;
    this.bloqueadoPorEvento = false;
    this.direcaoDpad = null;
    this.passosDesdeClima = 0;

    const chaveTextura = `ship_${estadoNavio.aparencia.emblema}`;
    opcoes.textureFactory.gerarTexturaNavio(chaveTextura, estadoNavio.aparencia);

    const tam = this.mapaOceano.tamanhoTile;
    this.sprite = this.scene.add.sprite(
      this.tileX * tam + tam / 2,
      this.tileY * tam + tam / 2,
      chaveTextura
    );
    this.sprite.setDepth(10);

    this.configurarControles();
    this.notificarPosicao();
  }

  configurarControles() {
    if (!this.scene.input?.keyboard) return;
    this.cursores = this.scene.input.keyboard.createCursorKeys();
    this.teclasWasd = this.scene.input.keyboard.addKeys({
      cima: Phaser.Input.Keyboard.KeyCodes.W,
      baixo: Phaser.Input.Keyboard.KeyCodes.S,
      esquerda: Phaser.Input.Keyboard.KeyCodes.A,
      direita: Phaser.Input.Keyboard.KeyCodes.D
    });
  }

  definirBloqueioEvento(bloqueado) {
    this.bloqueadoPorEvento = bloqueado;
  }

  definirDirecaoExterna(direcao) {
    this.direcaoDpad = direcao;
  }

  teleportarPara(x, y) {
    this.tileX = x;
    this.tileY = y;
    const tam = this.mapaOceano.tamanhoTile;
    this.sprite.setPosition(x * tam + tam / 2, y * tam + tam / 2);
    this.shipService.atualizarPosicao(x, y, this.direcaoAtual);
    this.discoveryManager?.atualizarPercepcao(this.mapaOceano, x, y);
    this.notificarPosicao();
  }

  atualizar() {
    if (this.movendo || this.bloqueadoPorEvento || this.scene.registry?.get('menuNavigator')?.estaAtivo?.()) return;

    const dir = this.lerDirecao();
    if (!dir) return;

    this.tentarNavegar(dir);
  }

  lerDirecao() {
    if (this.direcaoDpad) return this.direcaoDpad;
    const inputMgr = this.scene.registry?.get('inputManager');
    const dirInput = inputMgr?.obterDirecaoMovimento?.();
    if (dirInput) return dirInput;
    if (!this.cursores || !this.teclasWasd) return null;
    if (this.cursores.up.isDown || this.teclasWasd.cima.isDown) return 'cima';
    if (this.cursores.down.isDown || this.teclasWasd.baixo.isDown) return 'baixo';
    if (this.cursores.left.isDown || this.teclasWasd.esquerda.isDown) return 'esquerda';
    if (this.cursores.right.isDown || this.teclasWasd.direita.isDown) return 'direita';
    return null;
  }

  tentarNavegar(direcao) {
    this.direcaoAtual = direcao;
    const estadoNavio = this.shipService.obterEstado();
    if (estadoNavio.suprimentos <= 0) {
      const eventoDeriva = this.eventManager.gerarEventoSemSuprimentos();
      this.bus?.emit(EVENTOS_JOGO.DIALOGO_ABERTO, { dialogo: eventoDeriva });
      return;
    }

    const delta = DELTAS[direcao];
    const novoX = this.tileX + delta.dx;
    const novoY = this.tileY + delta.dy;

    if (novoX < 0 || novoY < 0 || novoX >= this.mapaOceano.largura || novoY >= this.mapaOceano.altura) {
      return;
    }

    const tipoTile = this.mapaOceano.matriz[novoY][novoX];
    const infoTile = INFO_TILES_OCEANO[tipoTile];
    if (!infoTile?.navegavel) {
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
        mensagem: `Rota bloqueada por ${infoTile?.nome || 'obstáculo marítimo'}!`
      });
      return;
    }

    this.movendo = true;
    this.tileX = novoX;
    this.tileY = novoY;

    const crewBonusVel =
      this.scene.registry?.get('crewSystem')?.obterBonusPassivosNavegacao?.()?.bonusVelocidadeNavio || 0;
    const duracaoTween = this.shipService.calcularDuracaoPassoMs(crewBonusVel);
    const tam = this.mapaOceano.tamanhoTile;

    this.scene.tweens.add({
      targets: this.sprite,
      x: novoX * tam + tam / 2,
      y: novoY * tam + tam / 2,
      duration: duracaoTween,
      ease: 'Linear',
      onComplete: () => {
        this.movendo = false;
        this.concluirMovimentoTile(tipoTile);
      }
    });
  }

  concluirMovimentoTile(tipoTile) {
    // Em oceano 210x130, consome 1 suprimento a cada 2 milhas para manter viagens longas equilibradas
    const viagem = this.shipService.registrarMilhaNavegada(1);
    const restantes =
      viagem.milhasNavegadas % 2 === 0
        ? this.shipService.consumirSuprimentos(1)
        : this.shipService.obterEstado().suprimentos;

    const jogador = this.playerService.obterEstado();
    jogador.suprimentos = restantes;
    this.playerService.notificarAtualizacao();

    this.shipService.atualizarPosicao(this.tileX, this.tileY, this.direcaoAtual);
    const supplyMgr = this.scene.registry?.get('supplyManager');
    if (supplyMgr) {
      supplyMgr.crewFoodManager.registrarPassoTravessia(
        jogador,
        this.scene.registry?.get('crewSystem'),
        this.shipService
      );
    }

    // Percepção gradual de ilhas (bônus de Navegador, Vigia, Arqueólogo e Sonho)
    const crewSys = this.scene.registry?.get('crewSystem');
    const bonusNav = crewSys?.obterBonusPassivosNavegacao?.() || {};
    const temNavegador = (crewSys?.obterEstado?.().membros || []).some(
      (m) => m.funcao === 'navegador' || m.papelOficialId === 'navigator'
    );
    const raioExtra = Math.max(temNavegador ? 2 : 0, bonusNav.bonusRaioDeteccao || 0);
    this.discoveryManager?.atualizarPercepcao(this.mapaOceano, this.tileX, this.tileY, {
      bonusRaioPercepcao: raioExtra
    });

    // Klabautermann: progresso de vínculo e auto-reparo em viagem
    const klabSys = this.scene.registry?.get('klabautermannSystem');
    if (klabSys) {
      const navioEst = this.shipService.obterEstado();
      klabSys.registrarViagem(1, navioEst);
    }

    const regiaoPasso = this.routeSystem.identificarRegiao(this.tileX, this.tileY);
    const ehGrandLinePasso = String(regiaoPasso || '').toLowerCase().includes('grand line');

    this.passosDesdeClima += 1;
    if (this.passosDesdeClima >= 16) {
      this.passosDesdeClima = 0;
      const clima = this.shipService.sortearClima(Math.random, { ehGrandLine: ehGrandLinePasso });
      this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
        mensagem: `⛅ Condição climática alterada para: ${clima.nome}.`
      });
    }

    // Risco de Escorbuto ao navegar com suprimentos críticos (< 18%)
    const medSys = this.scene.registry?.get('medicalLogSystem');
    if (medSys && restantes > 0 && restantes < 18 && viagem.milhasNavegadas % 6 === 0) {
      const temMedico = (crewSys?.obterEstado?.().membros || []).some(
        (m) => m.papelOficialId === 'doctor' || m.funcao === 'medico'
      );
      const resEsc = medSys.contrairDoenca(jogador, 'scurvy', { temMedicoBordo: temMedico });
      if (resEsc.infectado) {
        this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: resEsc.mensagem });
      }
    }

    this.notificarPosicao();

    if (restantes === 0) {
      const eventoDeriva = this.eventManager.gerarEventoSemSuprimentos();
      this.bus?.emit(EVENTOS_JOGO.DIALOGO_ABERTO, { dialogo: eventoDeriva });
      return;
    }

    const evento = this.eventManager.avaliarTile(
      tipoTile,
      this.tileX,
      this.tileY,
      this.mapaOceano,
      (x, y) => this.scene.limparTileOceano?.(x, y)
    );

    if (evento) {
      this.bus?.emit(EVENTOS_JOGO.DIALOGO_ABERTO, { dialogo: evento });
      return;
    }

    const regiaoAtual = this.routeSystem.identificarRegiao(this.tileX, this.tileY);
    this.eventManager.avaliarPatrulhasMarinha?.(this.tileX, this.tileY, regiaoAtual);
  }

  notificarPosicao() {
    const regiao = this.routeSystem.identificarRegiao(this.tileX, this.tileY);
    const navio = this.shipService.obterEstado();
    const orientacao = this.instrumentSystem
      ? this.instrumentSystem.consultarOrientacao({
          x: this.tileX,
          y: this.tileY,
          direcaoNavio: this.direcaoAtual,
          regiao,
          discoveryManager: this.discoveryManager
        })
      : null;

    const destinoPose = this.routeSystem.calcularProximaIlhaLogPose(
      this.tileX,
      this.tileY,
      navio.eternalPoseIlhaId,
      this.discoveryManager
    );

    this.bus?.emit(EVENTOS_JOGO.NAVIO_MOVEU, {
      x: this.tileX,
      y: this.tileY,
      direcao: this.direcaoAtual,
      regiao,
      orientacao,
      destinoPose,
      milhasNavegadas: navio.milhasNavegadas || 0,
      horasViagem: navio.horasViagem || 0
    });
  }

  destruir() {
    this.sprite?.destroy();
  }
}
