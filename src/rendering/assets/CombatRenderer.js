import { TERRENOS_COMBATE, TIPOS_ARENA_NAVAL } from '../../systems/combat/CombatBoard.js';

/**
 * Renderiza o tabuleiro tático 10x10 otimizado para o palco 960x540:
 * - Design dedicado de Navio (Convés Único ou Abordagem entre Dois Navios com pranchas,
 *   casco colorido conforme a embarcação do jogador, tábuas de madeira, amuradas, canhões,
 *   mastro central, leme, barris de pólvora e oceano ondulado com espuma)
 * - Feedback visual de alcance, AoE, sprites de combatentes, aura de Haki, HP e dano flutuante.
 */
export class CombatRenderer {
  constructor(scene, textureFactory, configSprites, tamanhoCelula = 42, opcoes = {}) {
    this.scene = scene;
    this.textureFactory = textureFactory;
    this.configSprites = configSprites;
    this.tam = tamanhoCelula;
    this.tipoEncontro = opcoes.tipoEncontro || 'patrulha_marinha';
    this.navioJogadorInfo = opcoes.navioJogadorInfo || null;
    this.atualizarDimensoesViewport();
    this.camadaGrid = [];
    this.camadaDestaques = [];
    this.camadaUnidades = [];
    this.celulaHover = null;
  }

  configurarContextoArena({ tipoEncontro = null, navioJogadorInfo = null } = {}) {
    if (tipoEncontro) this.tipoEncontro = tipoEncontro;
    if (navioJogadorInfo) this.navioJogadorInfo = navioJogadorInfo;
  }

  ehArenaNaval() {
    return TIPOS_ARENA_NAVAL.includes(this.tipoEncontro);
  }

  atualizarDimensoesViewport() {
    const w = this.scene?.scale?.width || 960;
    const h = this.scene?.scale?.height || 540;
    const areaUtilH = Math.max(220, h - 130);
    const areaUtilW = Math.max(240, w - 40);
    this.tam = Math.max(24, Math.min(44, Math.floor(Math.min(areaUtilW, areaUtilH) / 10)));
    this.offsetX = Math.floor((w - this.tam * 10) / 2);
    this.offsetY = Math.max(36, Math.floor((areaUtilH - this.tam * 10) / 2) + 32);
  }

  telaParaGrid(pointerX, pointerY) {
    const gx = Math.floor((pointerX - this.offsetX) / this.tam);
    const gy = Math.floor((pointerY - this.offsetY) / this.tam);
    return { gx, gy };
  }

  gridParaTela(gx, gy) {
    return {
      x: this.offsetX + gx * this.tam + this.tam / 2,
      y: this.offsetY + gy * this.tam + this.tam / 2
    };
  }

  renderizarTudo(
    grid,
    unidades,
    celulasValidas = [],
    modoAcao = 'mover',
    celulaAlvoHover = null,
    padraoArea = 'alvo_unico'
  ) {
    this.limpar();
    this.garantirTexturasNavais();
    this.desenharMolduraTabuleiro(grid);
    this.desenharTabuleiro(grid);
    if (this.ehArenaNaval()) {
      this.desenharDetalhesEstruturaisNavio(grid);
    }
    this.desenharDestaques(celulasValidas, modoAcao, celulaAlvoHover, padraoArea);
    this.desenharUnidades(unidades);
  }

  parseHexParaNumero(hexStr, fallback = 0x78350f) {
    if (typeof hexStr === 'number') return hexStr;
    if (typeof hexStr === 'string' && hexStr.startsWith('#')) {
      const parsed = parseInt(hexStr.slice(1), 16);
      if (!Number.isNaN(parsed)) return parsed;
    }
    return fallback;
  }

  garantirTexturasNavais() {
    if (!this.ehArenaNaval()) return;
    if (!this.scene?.textures?.exists || typeof document === 'undefined') return;
    const criar = (chave, drawFn) => {
      if (this.scene.textures.exists(chave)) return;
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 32;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      drawFn(ctx);
      this.scene.textures.addCanvas?.(chave, canvas);
    };

    const corCascoJog = this.navioJogadorInfo?.aparencia?.corCasco || '#78350f';

    criar('combat_naval_agua_0', (ctx) => {
      ctx.fillStyle = '#0c4a6e';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(0, 6, 32, 4);
      ctx.fillRect(0, 20, 32, 4);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(4, 7, 9, 2);
      ctx.fillRect(18, 21, 10, 2);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(6, 7, 3, 1);
      ctx.fillRect(21, 21, 3, 1);
    });

    criar('combat_naval_agua_1', (ctx) => {
      ctx.fillStyle = '#0e4f73';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 12, 32, 4);
      ctx.fillRect(0, 26, 32, 3);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(14, 13, 10, 2);
      ctx.fillRect(3, 27, 8, 2);
    });

    criar('combat_naval_conves_jog', (ctx) => {
      ctx.fillStyle = '#b47b44';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#a46c38';
      ctx.fillRect(0, 8, 32, 8);
      ctx.fillRect(0, 24, 32, 8);
      ctx.fillStyle = '#5c3415';
      for (let y = 0; y < 32; y += 8) {
        ctx.fillRect(0, y, 32, 1);
      }
      ctx.fillRect(15, 0, 1, 8);
      ctx.fillRect(7, 8, 1, 8);
      ctx.fillRect(23, 16, 1, 8);
      ctx.fillRect(12, 24, 1, 8);
      ctx.fillStyle = '#3f220c';
      ctx.fillRect(2, 3, 2, 2);
      ctx.fillRect(28, 11, 2, 2);
      ctx.fillRect(4, 19, 2, 2);
      ctx.fillRect(26, 27, 2, 2);
    });

    criar('combat_naval_conves_ini', (ctx) => {
      ctx.fillStyle = '#6b4c35';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#5b3f2b';
      ctx.fillRect(0, 8, 32, 8);
      ctx.fillRect(0, 24, 32, 8);
      ctx.fillStyle = '#2d1e14';
      for (let y = 0; y < 32; y += 8) {
        ctx.fillRect(0, y, 32, 1);
      }
      ctx.fillRect(10, 0, 1, 8);
      ctx.fillRect(22, 8, 1, 8);
      ctx.fillRect(14, 16, 1, 8);
      ctx.fillRect(6, 24, 1, 8);
    });

    criar('combat_naval_prancha', (ctx) => {
      ctx.fillStyle = '#0c4a6e';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(4, 2, 10, 2);
      ctx.fillRect(16, 28, 10, 2);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(0, 5, 32, 22);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(0, 7, 32, 18);
      ctx.fillStyle = '#451a03';
      for (let x = 2; x < 32; x += 6) {
        ctx.fillRect(x, 6, 1, 20);
      }
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(0, 6, 32, 2);
      ctx.fillRect(0, 24, 32, 2);
    });

    criar('combat_naval_mastro', (ctx) => {
      ctx.fillStyle = '#a46c38';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#5c3415';
      for (let y = 0; y < 32; y += 8) ctx.fillRect(0, y, 32, 1);
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.arc(16, 16, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(16, 16, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.arc(16, 16, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(15, 15, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    criar('combat_naval_canhao', (ctx) => {
      ctx.fillStyle = '#9a6230';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = corCascoJog;
      ctx.fillRect(4, 9, 24, 14);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(6, 6, 5, 3);
      ctx.fillRect(20, 6, 5, 3);
      ctx.fillRect(6, 23, 5, 3);
      ctx.fillRect(20, 23, 5, 3);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(5, 11, 22, 10);
      ctx.fillStyle = '#475569';
      ctx.fillRect(7, 13, 18, 3);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(24, 10, 3, 12);
    });

    criar('combat_naval_barril', (ctx) => {
      ctx.fillStyle = '#a46c38';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#5c3415';
      for (let y = 0; y < 32; y += 8) ctx.fillRect(0, y, 32, 1);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(4, 5, 14, 14);
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 2;
      ctx.strokeRect(5, 6, 12, 12);
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.arc(22, 21, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(22, 21, 7, 0, Math.PI * 2);
      ctx.stroke();
    });
  }

  desenharMolduraTabuleiro(grid) {
    const larg = (grid[0]?.length || 10) * this.tam;
    const alt = (grid.length || 10) * this.tam;
    const corFundo = this.ehArenaNaval() ? 0x082f49 : 0x090d16;
    const corBorda = this.ehArenaNaval() ? 0x38bdf8 : 0xf59e0b;
    const moldura = this.scene.add
      .rectangle(this.offsetX + larg / 2, this.offsetY + alt / 2, larg + 12, alt + 12, corFundo, 0.95)
      .setStrokeStyle(2, corBorda, 0.9)
      .setDepth(0);
    this.camadaGrid.push(moldura);
  }

  obterChaveTexturaNaval(terreno, x, y) {
    if (terreno === TERRENOS_COMBATE.AGUA) {
      return (x + y) % 2 === 0 ? 'combat_naval_agua_0' : 'combat_naval_agua_1';
    }
    if (terreno === TERRENOS_COMBATE.PRANCHA) return 'combat_naval_prancha';
    if (terreno === TERRENOS_COMBATE.MASTRO) return 'combat_naval_mastro';
    if (terreno === TERRENOS_COMBATE.CANHAO) return 'combat_naval_canhao';
    if (terreno === TERRENOS_COMBATE.OBSTACULO) return 'combat_naval_barril';
    if (terreno === TERRENOS_COMBATE.CONVES) {
      if (this.tipoEncontro === 'abordagem_naval' && x >= 6) {
        return 'combat_naval_conves_ini';
      }
      return 'combat_naval_conves_jog';
    }
    return null;
  }

  desenharTabuleiro(grid) {
    const usaTexturaNaval = this.ehArenaNaval() && Boolean(this.scene?.textures?.exists?.('combat_naval_conves_jog'));

    for (let y = 0; y < grid.length; y++) {
      for (let x = 0; x < grid[y].length; x++) {
        const { x: px, y: py } = this.gridParaTela(x, y);
        const terreno = grid[y][x];

        const chaveTex = usaTexturaNaval ? this.obterChaveTexturaNaval(terreno, x, y) : null;
        if (chaveTex && this.scene.add.image) {
          const img = this.scene.add
            .image(px, py, chaveTex)
            .setDisplaySize?.(this.tam, this.tam)
            ?.setDepth?.(1);
          if (img) {
            this.camadaGrid.push(img);
            continue;
          }
        }

        const cor = this.obterCorTerreno(terreno, x, y);
        const cel = this.scene.add
          .rectangle(px, py, this.tam, this.tam, cor, 1)
          .setDepth(1);
        this.camadaGrid.push(cel);
      }
    }
  }

  desenharDetalhesEstruturaisNavio(grid) {
    if (!this.scene?.add) return;
    const ehConves = (tx, ty) => {
      const t = grid[ty]?.[tx];
      return (
        t === TERRENOS_COMBATE.CONVES ||
        t === TERRENOS_COMBATE.MASTRO ||
        t === TERRENOS_COMBATE.CANHAO ||
        t === TERRENOS_COMBATE.OBSTACULO
      );
    };

    const corCascoJog = this.parseHexParaNumero(this.navioJogadorInfo?.aparencia?.corCasco, 0x78350f);
    const corCascoIni = 0x3f1d1d;

    for (let y = 0; y < grid.length; y++) {
      for (let x = 0; x < grid[y].length; x++) {
        if (!ehConves(x, y)) continue;
        const { x: px, y: py } = this.gridParaTela(x, y);
        const meio = this.tam / 2;
        const corAmurada = this.tipoEncontro === 'abordagem_naval' && x >= 6 ? corCascoIni : corCascoJog;

        if (!ehConves(x, y - 1) && grid[y - 1]?.[x] === TERRENOS_COMBATE.AGUA) {
          this.camadaGrid.push(
            this.scene.add.rectangle(px, py - meio + 2, this.tam, 5, corAmurada, 1).setDepth(2),
            this.scene.add.rectangle(px, py - meio - 2, this.tam - 2, 2, 0xbae6fd, 0.55).setDepth(2)
          );
        }
        if (!ehConves(x, y + 1) && grid[y + 1]?.[x] === TERRENOS_COMBATE.AGUA) {
          this.camadaGrid.push(
            this.scene.add.rectangle(px, py + meio - 2, this.tam, 5, corAmurada, 1).setDepth(2),
            this.scene.add.rectangle(px, py + meio + 2, this.tam - 2, 2, 0xbae6fd, 0.55).setDepth(2)
          );
        }
        if (!ehConves(x - 1, y) && grid[y]?.[x - 1] === TERRENOS_COMBATE.AGUA) {
          this.camadaGrid.push(
            this.scene.add.rectangle(px - meio + 2, py, 5, this.tam, corAmurada, 1).setDepth(2),
            this.scene.add.rectangle(px - meio - 2, py, 2, this.tam - 2, 0xbae6fd, 0.55).setDepth(2)
          );
        }
        if (!ehConves(x + 1, y) && grid[y]?.[x + 1] === TERRENOS_COMBATE.AGUA) {
          this.camadaGrid.push(
            this.scene.add.rectangle(px + meio - 2, py, 5, this.tam, corAmurada, 1).setDepth(2),
            this.scene.add.rectangle(px + meio + 2, py, 2, this.tam - 2, 0xbae6fd, 0.55).setDepth(2)
          );
        }
      }
    }

    if (this.tipoEncontro === 'fera_marinha' || this.tipoEncontro === 'conves_navio') {
      const popa = this.gridParaTela(1, 4.5);
      const leme = this.scene.add
        .text(popa.x - 4, popa.y, '☸️', { fontSize: '15px' })
        .setOrigin?.(0.5)
        ?.setDepth?.(2);
      if (leme) this.camadaGrid.push(leme);

      const proa = this.gridParaTela(8.9, 4.5);
      const gurupes = this.scene.add
        .rectangle(proa.x, proa.y, this.tam * 0.9, 6, 0x92400e, 1)
        .setStrokeStyle?.(1, 0x451a03, 1)
        ?.setDepth?.(2);
      if (gurupes) this.camadaGrid.push(gurupes);
    } else if (this.tipoEncontro === 'abordagem_naval') {
      const topoJog = this.gridParaTela(2, 0);
      const topoIni = this.gridParaTela(7, 0);
      const nomeJog = this.navioJogadorInfo?.nome || 'Seu Navio';
      const lblJog = this.scene.add
        .text(topoJog.x, topoJog.y, `⛵ ${nomeJog}`, {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#fef08a',
          stroke: '#082f49',
          strokeThickness: 3
        })
        .setOrigin?.(0.5)
        ?.setDepth?.(3);
      const lblIni = this.scene.add
        .text(topoIni.x, topoIni.y, '🏴‍☠️ Navio Inimigo', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#fca5a5',
          stroke: '#082f49',
          strokeThickness: 3
        })
        .setOrigin?.(0.5)
        ?.setDepth?.(3);
      if (lblJog) this.camadaGrid.push(lblJog);
      if (lblIni) this.camadaGrid.push(lblIni);
    }
  }

  obterCorTerreno(terreno, x, y) {
    if (terreno === TERRENOS_COMBATE.AGUA) return (x + y) % 2 === 0 ? 0x0c4a6e : 0x0369a1;
    if (terreno === TERRENOS_COMBATE.CONVES) {
      if (this.tipoEncontro === 'abordagem_naval' && x >= 6) {
        return (x + y) % 2 === 0 ? 0x6b4c35 : 0x5b3f2b;
      }
      return (x + y) % 2 === 0 ? 0xb47b44 : 0xa46c38;
    }
    if (terreno === TERRENOS_COMBATE.PRANCHA) return 0xb45309;
    if (terreno === TERRENOS_COMBATE.MASTRO) return 0x451a03;
    if (terreno === TERRENOS_COMBATE.CANHAO) return 0x1e293b;
    if (terreno === TERRENOS_COMBATE.OBSTACULO) return 0x78350f;
    if (terreno === TERRENOS_COMBATE.GELO) return 0x67e8f9;
    if (terreno === TERRENOS_COMBATE.SALA_OPE) return 0x1e3a8a;
    if (terreno === TERRENOS_COMBATE.FUMACA) return 0x94a3b8;
    return (x + y) % 2 === 0 ? 0x334155 : 0x1e293b;
  }

  desenharDestaques(celulasValidas, modoAcao, celulaHover = null, padraoArea = 'alvo_unico') {
    const cor = modoAcao === 'mover' ? 0x38bdf8 : 0xef4444;
    for (const c of celulasValidas) {
      const { x: px, y: py } = this.gridParaTela(c.x, c.y);
      const box = this.scene.add
        .rectangle(px, py, this.tam - 2, this.tam - 2, cor, 0.26)
        .setDepth(3);
      this.camadaDestaques.push(box);
    }

    if (celulaHover && celulaHover.gx >= 0 && celulaHover.gx < 10 && celulaHover.gy >= 0 && celulaHover.gy < 10) {
      const { x: hx, y: hy } = this.gridParaTela(celulaHover.gx, celulaHover.gy);
      const selBox = this.scene.add
        .rectangle(hx, hy, this.tam - 4, this.tam - 4, 0xfacc15, 0.22)
        .setStrokeStyle(2, 0xfacc15, 1)
        .setDepth(4);
      this.camadaDestaques.push(selBox);

      if (modoAcao === 'poder' && (padraoArea === 'ao_redor' || padraoArea === 'explosao')) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const ax = celulaHover.gx + dx;
            const ay = celulaHover.gy + dy;
            if (ax < 0 || ay < 0 || ax >= 10 || ay >= 10 || (dx === 0 && dy === 0)) continue;
            const { x: apx, y: apy } = this.gridParaTela(ax, ay);
            const aoeBox = this.scene.add
              .rectangle(apx, apy, this.tam - 8, this.tam - 8, 0xf97316, 0.26)
              .setStrokeStyle(1, 0xf97316, 0.8)
              .setDepth(4);
            this.camadaDestaques.push(aoeBox);
          }
        }
      }
    }
  }

  desenharUnidades(unidades) {
    for (const u of unidades) {
      if (u.hpAtual <= 0) continue;

      const { x: px, y: basePy } = this.gridParaTela(u.x, u.y);
      const py = basePy + 3;

      const corBase = u.lado === 'jogador' ? 0x38bdf8 : 0xef4444;
      const baseRing = this.scene.add
        .rectangle(px, basePy, this.tam - 10, this.tam - 10, corBase, 0.16)
        .setStrokeStyle(2, corBase, 0.9)
        .setDepth(4);
      this.camadaUnidades.push(baseRing);

      if (u.status?.armamentoAtivo) {
        const aura = this.scene.add
          .rectangle(px, basePy, this.tam - 6, this.tam - 6)
          .setStrokeStyle(2, 0xec4899, 1)
          .setDepth(5);
        this.camadaUnidades.push(aura);
      }

      const chaveTextura = u.modoZoan ? `zoan_${u.id}` : `combat_${u.id}`;

      if (u.modoZoan) {
        this.gerarTexturaZoan(chaveTextura, u.akumaNoMi?.paleta_cores);
      } else {
        this.textureFactory.gerarSpritesheetPersonagem(chaveTextura, u.aparencia, u.racaId || 'humano');
      }

      const frame = u.modoZoan ? 0 : u.lado === 'jogador' ? 9 : 6;
      const spr = this.scene.add.sprite(px, py, chaveTextura, frame).setDepth(6);
      this.camadaUnidades.push(spr);

      const larguraBarra = 34;
      const pct = Math.max(0, u.hpAtual / Math.max(1, u.hpMax));
      const bgHp = this.scene.add.rectangle(px, basePy - 17, larguraBarra, 5, 0x090d16).setDepth(8);
      const corHp = u.lado === 'jogador' ? 0x22c55e : 0xef4444;
      const fgHp = this.scene.add
        .rectangle(px - larguraBarra / 2 + (larguraBarra * pct) / 2, basePy - 17, larguraBarra * pct, 5, corHp)
        .setDepth(9);

      this.camadaUnidades.push(bgHp, fgHp);
    }
  }

  exibirTextoFlutuante(gx, gy, texto, cor = '#facc15') {
    if (!this.scene?.add || !this.scene?.tweens) return;
    const { x, y } = this.gridParaTela(gx, gy);
    const lbl = this.scene.add
      .text(x, y - 16, texto, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: cor,
        stroke: '#090d16',
        strokeThickness: 3
      })
      .setOrigin(0.5)
      .setDepth(25);

    this.scene.tweens.add({
      targets: lbl,
      y: y - 40,
      alpha: 0,
      duration: 750,
      ease: 'Quad.easeOut',
      onComplete: () => lbl.destroy()
    });
  }

  gerarTexturaZoan(chave, paleta) {
    if (this.scene.textures.exists(chave)) return;
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    const matriz = this.configSprites?.matriz_zoan || [];
    const corZoan = (paleta && paleta[0]) || '#d97706';
    const mapa = { Z: corZoan, P: '#f1c27d', E: '#0f172a', W: '#f8fafc' };

    for (let l = 0; l < matriz.length; l++) {
      for (let c = 0; c < matriz[l].length; c++) {
        const cod = matriz[l][c];
        if (cod !== '.' && mapa[cod]) {
          ctx.fillStyle = mapa[cod];
          ctx.fillRect(c * 2, l * 2, 2, 2);
        }
      }
    }
    this.scene.textures.addCanvas(chave, canvas);
  }

  limpar() {
    this.camadaGrid.forEach((o) => o.destroy());
    this.camadaDestaques.forEach((o) => o.destroy());
    this.camadaUnidades.forEach((o) => o.destroy());
    this.camadaGrid = [];
    this.camadaDestaques = [];
    this.camadaUnidades = [];
  }
}
