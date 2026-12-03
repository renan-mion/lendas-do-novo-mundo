function parseHexColor(hex, fallback = 0xf59e0b) {
  if (typeof hex === 'number') return hex;
  if (typeof hex === 'string') {
    const clean = hex.trim().replace(/^#/, '');
    const parsed = Number.parseInt(clean, 16);
    if (!Number.isNaN(parsed)) return parsed;
  }
  try {
    return fallback;
  } catch {
    return fallback;
  }
}

/**
 * Renderiza efeitos visuais de combate no Phaser:
 * projéteis, explosões em área, tremor de câmera (screen shake) e hitstop.
 */
export class CombatVFXManager {
  constructor(scene, tamanhoCelula = 48) {
    this.scene = scene;
    this.tam = tamanhoCelula;
  }

  async reproduzir({ tipo, origem, destino, cores = ['#f59e0b', '#ef4444'] }) {
    if (!this.scene?.add || !this.scene?.tweens || !origem || !destino) {
      return;
    }

    const ox = origem.x * this.tam + this.tam / 2;
    const oy = origem.y * this.tam + this.tam / 2;
    const dx = destino.x * this.tam + this.tam / 2;
    const dy = destino.y * this.tam + this.tam / 2;

    const corPrimaria = parseHexColor(cores[0], 0xf59e0b);
    const corSecundaria = parseHexColor(cores[1], 0xffffff);

    try {
      if (tipo === 'projetil') {
        await this.animarProjetil(ox, oy, dx, dy, corPrimaria, corSecundaria);
      } else {
        await this.animarExplosaoArea(dx, dy, cores);
      }

      this.scene.cameras?.main?.shake?.(140, 0.008);
      await this.aguardar(90);
    } catch {
      // Falhas visuais de VFX nunca podem travar a resolução lógica do combate
    }
  }

  animarProjetil(ox, oy, dx, dy, corPrimaria, corSecundaria) {
    return new Promise((resolve) => {
      const externo = this.scene.add.rectangle(ox, oy, 14, 14, corPrimaria).setDepth(30);
      const nucleo = this.scene.add.rectangle(ox, oy, 7, 7, corSecundaria).setDepth(31);

      this.scene.tweens.add({
        targets: [externo, nucleo],
        x: dx,
        y: dy,
        duration: 240,
        ease: 'Power2',
        onComplete: () => {
          externo.destroy?.();
          nucleo.destroy?.();
          resolve();
        }
      });
    });
  }

  animarExplosaoArea(dx, dy, cores) {
    return new Promise((resolve) => {
      const particulas = [];
      const total = 14;

      for (let i = 0; i < total; i++) {
        const angulo = (Math.PI * 2 * i) / total;
        const corNum = parseHexColor(cores[i % cores.length], 0xf59e0b);
        const p = this.scene.add.rectangle(dx, dy, 6, 6, corNum).setDepth(30);
        particulas.push(p);

        this.scene.tweens.add({
          targets: p,
          x: dx + Math.cos(angulo) * 38,
          y: dy + Math.sin(angulo) * 38,
          alpha: 0,
          duration: 260,
          ease: 'Quad.easeOut'
        });
      }

      const finalizar = () => {
        particulas.forEach((p) => p.destroy?.());
        resolve();
      };

      if (this.scene.time?.delayedCall) {
        this.scene.time.delayedCall(280, finalizar);
      } else {
        finalizar();
      }
    });
  }

  aguardar(ms) {
    return new Promise((resolve) => {
      if (this.scene.time?.delayedCall) {
        this.scene.time.delayedCall(ms, resolve);
      } else {
        resolve();
      }
    });
  }
}
