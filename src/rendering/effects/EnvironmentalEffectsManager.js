import { CAMADAS_PROFUNDIDADE } from '../../world/maps/MapRenderer.js';
import { TIPOS_TILE } from '../../world/tiles/TileCatalog.js';

/**
 * Gerencia efeitos ambientais sutis em Phaser:
 * movimento de água/ondulações costeiras, folhas ao vento, brilho de lanternas
 * e iluminação ambiental por bioma sem exageros visuais.
 */
export class EnvironmentalEffectsManager {
  constructor(scene) {
    this.scene = scene;
    this.elementos = [];
    this.timers = [];
  }

  aplicarAmbienteBioma(bioma = 'tropical', larguraPx = 896, alturaPx = 896, mapaDados = null) {
    this.limpar();

    if (bioma === 'inverno') {
      this.criarOverlayIluminacao(larguraPx, alturaPx, 0xbae6fd, 0.12);
      this.iniciarPrecipitacao('neve', larguraPx, alturaPx);
    } else if (bioma === 'sombrio') {
      this.criarOverlayIluminacao(larguraPx, alturaPx, 0x1e1b4b, 0.28);
    } else if (bioma === 'vulcanico') {
      this.criarOverlayIluminacao(larguraPx, alturaPx, 0xea580c, 0.14);
    } else if (bioma === 'deserto') {
      this.criarOverlayIluminacao(larguraPx, alturaPx, 0xfef08a, 0.1);
    } else {
      // Bioma Tropical (Vila Foosha): luz solar quente sutil, folhas, ondas na água e lanternas
      this.criarOverlayIluminacao(larguraPx, alturaPx, 0xfef08a, 0.05);
      this.iniciarFolhasAoVento(larguraPx, alturaPx);
      if (mapaDados) {
        this.iniciarAnimacoesCosteirasELanternas(mapaDados);
      }
    }
  }

  criarOverlayIluminacao(largura, altura, corHex, alpha) {
    const luz = this.scene.add
      .rectangle(largura / 2, altura / 2, largura, altura, corHex, alpha)
      .setDepth(CAMADAS_PROFUNDIDADE.PRIMEIRO_PLANO + 1);
    this.elementos.push(luz);
    return luz;
  }

  iniciarAnimacoesCosteirasELanternas(mapaDados) {
    const tam = mapaDados.tamanhoTile || 32;
    const pontosAgua = [];

    const terreno = mapaDados.camadas?.terreno || [];
    for (let y = 0; y < terreno.length; y += 2) {
      for (let x = 0; x < terreno[y].length; x += 2) {
        if (terreno[y][x] === TIPOS_TILE.AGUA_RASA || terreno[y][x] === TIPOS_TILE.PRAIA) {
          pontosAgua.push({ x: x * tam + 16, y: y * tam + 16 });
        }
      }
    }

    if (pontosAgua.length > 0) {
      const timerAgua = this.scene.time.addEvent({
        delay: 650,
        loop: true,
        callback: () => {
          const alvo = pontosAgua[Math.floor(Math.random() * pontosAgua.length)];
          this.criarOndulacaoAgua(alvo.x, alvo.y);
        }
      });
      this.timers.push(timerAgua);
    }

    for (const dec of mapaDados.decoracoes || []) {
      if (dec.iluminada) {
        const lx = dec.x * tam + 16;
        const ly = dec.y * tam + 10;
        const halo = this.scene.add
          .circle(lx, ly, 16, 0xfef08a, 0.22)
          .setDepth(CAMADAS_PROFUNDIDADE.EFEITOS);

        this.scene.tweens.add({
          targets: halo,
          scale: 1.25,
          alpha: 0.1,
          duration: 1400,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut'
        });
        this.elementos.push(halo);
      }
    }
  }

  criarOndulacaoAgua(x, y) {
    const anel = this.scene.add
      .ellipse(x, y, 10, 4)
      .setStrokeStyle(1, 0xe3fafc, 0.75)
      .setDepth(CAMADAS_PROFUNDIDADE.DETALHES_TERRENO + 0.5);

    this.scene.tweens.add({
      targets: anel,
      scaleX: 2.2,
      scaleY: 1.5,
      alpha: 0,
      duration: 1100,
      ease: 'Quad.easeOut',
      onComplete: () => anel.destroy()
    });
    return anel;
  }

  iniciarFolhasAoVento(largura, altura) {
    const timer = this.scene.time.addEvent({
      delay: 750,
      loop: true,
      callback: () => {
        const sx = Math.random() * largura;
        const sy = Math.random() * altura;
        const folha = this.scene.add
          .rectangle(sx, sy, 3, 2, 0x69db7c, 0.8)
          .setDepth(CAMADAS_PROFUNDIDADE.EFEITOS);

        this.scene.tweens.add({
          targets: folha,
          x: sx + 36,
          y: sy + 18,
          alpha: 0,
          duration: 2200,
          ease: 'Sine.easeInOut',
          onComplete: () => folha.destroy()
        });
      }
    });
    this.timers.push(timer);
  }

  iniciarPrecipitacao(tipo, largura, altura) {
    const ehChuva = tipo === 'chuva';
    const cor = ehChuva ? 0x38bdf8 : 0xffffff;
    const timer = this.scene.time.addEvent({
      delay: ehChuva ? 70 : 140,
      loop: true,
      callback: () => {
        const sx = Math.random() * largura;
        const sy = Math.random() * (altura * 0.4);
        const gota = this.scene.add
          .rectangle(sx, sy, ehChuva ? 2 : 3, ehChuva ? 10 : 3, cor, 0.75)
          .setDepth(CAMADAS_PROFUNDIDADE.EFEITOS);

        this.scene.tweens.add({
          targets: gota,
          x: sx + (ehChuva ? -35 : (Math.random() - 0.5) * 30),
          y: sy + 220,
          alpha: 0,
          duration: ehChuva ? 550 : 1800,
          onComplete: () => gota.destroy()
        });
      }
    });
    this.timers.push(timer);
  }

  limpar() {
    this.timers.forEach((t) => t.remove(false));
    this.elementos.forEach((e) => e.destroy());
    this.timers = [];
    this.elementos = [];
  }
}
