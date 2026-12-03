/**
 * Renderizador de nomes de estabelecimentos e pontos de interesse em alta definição.
 *
 * Causa técnica corrigida na Etapa 20.3:
 * Como o motor Phaser usa `pixelArt: true` e `image-rendering: pixelated` no canvas 960x540,
 * textos desenhados diretamente no framebuffer do canvas sofriam escalonamento nearest-neighbor.
 * Agora os rótulos são renderizados em uma camada DOM nativa (`#camada-rotulos-mundo`)
 * com nitidez subpixel em qualquer resolução/zoom, sincronizada às coordenadas da câmera do mundo,
 * mantendo fallback seguro para ambientes headless de testes unitários.
 */
export class LocationLabelRenderer {
  constructor(scene, depthBase = 22) {
    this.scene = scene;
    this.depthBase = depthBase;
    this.elementos = [];
    this.rotulosDom = [];
  }

  classificarImportancia(poi) {
    const tipo = poi?.tipo || '';
    if (['taverna', 'dojo', 'base_marinha', 'porto', 'hospedaria', 'estaleiro'].includes(tipo)) {
      return 'principal';
    }
    if (['loja', 'casa', 'caverna'].includes(tipo)) {
      return 'secundario';
    }
    return 'detalhe';
  }

  obterEstiloPorImportancia(nivel) {
    if (nivel === 'principal') {
      return {
        fontSize: '20px',
        scale: 0.5,
        corTexto: '#fef3c7',
        corBordaPlaca: 0xd4a359,
        corFundoPlaca: 0x0b1220,
        alphaFundo: 0.86,
        strokeThickness: 4,
        padX: 8,
        padY: 3
      };
    }
    if (nivel === 'secundario') {
      return {
        fontSize: '18px',
        scale: 0.48,
        corTexto: '#e2e8f0',
        corBordaPlaca: 0x94a3b8,
        corFundoPlaca: 0x0f172a,
        alphaFundo: 0.8,
        strokeThickness: 3,
        padX: 6,
        padY: 2.5
      };
    }
    return {
      fontSize: '16px',
      scale: 0.44,
      corTexto: '#bae6fd',
      corBordaPlaca: 0x38bdf8,
      corFundoPlaca: 0x0f172a,
      alphaFundo: 0.74,
      strokeThickness: 3,
      padX: 5,
      padY: 2
    };
  }

  obterCamadaDom() {
    if (typeof document === 'undefined') return null;
    return document.getElementById('camada-rotulos-mundo');
  }

  criarRotulo(poi, tamanhoTile = 32) {
    if (!poi) return null;

    const nivel = this.classificarImportancia(poi);
    const estilo = this.obterEstiloPorImportancia(nivel);
    const nomeCurto = String(poi.nome || '').split('(')[0].trim();
    const worldX = Math.round(poi.x * tamanhoTile + tamanhoTile / 2);
    const worldY = Math.round((poi.y - 1) * tamanhoTile - 6);

    const camadaDom = this.obterCamadaDom();
    if (camadaDom) {
      const el = document.createElement('div');
      el.className = `rotulo-local-hd rotulo-nivel-${nivel}`;
      el.dataset.poiId = poi.id || '';
      el.textContent = nomeCurto;
      camadaDom.appendChild(el);

      const registroDom = {
        el,
        poiId: poi.id,
        nivel,
        nomeCurto,
        worldX,
        worldY
      };
      this.rotulosDom.push(registroDom);
      return {
        nivel,
        nomeCurto,
        modoRender: 'dom_hd',
        elementoDom: el,
        textoObj: {
          destroy: () => el.remove()
        }
      };
    }

    // Fallback Phaser (testes headless sem #camada-rotulos-mundo)
    if (!this.scene?.add || typeof this.scene.add.text !== 'function') return null;
    const textoObj = this.scene.add.text(worldX, worldY, nomeCurto, {
      fontFamily: 'Georgia, "Trebuchet MS", serif',
      fontSize: estilo.fontSize,
      fontStyle: 'bold',
      color: estilo.corTexto,
      stroke: '#090d16',
      strokeThickness: estilo.strokeThickness,
      shadow: {
        offsetX: 0,
        offsetY: 2,
        color: '#020617',
        blur: 2,
        fill: true
      }
    });
    textoObj.setOrigin?.(0.5, 1);
    textoObj.setScale?.(estilo.scale);
    textoObj.setResolution?.(3);
    textoObj.setDepth?.(this.depthBase + 1);

    const grupo = [textoObj];
    if (typeof this.scene.add.rectangle === 'function') {
      const largEstimada = Math.max(48, Math.round((textoObj.displayWidth || nomeCurto.length * 5.2) + estilo.padX * 2));
      const altEstimada = Math.max(14, Math.round((textoObj.displayHeight || 11) + estilo.padY * 2));
      const placa = this.scene.add.rectangle(
        worldX,
        worldY - altEstimada / 2 + 1,
        largEstimada,
        altEstimada,
        estilo.corFundoPlaca,
        estilo.alphaFundo
      );
      placa.setStrokeStyle?.(1, estilo.corBordaPlaca, 0.85);
      placa.setDepth?.(this.depthBase);
      grupo.unshift(placa);
    }

    this.elementos.push(...grupo);
    return { nivel, nomeCurto, modoRender: 'phaser_hd', textoObj, grupo };
  }

  /**
   * Converte coordenadas do mundo Phaser para coordenadas de tela nativas do DOM
   * acompanhando o scroll, zoom e redimensionamento proporcional do canvas.
   */
  atualizarPosicoesTela(camera) {
    if (this.rotulosDom.length === 0 || !camera?.worldView) return 0;

    const canvas = this.scene?.game?.canvas || document.querySelector('#phaser-container canvas');
    if (!canvas?.getBoundingClientRect) return 0;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return 0;

    const view = camera.worldView;
    const escalaX = rect.width / Math.max(1, view.width);
    const escalaY = rect.height / Math.max(1, view.height);

    let visiveis = 0;
    for (const item of this.rotulosDom) {
      const dentroX = item.worldX >= view.x - 48 && item.worldX <= view.right + 48;
      const dentroY = item.worldY >= view.y - 48 && item.worldY <= view.bottom + 48;

      if (!dentroX || !dentroY) {
        item.el.style.display = 'none';
        continue;
      }

      const screenX = Math.round(rect.left + (item.worldX - view.x) * escalaX);
      const screenY = Math.round(rect.top + (item.worldY - view.y) * escalaY);

      item.el.style.display = 'block';
      item.el.style.transform = `translate3d(${screenX}px, ${screenY}px, 0) translate(-50%, -100%)`;
      visiveis += 1;
    }

    return visiveis;
  }

  limpar() {
    for (const el of this.elementos) {
      el.destroy?.();
    }
    this.elementos = [];

    for (const item of this.rotulosDom) {
      item.el?.remove?.();
    }
    this.rotulosDom = [];
  }
}
