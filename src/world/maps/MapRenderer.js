import { TIPOS_TILE } from '../tiles/TileCatalog.js';
import { LocationLabelRenderer } from '../../rendering/ui/LocationLabelRenderer.js';
import {
  CAMADAS_PROFUNDIDADE_BASE,
  DepthSortResolver
} from './DepthSortResolver.js';
import { MapVisualProfileResolver } from './MapVisualProfileResolver.js';
import { SeamlessTerrainBuilder } from './SeamlessTerrainBuilder.js';
import { OrganicVegetationComposer } from './OrganicVegetationComposer.js';

export const CAMADAS_PROFUNDIDADE = CAMADAS_PROFUNDIDADE_BASE;

/**
 * Renderizador de mapas em camadas com Y-Sort pela base física / pés (Etapa 23.2.1):
 * - Terrenos contínuos sem emendas (`SeamlessTerrainBuilder`: super-tiles 96x96 / 3x3 em
 *   coordenadas de mundo + transições orgânicas direcionais por bitmask N/E/S/W e cantos)
 * - Composição ecológica e contínua de vegetação (`OrganicVegetationComposer`), 100%
 *   determinística e invariante nas fronteiras de chunks
 * - Ancoragem exata na base física + sombras elípticas de contato com o solo
 * - Interiores e mapas sem tema visual preservam renderização retrocompatível integral.
 */
export class MapRenderer {
  constructor(scene, textureFactory, opcoes = {}) {
    this.scene = scene;
    this.textureFactory = textureFactory;
    this.assetRegistry = opcoes.assetRegistry || null;
    this.assetManager = opcoes.assetManager || null;
    this.depthResolver = opcoes.depthResolver || new DepthSortResolver(32);
    this.visualProfileResolver =
      opcoes.visualProfileResolver || new MapVisualProfileResolver(this.assetRegistry);
    this.seamlessTerrain =
      opcoes.seamlessTerrain || new SeamlessTerrainBuilder(scene);
    this.vegetationComposer =
      opcoes.vegetationComposer || new OrganicVegetationComposer();
    this.objetosRenderizados = [];
    this.rotulosPoi = [];
    this.labelRenderer = new LocationLabelRenderer(scene, CAMADAS_PROFUNDIDADE.ROTULOS_UI);
    this.ultimoRetanguloCulling = null;
  }

  calcularProfundidadeYSort(tileY, deslocamento = 0) {
    return this.depthResolver.calcularPorTileBase(tileY, deslocamento);
  }

  calcularProfundidadePorPes(pesWorldY, tamanhoTile = 32, deslocamento = 0) {
    return this.depthResolver.calcularPorPesPixel(pesWorldY, tamanhoTile, deslocamento);
  }

  obterChaveTileset(mapaDados) {
    return (
      (mapaDados.tileset?.chave && this.scene.textures?.exists(mapaDados.tileset.chave)
        ? mapaDados.tileset.chave
        : null) || this.textureFactory.gerarTilesetBioma(mapaDados.bioma)
    );
  }

  obterTemaVisualAtivo(mapaDados) {
    return this.visualProfileResolver?.obterTemaParaMapa?.(mapaDados) || null;
  }

  obterSementeMapa(mapaDados) {
    if (typeof mapaDados?.arquiteturaVisual?.semente === 'number') {
      return mapaDados.arquiteturaVisual.semente;
    }
    return String(mapaDados?.nome || mapaDados?.id || 'ilha')
      .split('')
      .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  }

  renderizarSombraBase(transf, tipoSombra, registrarGlobal = true) {
    if (!tipoSombra || typeof this.scene?.add?.ellipse !== 'function') return null;
    const cfg = this.depthResolver.calcularSombraBase({
      worldX: transf.worldX,
      pegadaBaseY: transf.pegadaBaseY,
      displayWidth: transf.displayWidth,
      displayHeight: transf.displayHeight,
      tipo: tipoSombra
    });
    const sombra = this.scene.add.ellipse(
      cfg.x,
      cfg.y,
      cfg.largura,
      cfg.altura,
      cfg.corHex,
      cfg.alpha
    );
    sombra.setDepth?.(cfg.depth);
    if (registrarGlobal) {
      this.objetosRenderizados.push(sombra);
    }
    return sombra;
  }

  inferirTipoSombra(assetId, camada, larguraCol, alturaCol) {
    if (camada === 'detalhes_terreno') return null;
    if (!assetId) return null;
    if (
      assetId.startsWith('house_') ||
      assetId.startsWith('shop_') ||
      assetId.startsWith('windmill_') ||
      assetId.startsWith('edificio_') ||
      assetId.startsWith('shed_') ||
      assetId.startsWith('well_') ||
      assetId.startsWith('cart_') ||
      (larguraCol >= 2 && alturaCol >= 2)
    ) {
      return 'construcao';
    }
    if (assetId.startsWith('tree_') || assetId.startsWith('palm_')) {
      return 'arvore';
    }
    if (assetId.startsWith('bush_')) {
      return 'arbusto';
    }
    if (
      assetId.startsWith('rock_') && assetId !== 'rock_flat_01' ||
      assetId.startsWith('barrel_') ||
      assetId.startsWith('crate_') ||
      assetId.startsWith('bench_') ||
      assetId.startsWith('table_') ||
      assetId.startsWith('statue_') ||
      assetId.startsWith('hay_bale')
    ) {
      return 'objeto';
    }
    return null;
  }

  renderizarTerrenoTematico(px, py, assetId, opcoes = {}) {
    if (!assetId || !this.scene?.textures?.exists?.(assetId)) return null;
    const tam = opcoes.tamanhoTile || 32;
    const meta = this.assetRegistry?.obter?.(assetId) || null;
    this.assetManager?.registrarUso?.(assetId);

    const spr = this.scene.add.image(px, py, assetId);
    const crop = this.visualProfileResolver.calcularCropEScalaTerreno(meta, tam);

    if (typeof spr.setCrop === 'function' && typeof spr.setScale === 'function') {
      spr.setCrop(crop.cropX, crop.cropY, crop.cropW, crop.cropH);
      spr.setScale(crop.escalaX, crop.escalaY);
    } else {
      const dim = this.visualProfileResolver.calcularDimensoesNaGrade(meta, { tamanhoTile: tam });
      spr.setDisplaySize?.(dim.displayWidth + 2, dim.displayHeight + 2);
    }

    if (opcoes.flipX) spr.setFlipX?.(true);
    if (opcoes.flipY) spr.setFlipY?.(true);
    spr.setDepth?.(CAMADAS_PROFUNDIDADE.TERRENO_BASE);
    return spr;
  }

  renderizarTransicaoTematica(px, py, transicao, tamanhoTile = 32) {
    if (!transicao?.assetId || !this.scene?.textures?.exists?.(transicao.assetId)) return null;
    const meta = this.assetRegistry?.obter?.(transicao.assetId) || null;
    this.assetManager?.registrarUso?.(transicao.assetId);

    const spr = this.scene.add.image(px, py, transicao.assetId);
    const w = meta?.dimensoes?.largura || 120;
    const h = meta?.dimensoes?.altura || 120;
    const pad = meta?.padding ?? 4;
    const escalaBase = (tamanhoTile + 4) / Math.max(16, Math.min(w, h) - pad * 2);
    const dispW = Math.round(w * escalaBase);
    const dispH = Math.round(h * escalaBase);

    spr.setDisplaySize?.(dispW, dispH);
    if (transicao.flipX) spr.setFlipX?.(true);
    spr.setAlpha?.(transicao.alpha ?? 0.88);
    spr.setDepth?.(CAMADAS_PROFUNDIDADE.DETALHES_TERRENO);
    return spr;
  }

  renderizar(mapaDados) {
    this.limpar();
    const criados = this.renderizarSubRegiao(
      mapaDados,
      0,
      0,
      mapaDados.largura - 1,
      mapaDados.altura - 1
    );
    this.objetosRenderizados.push(...criados);
    this.renderizarConstrucoesMultitile(mapaDados);
    this.renderizarDecoracoesIndividuais(mapaDados);
    this.renderizarObjetosCenario(mapaDados);
    this.renderizarIndicadoresPontosInteresse(mapaDados);
  }

  /**
   * Renderiza apenas o retângulo de tiles [inicioX..fimX, inicioY..fimY] (usado pelo RegionLoader/ChunkManager)
   * garantindo continuidade absoluta entre fronteiras de chunks.
   */
  renderizarSubRegiao(mapaDados, inicioX, inicioY, fimX, fimY, opcoes = {}) {
    const chaveTileset = this.obterChaveTileset(mapaDados);
    const tam = mapaDados.tamanhoTile || 32;
    const { terreno, decoracao, objetosBaixos, objetos, primeiroPlano } = mapaDados.camadas;
    const temaAtivo = this.obterTemaVisualAtivo(mapaDados);
    const semente = this.obterSementeMapa(mapaDados);
    const zonasPraca = mapaDados.composicaoVisual?.zonasPracaPedra || [];
    const usarSeamless = Boolean(temaAtivo && this.seamlessTerrain?.garantirTexturas?.());
    const criados = [];

    // Em runtime com canvas (Web/Electron/Android), compõe todo o terreno da sub-região
    // em 1 única textura orgânica curva (bordas suaves em TODOS os pares + 1 draw call!)
    let usouChunkOrganico = false;
    if (usarSeamless && typeof this.seamlessTerrain?.gerarOuObterChunkTerreno === 'function') {
      const chunkTex = this.seamlessTerrain.gerarOuObterChunkTerreno(
        mapaDados,
        inicioX,
        inicioY,
        fimX,
        fimY
      );
      if (chunkTex) {
        const sprChunk = this.scene.add.image(
          chunkTex.worldCenterX,
          chunkTex.worldCenterY,
          chunkTex.key
        );
        sprChunk.setDisplaySize?.(chunkTex.worldWidth, chunkTex.worldHeight);
        sprChunk.setDepth?.(CAMADAS_PROFUNDIDADE.TERRENO_BASE);
        criados.push(sprChunk);
        usouChunkOrganico = true;
      }
    }

    for (let y = inicioY; y <= fimY; y++) {
      for (let x = inicioX; x <= fimX; x++) {
        const px = x * tam + tam / 2;
        const py = y * tam + tam / 2;

        // 1. TERRENO BASE (quando o chunk orgânico já cobriu o chão, desenha apenas pontes/escadas)
        const tileTerreno = terreno?.[y]?.[x] ?? TIPOS_TILE.VAZIO;
        if (usouChunkOrganico) {
          if (tileTerreno === TIPOS_TILE.PONTE || tileTerreno === TIPOS_TILE.ESCADA) {
            const sprEstrutura = this.scene.add.image(px, py, chaveTileset, tileTerreno);
            sprEstrutura.setDepth(CAMADAS_PROFUNDIDADE.DETALHES_TERRENO + 0.2);
            criados.push(sprEstrutura);
          }
        } else if (tileTerreno !== TIPOS_TILE.VAZIO) {
          let sprTerreno = null;
          if (temaAtivo) {
            const naPracaPedra = this.visualProfileResolver.estaEmZonaPracaPedra(x, y, zonasPraca);

            if (tileTerreno === TIPOS_TILE.PONTE || tileTerreno === TIPOS_TILE.ESCADA) {
              const tipoSub = tileTerreno === TIPOS_TILE.PONTE ? TIPOS_TILE.ESTRADA : TIPOS_TILE.GRAMA;
              if (usarSeamless) {
                const kSub = this.seamlessTerrain.resolverChaveTerreno(tipoSub, terreno, x, y, { naPracaPedra });
                if (kSub) {
                  const sSub = this.scene.add.image(px, py, kSub, this.seamlessTerrain.obterFrameMundo(x, y));
                  sSub.setDepth(CAMADAS_PROFUNDIDADE.TERRENO_BASE);
                  criados.push(sSub);
                }
              } else {
                const pisoSub = this.visualProfileResolver.resolverTerrenoTile(temaAtivo.id, tipoSub, x, y, semente, { zonasPracaPedra: zonasPraca });
                if (pisoSub) {
                  const baseSub = this.renderizarTerrenoTematico(px, py, pisoSub.assetId, { tamanhoTile: tam, flipX: pisoSub.flipX, flipY: pisoSub.flipY });
                  if (baseSub) criados.push(baseSub);
                }
              }
              const sprEstrutura = this.scene.add.image(px, py, chaveTileset, tileTerreno);
              sprEstrutura.setDepth(CAMADAS_PROFUNDIDADE.DETALHES_TERRENO + 0.2);
              criados.push(sprEstrutura);
              sprTerreno = sprEstrutura;
            } else if (usarSeamless) {
              const chaveSeam = this.seamlessTerrain.resolverChaveTerreno(tileTerreno, terreno, x, y, { naPracaPedra });
              if (chaveSeam) {
                const frameMundo = this.seamlessTerrain.obterFrameMundo(x, y);
                sprTerreno = this.scene.add.image(px, py, chaveSeam, frameMundo);
                sprTerreno.setDepth(CAMADAS_PROFUNDIDADE.TERRENO_BASE);
                criados.push(sprTerreno);
              }
            } else {
              const resTer = this.visualProfileResolver.resolverTerrenoTile(
                temaAtivo.id,
                tileTerreno,
                x,
                y,
                semente,
                { zonasPracaPedra: zonasPraca }
              );
              if (resTer) {
                sprTerreno = this.renderizarTerrenoTematico(px, py, resTer.assetId, {
                  tamanhoTile: tam,
                  flipX: resTer.flipX,
                  flipY: resTer.flipY
                });
                if (sprTerreno) criados.push(sprTerreno);
              }
            }
          }

          if (!sprTerreno) {
            const spr = this.scene.add.image(px, py, chaveTileset, tileTerreno);
            spr.setDepth(CAMADAS_PROFUNDIDADE.TERRENO_BASE);
            criados.push(spr);
          }

          // 1b. TRANSIÇÕES ORGÂNICAS ENTRE TERRENOS
          if (temaAtivo && tileTerreno !== TIPOS_TILE.PONTE && tileTerreno !== TIPOS_TILE.ESCADA) {
            if (usarSeamless) {
              const bordas = this.seamlessTerrain.resolverOverlaysBorda(terreno, x, y);
              for (const kBorda of bordas) {
                const sprBorda = this.scene.add.image(px, py, kBorda);
                sprBorda.setDepth(CAMADAS_PROFUNDIDADE.DETALHES_TERRENO);
                criados.push(sprBorda);
              }
            } else {
              const trans = this.visualProfileResolver.resolverTransicaoVizinhos(
                temaAtivo.id,
                terreno,
                x,
                y,
                semente
              );
              if (trans) {
                const sprTrans = this.renderizarTransicaoTematica(px, py, trans, tam);
                if (sprTrans) criados.push(sprTrans);
              }
            }
          }
        }

        // 2. COMPOSIÇÃO ECOLÓGICA CONTÍNUA DE VEGETAÇÃO, FLORES E ROCHAS (Tema Visual ativo)
        if (temaAtivo) {
          const tileObj = objetos?.[y]?.[x] ?? TIPOS_TILE.VAZIO;
          if (tileObj === TIPOS_TILE.ENTRADA_CAVERNA) {
            const sprCav = this.scene.add.image(px, py, chaveTileset, tileObj);
            sprCav.setDepth(this.calcularProfundidadeYSort(y, 0.002));
            criados.push(sprCav);
          } else {
            const itensOrganicos = this.vegetationComposer.comporCelula(mapaDados, x, y, semente);
            for (const item of itensOrganicos) {
              if (!this.scene?.textures?.exists?.(item.assetId)) continue;
              const sprOrg = this.renderizarObjetoCatalogo(
                {
                  assetId: item.assetId,
                  x,
                  y,
                  escala: item.escala,
                  flipX: item.flipX,
                  offsetX: item.offsetX,
                  offsetY: item.offsetY,
                  camada: item.camada,
                  tipoSombra: item.tipoSombra
                },
                mapaDados,
                false,
                criados
              );
              if (sprOrg) criados.push(sprOrg);
            }
          }
        } else {
          // Fluxo legado / interiores (100% preservado sem alterações)
          const tileDecor = decoracao?.[y]?.[x] ?? TIPOS_TILE.VAZIO;
          if (tileDecor !== TIPOS_TILE.VAZIO) {
            const sprDecor = this.scene.add.image(px, py, chaveTileset, tileDecor);
            sprDecor.setAlpha(0.92);
            sprDecor.setDepth(CAMADAS_PROFUNDIDADE.DETALHES_TERRENO);
            criados.push(sprDecor);
          }

          const tileBaixo = objetosBaixos?.[y]?.[x] ?? TIPOS_TILE.VAZIO;
          if (tileBaixo !== TIPOS_TILE.VAZIO) {
            const sprBaixo = this.scene.add.image(px, py, chaveTileset, tileBaixo);
            sprBaixo.setDepth(CAMADAS_PROFUNDIDADE.OBJETOS_BAIXOS);
            criados.push(sprBaixo);
          }

          const tileObj = objetos?.[y]?.[x] ?? TIPOS_TILE.VAZIO;
          if (tileObj !== TIPOS_TILE.VAZIO) {
            const sprObj = this.scene.add.image(px, py, chaveTileset, tileObj);
            sprObj.setDepth(this.calcularProfundidadeYSort(y, 0.002));
            criados.push(sprObj);
          }
        }

        // 3. PRIMEIRO PLANO
        const tileTopo = primeiroPlano?.[y]?.[x] ?? TIPOS_TILE.VAZIO;
        if (tileTopo !== TIPOS_TILE.VAZIO) {
          const sprTopo = this.scene.add.image(px, py, chaveTileset, tileTopo);
          sprTopo.setDepth(CAMADAS_PROFUNDIDADE.PRIMEIRO_PLANO);
          criados.push(sprTopo);
        }
      }
    }

    if (opcoes.incluirObjetosCenario !== false && Array.isArray(mapaDados.objetosCenario)) {
      const objetosChunk = this.renderizarObjetosCenarioNaSubRegiao(
        mapaDados,
        inicioX,
        inicioY,
        fimX,
        fimY
      );
      criados.push(...objetosChunk);
    }

    if (
      opcoes.incluirComposicaoVisual !== false &&
      temaAtivo &&
      Array.isArray(mapaDados.composicaoVisual?.elementos)
    ) {
      const elementosChunk = this.renderizarComposicaoVisualNaSubRegiao(
        mapaDados,
        inicioX,
        inicioY,
        fimX,
        fimY
      );
      criados.push(...elementosChunk);
    }

    return criados;
  }

  renderizarObjetosCenarioNaSubRegiao(mapaDados, inicioX, inicioY, fimX, fimY) {
    const criados = [];
    for (const obj of mapaDados.objetosCenario || []) {
      if (obj.x < inicioX || obj.x > fimX || obj.y < inicioY || obj.y > fimY) continue;
      const spr = this.renderizarObjetoCatalogo(obj, mapaDados, false, criados);
      if (spr) criados.push(spr);
    }
    return criados;
  }

  renderizarComposicaoVisualNaSubRegiao(mapaDados, inicioX, inicioY, fimX, fimY) {
    const criados = [];
    for (const el of mapaDados.composicaoVisual?.elementos || []) {
      if (el.x < inicioX || el.x > fimX || el.y < inicioY || el.y > fimY) continue;
      const spr = this.renderizarObjetoCatalogo(
        {
          ...el,
          usarEscalaGrid32: el.escala === undefined
        },
        mapaDados,
        false,
        criados
      );
      if (spr) criados.push(spr);
    }
    return criados;
  }

  renderizarObjetosCenario(mapaDados) {
    const criados = [];
    for (const obj of mapaDados.objetosCenario || []) {
      const spr = this.renderizarObjetoCatalogo(obj, mapaDados, true);
      if (spr) criados.push(spr);
    }
    return criados;
  }

  /**
   * Renderiza um objeto com dimensões arbitrárias ancorado exatamente pela base física,
   * com sombra de contato no solo (quando aplicável) e Y-Sort contínuo.
   */
  renderizarObjetoCatalogo(instancia, mapaDados, registrarGlobal = true, listaChunkDestino = null) {
    const chave = instancia.chaveTextura || instancia.chave || instancia.assetId;
    if (!chave || !this.scene?.textures?.exists?.(chave)) return null;

    const tam = mapaDados?.tamanhoTile || 32;
    const meta = this.assetRegistry?.obter?.(instancia.assetId || chave) || null;
    this.assetManager?.registrarUso?.(chave);

    const larguraPx = instancia.larguraPx ?? meta?.dimensoes?.largura ?? tam;
    const alturaPx = instancia.alturaPx ?? meta?.dimensoes?.altura ?? tam;
    const escalaBaseMeta =
      instancia.usarEscalaGrid32 && meta?.escalaGridBase32
        ? meta.escalaGridBase32
        : meta?.escala ?? 1;
    const escala = instancia.escala ?? escalaBaseMeta;
    const ancoragem = instancia.ancoragem || meta?.ancoragem || meta?.origem || { x: 0.5, y: 1.0, baseFisicaOffsetY: 0 };
    const larguraCol = instancia.colisao?.larguraTiles ?? meta?.colisao?.larguraTiles ?? 1;
    const alturaCol = instancia.colisao?.alturaTiles ?? meta?.colisao?.alturaTiles ?? 1;
    const camada = instancia.camada || meta?.camada || 'objetos_altos';

    const transf = this.depthResolver.resolverTransformacaoObjeto({
      tileX: instancia.x,
      tileY: instancia.y,
      larguraTilesColisao: larguraCol,
      alturaTilesColisao: alturaCol,
      larguraPx,
      alturaPx,
      escala,
      ancoragem,
      tamanhoTile: tam,
      deslocamentoProfundidade: 0.002
    });

    const posXFinal = transf.worldX + (instancia.offsetX || 0);
    const posYFinal = transf.worldY + (instancia.offsetY || 0);

    // Sombra de contato com o solo (ancora visualmente árvores, arbustos, rochas e construções)
    const tipoSombra =
      instancia.tipoSombra !== undefined
        ? instancia.tipoSombra
        : this.inferirTipoSombra(instancia.assetId || chave, camada, larguraCol, alturaCol);
    if (tipoSombra) {
      const sombra = this.renderizarSombraBase(
        {
          ...transf,
          worldX: posXFinal,
          pegadaBaseY: posYFinal
        },
        tipoSombra,
        registrarGlobal
      );
      if (sombra && !registrarGlobal && Array.isArray(listaChunkDestino)) {
        listaChunkDestino.push(sombra);
      }
    }

    const usarSpriteAnimado = Boolean(instancia.animacao && typeof this.scene.add.sprite === 'function');
    const objVisual = usarSpriteAnimado
      ? this.scene.add.sprite(posXFinal, posYFinal, chave, instancia.frame ?? 0)
      : this.scene.add.image(posXFinal, posYFinal, chave, instancia.frame ?? 0);

    objVisual.setOrigin?.(transf.originX, transf.originY);
    objVisual.setDisplaySize?.(transf.displayWidth, transf.displayHeight);
    if (instancia.flipX) {
      objVisual.setFlipX?.(true);
    }
    if (typeof instancia.alpha === 'number') {
      objVisual.setAlpha?.(instancia.alpha);
    }

    const depthFinal =
      camada === 'detalhes_terreno'
        ? CAMADAS_PROFUNDIDADE.DETALHES_TERRENO
        : camada === 'objetos_baixos'
        ? CAMADAS_PROFUNDIDADE.OBJETOS_BAIXOS
        : camada === 'efeitos'
        ? CAMADAS_PROFUNDIDADE.EFEITOS
        : camada === 'primeiro_plano'
        ? CAMADAS_PROFUNDIDADE.PRIMEIRO_PLANO
        : transf.depth;

    objVisual.setDepth?.(depthFinal);

    if (usarSpriteAnimado && this.scene.anims?.exists?.(instancia.animacao)) {
      objVisual.play?.(instancia.animacao);
    }

    if (registrarGlobal) {
      this.objetosRenderizados.push(objVisual);
    }
    return objVisual;
  }

  atualizarCullingCamera(camera, margemPx = 64) {
    if (!camera || !camera.worldView || camera.worldView.width <= 0 || camera.worldView.height <= 0) {
      return 0;
    }
    const view = camera.worldView;
    const minX = view.x - margemPx;
    const maxX = view.right + margemPx;
    const minY = view.y - margemPx;
    const maxY = view.bottom + margemPx;

    if (
      this.ultimoRetanguloCulling &&
      Math.abs(this.ultimoRetanguloCulling.minX - minX) < 16 &&
      Math.abs(this.ultimoRetanguloCulling.minY - minY) < 16
    ) {
      return -1;
    }

    this.ultimoRetanguloCulling = { minX, maxX, minY, maxY };
    let visiveis = 0;

    for (const obj of this.objetosRenderizados) {
      const dentro = obj.x >= minX && obj.x <= maxX && obj.y >= minY && obj.y <= maxY;
      if (obj.visible !== dentro) {
        obj.setVisible(dentro);
      }
      if (dentro) visiveis += 1;
    }
    return visiveis;
  }

  renderizarConstrucoesMultitile(mapaDados) {
    const tam = mapaDados.tamanhoTile || 32;
    const temaAtivo = this.obterTemaVisualAtivo(mapaDados);

    for (const bld of mapaDados.construcoesMultitile || []) {
      const visualOverride = temaAtivo
        ? this.visualProfileResolver.resolverConstrucaoVisual(mapaDados, bld)
        : null;

      if (visualOverride && this.scene.textures?.exists?.(visualOverride.assetId)) {
        this.renderizarObjetoCatalogo(
          {
            assetId: visualOverride.assetId,
            x: bld.x,
            y: bld.y,
            colisao: { larguraTiles: bld.larguraTiles, alturaTiles: bld.alturaTiles },
            escala: visualOverride.escala,
            usarEscalaGrid32: visualOverride.escala === undefined,
            offsetX: visualOverride.offsetX || 0,
            offsetY: visualOverride.offsetY || 0,
            camada: 'objetos_altos',
            tipoSombra: 'construcao'
          },
          mapaDados,
          true
        );
        continue;
      }

      if (!this.scene.textures?.exists(bld.chaveTextura)) continue;
      this.renderizarObjetoMultiTile(
        bld.x,
        bld.y,
        bld.larguraTiles,
        bld.alturaTiles,
        bld.chaveTextura,
        0,
        tam
      );
    }
  }

  renderizarDecoracoesIndividuais(mapaDados) {
    const tam = mapaDados.tamanhoTile || 32;
    const temaAtivo = this.obterTemaVisualAtivo(mapaDados);
    const semente = this.obterSementeMapa(mapaDados);

    for (const dec of mapaDados.decoracoes || []) {
      const visualDec = temaAtivo
        ? this.visualProfileResolver.resolverDecoracaoVisual(mapaDados, dec, semente)
        : null;

      if (visualDec && this.scene.textures?.exists?.(visualDec.assetId)) {
        this.renderizarObjetoCatalogo(
          {
            assetId: visualDec.assetId,
            x: dec.x,
            y: dec.y,
            escala: visualDec.escala,
            usarEscalaGrid32: true,
            camada: dec.solido ? 'objetos_altos' : 'objetos_baixos'
          },
          mapaDados,
          true
        );
        continue;
      }

      if (!this.scene.textures?.exists(dec.chave)) continue;
      const meta = this.assetRegistry?.obter?.(dec.chave) || null;
      if (meta && (meta.dimensoes.altura > tam || meta.dimensoes.largura > tam)) {
        this.renderizarObjetoCatalogo(
          {
            assetId: dec.chave,
            chave: dec.chave,
            x: dec.x,
            y: dec.y,
            camada: dec.solido ? 'objetos_altos' : meta.camada || 'objetos_baixos'
          },
          mapaDados,
          true
        );
        continue;
      }

      const px = dec.x * tam + tam / 2;
      const py = dec.y * tam + tam / 2;
      const spr = this.scene.add.image(px, py, dec.chave);
      spr.setDepth(
        dec.solido
          ? this.calcularProfundidadeYSort(dec.y, 0.002)
          : CAMADAS_PROFUNDIDADE.OBJETOS_BAIXOS
      );
      this.objetosRenderizados.push(spr);
    }
  }

  renderizarObjetoMultiTile(tileX, tileY, larguraTiles, alturaTiles, chaveTextura, frame = 0, tam = 32) {
    const meta = this.assetRegistry?.obter?.(chaveTextura) || null;
    const larguraPx = meta?.dimensoes?.largura || larguraTiles * tam;
    const alturaPx = meta?.dimensoes?.altura || alturaTiles * tam;
    const ancoragem = meta?.ancoragem || { x: 0.5, y: 1.0, baseFisicaOffsetY: 0 };

    const transf = this.depthResolver.resolverTransformacaoObjeto({
      tileX,
      tileY,
      larguraTilesColisao: larguraTiles,
      alturaTilesColisao: alturaTiles,
      larguraPx,
      alturaPx,
      escala: meta?.escala ?? 1,
      ancoragem,
      tamanhoTile: tam,
      deslocamentoProfundidade: 0.002
    });

    this.renderizarSombraBase(transf, 'construcao', true);
    const spr = this.scene.add.image(transf.worldX, transf.worldY, chaveTextura, frame);
    spr.setOrigin?.(transf.originX, transf.originY);
    spr.setDisplaySize?.(transf.displayWidth, transf.displayHeight);
    spr.setDepth(transf.depth);
    this.objetosRenderizados.push(spr);
    return spr;
  }

  renderizarIndicadoresPontosInteresse(mapaDados) {
    const tam = mapaDados.tamanhoTile || 32;
    for (const poi of mapaDados.pontosInteresse || []) {
      const criado = this.labelRenderer.criarRotulo(poi, tam);
      if (criado?.textoObj) {
        this.rotulosPoi.push(criado.textoObj);
      }
    }
  }

  atualizarRotulosTela(camera) {
    return this.labelRenderer?.atualizarPosicoesTela?.(camera) ?? 0;
  }

  obterMetricasRenderizacao() {
    let visiveis = 0;
    for (const obj of this.objetosRenderizados) {
      if (obj && obj.visible !== false) visiveis += 1;
    }
    return {
      totalObjetosGlobais: this.objetosRenderizados.length,
      objetosGlobaisVisiveis: visiveis,
      totalRotulosPoi: this.rotulosPoi.length
    };
  }

  limparObjetosGlobaisSemRotulos() {
    for (const obj of this.objetosRenderizados) {
      obj?.destroy?.();
    }
    this.objetosRenderizados = [];
    this.ultimoRetanguloCulling = null;
  }

  limpar() {
    for (const obj of this.objetosRenderizados) {
      obj?.destroy?.();
    }
    this.seamlessTerrain?.limparChunks?.();
    this.labelRenderer?.limpar();
    this.objetosRenderizados = [];
    this.rotulosPoi = [];
    this.ultimoRetanguloCulling = null;
  }
}
