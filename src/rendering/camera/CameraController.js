/**
 * Controla a câmera principal das cenas de exploração e navegação em modo Pixel-Perfect:
 * - Acompanhamento suave sem tremores
 * - Enquadramento centralizado para interiores pequenos
 * - Adaptação automática de zoom e limites ao redimensionar ou girar a tela (desktop / mobile)
 */
export class CameraController {
  constructor(camera, mapaDados, opcoes = {}) {
    this.camera = camera;
    this.mapa = mapaDados;
    this.zoom = opcoes.zoom || 1.5;
    this.suavizacao = opcoes.suavizacao ?? 0.18;
    this.alvoAtual = null;
  }

  recalcularLimites() {
    if (!this.camera || !this.mapa) return;
    const larguraPixels = this.mapa.largura * this.mapa.tamanhoTile;
    const alturaPixels = this.mapa.altura * this.mapa.tamanhoTile;

    const viewW = (this.camera.width || 960) / this.zoom;
    const viewH = (this.camera.height || 540) / this.zoom;

    if (this.mapa.ehInterior && (larguraPixels < viewW || alturaPixels < viewH)) {
      const padX = Math.max(0, Math.ceil((viewW - larguraPixels) / 2));
      const padY = Math.max(0, Math.ceil((viewH - alturaPixels) / 2));
      this.camera.setBounds(-padX, -padY, larguraPixels + padX * 2, alturaPixels + padY * 2);
    } else {
      this.camera.setBounds(0, 0, larguraPixels, alturaPixels);
    }
  }

  configurar(alvoSprite) {
    this.alvoAtual = alvoSprite || this.alvoAtual;
    this.camera.setZoom(this.zoom);
    this.camera.setRoundPixels(true);
    this.recalcularLimites();

    if (this.alvoAtual) {
      this.centralizarImediatamente(this.alvoAtual);
      this.camera.startFollow(this.alvoAtual, true, this.suavizacao, this.suavizacao);
    }
  }

  adaptarAoViewport(perfilTela = null, opcoes = {}) {
    if (!this.camera) return;
    const modo = opcoes.modo || (this.mapa?.ehInterior ? 'interior' : 'exploracao');
    if (perfilTela && !opcoes.manterZoomAtual) {
      const zoomAlvo =
        modo === 'navegacao'
          ? perfilTela.zoomNavegacao
          : modo === 'interior'
          ? perfilTela.zoomInterior
          : perfilTela.zoomExploracao;
      if (typeof zoomAlvo === 'number') {
        this.definirZoom(zoomAlvo);
      }
    }
    this.recalcularLimites();
    if (this.alvoAtual) {
      this.centralizarImediatamente(this.alvoAtual);
    }
  }

  definirZoom(novoZoom) {
    this.zoom = Math.max(1, Math.min(3, novoZoom));
    this.camera.setZoom(this.zoom);
    this.recalcularLimites();
  }

  centralizarImediatamente(alvoSprite) {
    if (!alvoSprite) return;
    this.camera.centerOn(alvoSprite.x, alvoSprite.y);
  }
}
