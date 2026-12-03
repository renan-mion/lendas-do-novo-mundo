import abilityIconsData from '../../data/abilities/ability_icons.json';

/**
 * Fábrica centralizada de ícones de habilidades em Pixel Art HD (32x32, fundo transparente).
 * Associa cada habilidade pelo seu identificador único no catálogo `ability_icons.json`,
 * gerando sprites nítidos (crisp-edges) em cache e mantendo suporte a PNGs definitivos futuros.
 */
export class AbilityIconFactory {
  constructor(catalogoCustom = null) {
    this.catalogo = catalogoCustom || abilityIconsData;
    this.cacheDataUrls = new Map();
  }

  obterMetadadosIcone(habilidadeId) {
    const mapa = this.catalogo?.icones || {};
    const entry = mapa[habilidadeId] || this.catalogo?.fallback || {
      silhueta: 'emblema_pirata',
      cores: ['#f59e0b', '#fef3c7', '#78350f'],
      provisorio: true
    };
    return {
      habilidadeId,
      silhueta: entry.silhueta || 'emblema_pirata',
      cores: entry.cores || ['#f59e0b', '#fef3c7', '#78350f'],
      provisorio: Boolean(entry.provisorio),
      pngOpcional: `${this.catalogo?.diretorioPngOpcional || 'public/assets/icons/abilities/'}${habilidadeId}.png`
    };
  }

  gerarDataUrl(habilidadeId, tamanho = 32) {
    const chave = `${habilidadeId}:${tamanho}`;
    if (this.cacheDataUrls.has(chave)) {
      return this.cacheDataUrls.get(chave);
    }

    const meta = this.obterMetadadosIcone(habilidadeId);
    if (typeof document === 'undefined') {
      const svgFallback = this.gerarSvgDataUrl(meta, tamanho);
      this.cacheDataUrls.set(chave, svgFallback);
      return svgFallback;
    }

    const canvas = document.createElement('canvas');
    canvas.width = tamanho;
    canvas.height = tamanho;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const svgFallback = this.gerarSvgDataUrl(meta, tamanho);
      this.cacheDataUrls.set(chave, svgFallback);
      return svgFallback;
    }

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, tamanho, tamanho);
    this.desenharSilhuetaPixelArt(ctx, meta.silhueta, meta.cores, tamanho);

    let url = '';
    try {
      url = canvas.toDataURL('image/png');
    } catch {
      url = '';
    }
    if (!url || url === 'data:,') {
      url = this.gerarSvgDataUrl(meta, tamanho);
    }

    this.cacheDataUrls.set(chave, url);
    return url;
  }

  gerarSvgDataUrl(meta, tamanho = 32) {
    const [prim, sec, borda] = meta.cores;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${tamanho}" height="${tamanho}" viewBox="0 0 16 16" shape-rendering="crispEdges">
      <rect x="2" y="2" width="12" height="12" fill="${borda}"/>
      <rect x="3" y="3" width="10" height="10" fill="${prim}"/>
      <rect x="5" y="5" width="6" height="6" fill="${sec}"/>
    </svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  desenharSilhuetaPixelArt(ctx, silhueta, cores, tamanho) {
    const [prim, sec, sombra] = cores;
    const u = Math.max(1, Math.floor(tamanho / 16));
    const px = (gx, gy, gw, gh, cor) => {
      ctx.fillStyle = cor;
      ctx.fillRect(gx * u, gy * u, gw * u, gh * u);
    };

    // Moldura sutil transparente nas bordas para silhueta legível
    switch (silhueta) {
      case 'botas_passo':
        px(3, 5, 4, 7, sombra);
        px(4, 6, 3, 5, prim);
        px(4, 10, 5, 2, sec);
        px(8, 3, 4, 7, sombra);
        px(9, 4, 3, 5, prim);
        px(9, 8, 5, 2, sec);
        break;
      case 'punho_impacto':
      case 'punho_koka':
        px(4, 4, 8, 8, sombra);
        px(5, 5, 6, 6, prim);
        px(5, 5, 2, 2, sec);
        px(8, 5, 2, 2, sec);
        px(6, 11, 4, 2, sombra);
        break;
      case 'multi_punhos':
        px(2, 3, 5, 5, sombra);
        px(3, 4, 3, 3, prim);
        px(9, 3, 5, 5, sombra);
        px(10, 4, 3, 3, sec);
        px(5, 8, 6, 6, sombra);
        px(6, 9, 4, 4, prim);
        break;
      case 'espada_corte':
      case 'corte_vento':
      case 'adaga_sombra':
        px(11, 2, 3, 3, sec);
        px(9, 4, 3, 3, prim);
        px(7, 6, 3, 3, prim);
        px(5, 8, 3, 3, sec);
        px(3, 10, 4, 2, sombra);
        px(2, 12, 2, 2, sombra);
        break;
      case 'mira_disparo':
        px(4, 3, 8, 1, prim);
        px(4, 12, 8, 1, prim);
        px(3, 4, 1, 8, prim);
        px(12, 4, 1, 8, prim);
        px(7, 2, 2, 12, sec);
        px(2, 7, 12, 2, sec);
        px(7, 7, 2, 2, sombra);
        break;
      case 'olho_haki':
        px(3, 6, 10, 4, sombra);
        px(4, 5, 8, 6, sec);
        px(6, 6, 4, 4, prim);
        px(7, 7, 2, 2, '#090d16');
        break;
      case 'coroa_haoshoku':
      case 'coroa_vontade':
        px(2, 11, 12, 2, sombra);
        px(3, 6, 2, 5, prim);
        px(7, 4, 2, 7, sec);
        px(11, 6, 2, 5, prim);
        px(3, 9, 10, 2, prim);
        break;
      case 'chama_aura':
        px(6, 2, 4, 3, sec);
        px(4, 5, 8, 5, prim);
        px(3, 8, 10, 5, sombra);
        px(6, 7, 4, 5, sec);
        break;
      case 'cristal_gelo':
        px(7, 2, 2, 12, sec);
        px(2, 7, 12, 2, sec);
        px(4, 4, 8, 8, prim);
        px(6, 6, 4, 4, '#ffffff');
        break;
      case 'raio_relampago':
        px(7, 2, 4, 4, sec);
        px(5, 6, 6, 3, prim);
        px(6, 9, 4, 5, sec);
        break;
      case 'onda_agua':
      case 'onda_choque':
      case 'redemoinho_corte':
        px(3, 6, 10, 6, sombra);
        px(4, 4, 8, 6, prim);
        px(6, 3, 5, 3, sec);
        break;
      case 'escudo_aco':
        px(4, 3, 8, 7, sombra);
        px(5, 4, 6, 5, prim);
        px(6, 10, 4, 3, prim);
        px(7, 5, 2, 5, sec);
        break;
      case 'coracao_cura':
        px(3, 4, 4, 4, prim);
        px(9, 4, 4, 4, prim);
        px(4, 7, 8, 4, prim);
        px(6, 11, 4, 2, sombra);
        px(5, 5, 2, 2, sec);
        break;
      case 'presas_fera':
      case 'garra_fera':
        px(3, 3, 2, 9, sec);
        px(7, 2, 2, 11, prim);
        px(11, 3, 2, 9, sec);
        break;
      default:
        px(4, 3, 8, 10, sombra);
        px(5, 4, 6, 8, prim);
        px(6, 6, 4, 4, sec);
        break;
    }
  }
}
