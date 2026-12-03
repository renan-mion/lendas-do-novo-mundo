import { CharacterPhysicalAnchorService } from '../character/CharacterPhysicalAnchorService.js';
import { CharacterDirectionalAnimator } from '../character/CharacterDirectionalAnimator.js';

/**
 * Gerencia criação, posicionamento físico pela âncora dos pés, registro de colisão,
 * animações direcionais, comportamentos autônomos e reação à aproximação do jogador (Etapa 24.3).
 */
export class NPCManager {
  constructor(scene, textureFactory, collisionManager, opcoes = {}) {
    this.scene = scene;
    this.textureFactory = textureFactory;
    this.collisionManager = collisionManager;
    this.anchorService =
      opcoes.anchorService ||
      new CharacterPhysicalAnchorService({ tamanhoTile: opcoes.tamanhoTile || 32 });
    this.characterRegistryService = opcoes.characterRegistryService || null;
    this.npcs = [];
    this.tickAcumuladoMs = 0;
  }

  criarNpcsDoMapa(listaNpcs = [], tamanhoTile = 32) {
    this.limpar();

    for (const dadosNpc of listaNpcs) {
      const registroPersonagem = this.characterRegistryService?.obter?.(dadosNpc.id) || null;
      const racaId =
        dadosNpc.racaId ||
        dadosNpc.aparencia?.anatomia?.racaId ||
        dadosNpc.aparencia?.racaId ||
        'humano';
      const chaveTextura = `npc_${dadosNpc.id}`;
      // Mantém renderização procedural legada enquanto assets PNG não estiverem marcados como 'modular'
      this.textureFactory.gerarSpritesheetPersonagem(chaveTextura, dadosNpc.aparencia, racaId);

      const perfilFisico = this.anchorService.resolverPerfilPersonagem({
        aparencia: dadosNpc.aparencia,
        racaId,
        rigId: dadosNpc.rigId || registroPersonagem?.rigId,
        formatoCorpo: dadosNpc.formatoCorpo,
        modoVisual:
          dadosNpc.modoVisual ||
          (registroPersonagem?.estadoConversao === 'modular' ? 'modular' : 'procedural')
      });

      const fisica = this.anchorService.calcularPosicaoFisica(dadosNpc.x, dadosNpc.y, tamanhoTile);
      const direcaoInicial = dadosNpc.direcao || 'baixo';

      const sprite = this.scene.add.sprite(fisica.peMundoX, fisica.peMundoY, chaveTextura, 0);
      this.anchorService.aplicarNoSprite(sprite, dadosNpc.x, dadosNpc.y, perfilFisico, {
        tamanhoTile,
        deslocamentoProfundidade: 0.003
      });

      const animator = new CharacterDirectionalAnimator(this.scene, chaveTextura, {
        modoVisual: perfilFisico.modoVisual,
        direcaoInicial
      });
      animator.reproduzirRepouso(sprite, direcaoInicial);

      const posIndicador = this.anchorService.calcularPosicaoIndicadorTopo({
        tileX: dadosNpc.x,
        tileY: dadosNpc.y,
        perfil: perfilFisico,
        tamanhoTile
      });

      const indicador = this.scene.add
        .text(posIndicador.x, posIndicador.y, '💬', { fontSize: '12px' })
        .setOrigin(0.5)
        .setDepth(21);

      this.scene.tweens?.add({
        targets: indicador,
        y: posIndicador.y - 4,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });

      this.collisionManager?.registrarOcupante(dadosNpc.id, dadosNpc.x, dadosNpc.y);

      this.npcs.push({
        ...dadosNpc,
        racaId,
        direcao: direcaoInicial,
        origemX: dadosNpc.x,
        origemY: dadosNpc.y,
        comportamento: dadosNpc.comportamento || 'trabalho_posto',
        raioPatrulha: dadosNpc.raioPatrulha || 2,
        passoPatrulha: 0,
        tamanhoTile,
        presetId: dadosNpc.presetId || registroPersonagem?.presetId || null,
        estadoConversao: registroPersonagem?.estadoConversao || 'legado',
        registroPersonagem,
        perfilFisico,
        animator,
        sprite,
        indicador
      });
    }

    return this.npcs;
  }

  /**
   * Atualiza a aparência/spritesheet de um NPC sem deslocar sua posição física no mapa.
   */
  trocarSpritesheetNpc(npcId, novaChaveTextura, metadadosVisual = {}) {
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc || !novaChaveTextura) return false;

    npc.perfilFisico = this.anchorService.resolverPerfilPersonagem({
      aparencia: metadadosVisual.aparencia || npc.aparencia,
      racaId: metadadosVisual.racaId || npc.racaId || 'humano',
      rigId: metadadosVisual.rigId || npc.rigId,
      formatoCorpo: metadadosVisual.formatoCorpo || npc.formatoCorpo,
      modoVisual: metadadosVisual.modoVisual || 'procedural',
      frameWidth: metadadosVisual.frameWidth,
      frameHeight: metadadosVisual.frameHeight,
      escalaRender: metadadosVisual.escalaRender,
      ancoraFisica: metadadosVisual.ancoraFisica
    });

    npc.sprite?.setTexture?.(novaChaveTextura, 0);
    this.anchorService.aplicarNoSprite(npc.sprite, npc.x, npc.y, npc.perfilFisico, {
      tamanhoTile: npc.tamanhoTile || 32,
      deslocamentoProfundidade: 0.003
    });

    npc.animator?.reconfigurarTextura?.(novaChaveTextura, {
      modoVisual: npc.perfilFisico.modoVisual,
      framesPorDirecao: metadadosVisual.framesPorDirecao,
      totalFrames: metadadosVisual.totalFrames,
      direcoesDisponiveis: metadadosVisual.direcoesDisponiveis,
      animacoesCustom: metadadosVisual.animacoesCustom,
      permiteEspelhamento: metadadosVisual.permiteEspelhamento
    });
    npc.animator?.reproduzirRepouso?.(npc.sprite, npc.direcao);

    const posInd = this.anchorService.calcularPosicaoIndicadorTopo({
      tileX: npc.x,
      tileY: npc.y,
      perfil: npc.perfilFisico,
      tamanhoTile: npc.tamanhoTile || 32
    });
    npc.indicador?.setPosition?.(posInd.x, posInd.y);
    return true;
  }

  obterPosicaoFisicaNpc(npc) {
    if (!npc) return null;
    return this.anchorService.calcularPosicaoFisica(npc.x, npc.y, npc.tamanhoTile || 32);
  }

  atualizarComportamentos(deltaMs = 16, jogadorPos = null) {
    this.tickAcumuladoMs += deltaMs;

    // Reage à aproximação do jogador virando-se na direção dele (sem deslocamento físico)
    if (jogadorPos) {
      for (const npc of this.npcs) {
        const dist = Math.hypot(npc.x - jogadorPos.x, npc.y - jogadorPos.y);
        if (dist <= 2.2) {
          const dx = jogadorPos.x - npc.x;
          const dy = jogadorPos.y - npc.y;
          const dir =
            Math.abs(dx) > Math.abs(dy)
              ? dx > 0
                ? 'direita'
                : 'esquerda'
              : dy > 0
              ? 'baixo'
              : 'cima';
          this.aplicarDirecaoNpc(npc, dir);
        }
      }
    }

    if (this.tickAcumuladoMs < 1400) return;
    this.tickAcumuladoMs = 0;

    const dirs = ['direita', 'baixo', 'esquerda', 'cima'];
    const deltas = {
      direita: { dx: 1, dy: 0 },
      baixo: { dx: 0, dy: 1 },
      esquerda: { dx: -1, dy: 0 },
      cima: { dx: 0, dy: -1 }
    };

    for (const npc of this.npcs) {
      if (npc.comportamento !== 'circular_area') continue;
      if (jogadorPos && Math.hypot(npc.x - jogadorPos.x, npc.y - jogadorPos.y) <= 2) {
        continue;
      }

      const dir = dirs[npc.passoPatrulha % dirs.length];
      npc.passoPatrulha += 1;
      const d = deltas[dir];
      const nx = npc.x + d.dx;
      const ny = npc.y + d.dy;

      if (
        Math.abs(nx - npc.origemX) <= npc.raioPatrulha &&
        Math.abs(ny - npc.origemY) <= npc.raioPatrulha &&
        (!jogadorPos || !(jogadorPos.x === nx && jogadorPos.y === ny)) &&
        this.collisionManager?.podeMoverPara(nx, ny, npc.id)
      ) {
        this.collisionManager?.removerOcupante(npc.id);
        npc.x = nx;
        npc.y = ny;
        this.collisionManager?.registrarOcupante(npc.id, nx, ny);
        this.aplicarDirecaoNpc(npc, dir, true);

        const tam = npc.tamanhoTile || 32;
        this.anchorService.aplicarNoSprite(npc.sprite, nx, ny, npc.perfilFisico, {
          tamanhoTile: tam,
          deslocamentoProfundidade: 0.003
        });

        const posInd = this.anchorService.calcularPosicaoIndicadorTopo({
          tileX: nx,
          tileY: ny,
          perfil: npc.perfilFisico,
          tamanhoTile: tam
        });
        npc.indicador?.setPosition?.(posInd.x, posInd.y);
      }
    }
  }

  aplicarDirecaoNpc(npc, direcao, emMovimento = false) {
    npc.direcao = direcao;
    if (npc.animator) {
      if (emMovimento) {
        npc.animator.reproduzirCaminhada(npc.sprite, direcao);
      } else {
        npc.animator.reproduzirRepouso(npc.sprite, direcao);
      }
      return;
    }
    const mapaFrame = { baixo: 0, cima: 3, esquerda: 6, direita: 9 };
    npc.sprite?.setFrame?.(mapaFrame[direcao] ?? 0);
  }

  obterNpcEm(tileX, tileY) {
    return this.npcs.find((n) => n.x === tileX && n.y === tileY) || null;
  }

  limpar() {
    for (const npc of this.npcs) {
      this.collisionManager?.removerOcupante(npc.id);
      npc.sprite?.destroy();
      npc.indicador?.destroy();
    }
    this.npcs = [];
  }
}
