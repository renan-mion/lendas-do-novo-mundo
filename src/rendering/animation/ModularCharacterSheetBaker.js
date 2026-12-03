import { AppearanceManager } from '../../entities/character/appearance/AppearanceManager.js';
import {
  DIRECOES_PERSONAGEM,
  ESTADOS_ANIMACAO_PERSONAGEM,
  STATUS_DISPONIBILIDADE_ASSET,
  validarEstruturaContrato
} from '../../entities/character/appearance/CharacterAppearanceContract.js';
import {
  ORDEM_CAMADAS_MODULARES,
  ORDEM_CAMADAS_POR_DIRECAO
} from '../../entities/character/appearance/CharacterLayerComposer.js';
import { CharacterSheetLRUCache } from './CharacterSheetLRUCache.js';
import { CharacterPartAssetLoader } from './CharacterPartAssetLoader.js';
import { PaletteRecolorEngine } from './PaletteRecolorEngine.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';

export const VERSAO_BAKER_MODULAR = 1;

export const CODIGOS_DIAGNOSTICO_BAKER = Object.freeze({
  APARENCIA_INVALIDA: 'APARENCIA_INVALIDA',
  RIG_NAO_ENCONTRADO: 'RIG_NAO_ENCONTRADO',
  PECA_NAO_ENCONTRADA_MANIFESTO: 'PECA_NAO_ENCONTRADA_MANIFESTO',
  ASSET_PLANEJADO: 'ASSET_PLANEJADO',
  ARQUIVO_AUSENTE: 'ARQUIVO_AUSENTE',
  FALHA_CARREGAMENTO: 'FALHA_CARREGAMENTO',
  DIRECAO_INCOMPATIVEL: 'DIRECAO_INCOMPATIVEL',
  ANIMACAO_INCOMPATIVEL: 'ANIMACAO_INCOMPATIVEL',
  ANCORA_INVALIDA: 'ANCORA_INVALIDA',
  FALHA_COMPOSICAO: 'FALHA_COMPOSICAO',
  FALLBACK_PROCEDURAL_UTILIZADO: 'FALLBACK_PROCEDURAL_UTILIZADO',
  FALHA_REGISTRO_TEXTURA_PHASER: 'FALHA_REGISTRO_TEXTURA_PHASER',
  MASCARA_RECOLORACAO_INVALIDA: 'MASCARA_RECOLORACAO_INVALIDA'
});

const ANCORA_POR_CAMADA = Object.freeze({
  shadow: 'pes',
  body: 'pes',
  skin: 'pes',
  footwear: 'pes',
  bottom: 'quadril',
  top: 'ombros',
  outerwear: 'ombros',
  backGear: 'costas',
  racialFeatures: 'cabeca',
  head: 'cabeca',
  eyes: 'olhos',
  expression: 'rosto',
  facialHair: 'rosto',
  faceMark: 'rosto',
  hair: 'cabelo',
  headgear: 'chapeu',
  accessories: 'acessorio',
  weaponBack: 'maoSecundaria',
  weaponFront: 'arma'
});

const CATEGORIA_OFFSET_POR_CAMADA = Object.freeze({
  headgear: 'headgear',
  accessories: 'eyewear',
  backGear: 'cape',
  weaponFront: 'weapon',
  weaponBack: 'weapon'
});

function parseHexRGB(hex) {
  if (typeof hex !== 'string') return null;
  const limpo = hex.trim().replace('#', '');
  if (limpo.length !== 6) return null;
  const n = Number.parseInt(limpo, 16);
  if (Number.isNaN(n)) return null;
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255
  };
}

/**
 * ModularCharacterSheetBaker (Etapa 24.2)
 *
 * Responsável pela composição visual determinística de spritesheets de personagens
 * a partir de peças modulares (19 camadas, ordenação por direção, rigs e âncoras da Etapa 24.1),
 * com:
 * - Suporte a OffscreenCanvas com fallback automático para HTMLCanvasElement
 * - Preservação de transparência alfa e renderização pixel-art sem interpolação destrutiva
 * - Diferenciação estrita entre assets `disponivel`, `planejado` e `ausente`
 * - Cache LRU com limite de memória e proteção contra destruição de texturas em uso no Phaser
 * - Fallback procedural integrado (`ProceduralTextureFactory`) sem quebrar o sistema existente
 * - Diagnósticos estruturados e silenciosos no console normal.
 */
export class ModularCharacterSheetBaker {
  constructor(opcoes = {}) {
    this.scene = opcoes.scene || opcoes.assetManager?.scene || null;
    this.bus = opcoes.bus || opcoes.assetManager?.bus || null;
    this.assetManager = opcoes.assetManager || null;
    this.appearanceManager = opcoes.appearanceManager || new AppearanceManager();
    this.rigResolver = opcoes.rigResolver || this.appearanceManager.rigResolver;
    this.manifestValidator = opcoes.manifestValidator || this.appearanceManager.manifestValidator;
    this.layerComposer = opcoes.layerComposer || this.appearanceManager.layerComposer;
    this.proceduralFactory = opcoes.proceduralFactory || null;
    this.recolorEngine = opcoes.recolorEngine || new PaletteRecolorEngine();

    this.partLoader =
      opcoes.partLoader ||
      new CharacterPartAssetLoader({
        manifestValidator: this.manifestValidator,
        assetManager: this.assetManager,
        scene: this.scene,
        carregarImagemFn: opcoes.carregarImagemFn
      });

    this.preferirOffscreenCanvas = opcoes.preferirOffscreenCanvas !== false;
    this.canvasFactory = typeof opcoes.canvasFactory === 'function' ? opcoes.canvasFactory : null;
    this.versaoAssets = opcoes.versaoAssets ?? (this.manifestValidator?.manifesto?.versao || 1);
    this.emitirLogsUi = Boolean(opcoes.emitirLogsUi);
    this.ultimosDiagnosticos = [];
    this.cenasVinculadas = new WeakSet();

    this.cache =
      opcoes.cache ||
      new CharacterSheetLRUCache({
        maxEntradas: opcoes.maxEntradasCache ?? 32,
        maxBytes: opcoes.maxBytesCache ?? 24 * 1024 * 1024,
        onEvict: (chave, valor) => this.liberarRecursosEntrada(chave, valor)
      });

    if (this.scene) {
      this.vincularCena(this.scene);
    }
  }

  vincularCena(novaCena) {
    if (!novaCena) return;
    this.scene = novaCena;
    this.partLoader?.vincularCena?.(novaCena);

    if (!this.cenasVinculadas.has(novaCena) && typeof novaCena.events?.once === 'function') {
      this.cenasVinculadas.add(novaCena);
      novaCena.events.once('shutdown', () => {
        this.aoEncerrarCena(novaCena);
      });
    }
  }

  vincularProceduralFactory(factory) {
    this.proceduralFactory = factory;
  }

  aoEncerrarCena(cenaEncerrada) {
    // Libera apenas referências marcadas como pertencentes à cena encerrada
    for (const [chave, item] of this.cache.entradas.entries()) {
      if (item.valor?.cenaRegistrada === cenaEncerrada) {
        item.valor.cenaRegistrada = null;
        this.cache.liberar(chave);
      }
    }
    this.cache.aplicarLimites();
  }

  liberarRecursosEntrada(chave, valor) {
    const chaveTextura = valor?.chaveTextura || chave;
    if (
      valor?.origem === 'modular' &&
      this.scene?.textures?.exists?.(chaveTextura) &&
      typeof this.scene.textures.remove === 'function'
    ) {
      this.scene.textures.remove(chaveTextura);
    }
    if (valor && typeof valor === 'object') {
      valor.canvas = null;
      valor.cenaRegistrada = null;
    }
  }

  registrarDiagnostico(lista, codigo, severidade, mensagem, detalhes = {}) {
    const item = {
      codigo,
      severidade,
      mensagem,
      detalhes,
      timestamp: Date.now()
    };
    lista.push(item);

    if (codigo === CODIGOS_DIAGNOSTICO_BAKER.ARQUIVO_AUSENTE) {
      this.bus?.emit?.(EVENTOS_JOGO.ASSET_AUSENTE, {
        chave: detalhes.partId || detalhes.chave || 'peca_modular',
        caminho: detalhes.caminho || null,
        motivo: mensagem
      });
    } else if (this.emitirLogsUi && severidade === 'erro') {
      this.bus?.emit?.(EVENTOS_JOGO.LOG_REGISTRADO, {
        mensagem: `[CharacterBaker] ${codigo}: ${mensagem}`
      });
    }
    return item;
  }

  /**
   * Cria uma superfície de desenho compatível com navegador, Electron, Capacitor Android
   * e ambientes headless/testes sem OffscreenCanvas.
   */
  criarSuperficieCanvas(largura, altura, opcoes = {}) {
    if (this.canvasFactory) {
      const custom = this.canvasFactory(largura, altura);
      if (custom) {
        const ctx = custom.getContext?.('2d') || null;
        if (ctx) ctx.imageSmoothingEnabled = false;
        return { canvas: custom, ctx, tipoSurface: 'custom' };
      }
    }

    const usarOffscreen =
      !opcoes.exigirHtmlCanvas &&
      this.preferirOffscreenCanvas &&
      typeof OffscreenCanvas !== 'undefined';

    if (usarOffscreen) {
      try {
        const off = new OffscreenCanvas(largura, altura);
        const ctx = off.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          return { canvas: off, ctx, tipoSurface: 'OffscreenCanvas' };
        }
      } catch {
        // Fallback automático para HTMLCanvasElement
      }
    }

    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const el = document.createElement('canvas');
      el.width = largura;
      el.height = altura;
      const ctx = el.getContext('2d');
      if (ctx) ctx.imageSmoothingEnabled = false;
      return { canvas: el, ctx, tipoSurface: 'HTMLCanvasElement' };
    }

    return { canvas: null, ctx: null, tipoSurface: 'indisponivel' };
  }

  /**
   * Gera chave determinística completa para o cache LRU com base na aparência normalizada,
   * rig, direções, animação, versão dos assets e parâmetros de layout.
   */
  calcularChaveCache(aparenciaNormalizada, parametros = {}) {
    const {
      rigId = aparenciaNormalizada?.anatomia?.rigId || 'humanoide_padrao',
      direcoes = [...DIRECOES_PERSONAGEM],
      animacao = 'walk',
      framesPorDirecao = 3,
      escala = 1,
      registrarNoPhaser = true,
      paletasPorCamada = null,
      regioesRecoloridas = null
    } = parametros;

    const { composicaoCamadas, ...aparenciaEstavel } = aparenciaNormalizada || {};
    return CharacterSheetLRUCache.gerarChaveDeterministica(
      {
        versaoBaker: VERSAO_BAKER_MODULAR,
        versaoAssets: this.versaoAssets,
        rigId,
        direcoes,
        animacao,
        framesPorDirecao,
        escala,
        registrarNoPhaser: Boolean(registrarNoPhaser),
        paletasPorCamada: paletasPorCamada || aparenciaEstavel?.paletasPorCamada || null,
        regioesRecoloridas: regioesRecoloridas || aparenciaEstavel?.regioesRecoloridas || null,
        aparencia: aparenciaEstavel
      },
      'mod_char'
    );
  }

  /**
   * Normaliza/valida a aparência de entrada aceitando contrato modular v2 e formatos legados.
   */
  prepararAparencia(aparenciaEntrada, racaIdFallback = 'humano', modoEstrito = false, diagnosticos = []) {
    if (!aparenciaEntrada || typeof aparenciaEntrada !== 'object') {
      this.registrarDiagnostico(
        diagnosticos,
        CODIGOS_DIAGNOSTICO_BAKER.APARENCIA_INVALIDA,
        'erro',
        'Objeto de aparência ausente ou inválido.'
      );
      return null;
    }

    const racaId =
      aparenciaEntrada.anatomia?.racaId ||
      aparenciaEntrada.racaId ||
      racaIdFallback ||
      'humano';

    if (modoEstrito) {
      const check = this.appearanceManager.validator.validar(racaId, aparenciaEntrada);
      if (!check.valido) {
        this.registrarDiagnostico(
          diagnosticos,
          CODIGOS_DIAGNOSTICO_BAKER.APARENCIA_INVALIDA,
          'erro',
          check.erro || 'Aparência incompatível com o contrato modular.',
          { racaId, codigoValidacao: check.codigo }
        );
        return null;
      }
    }

    try {
      const normalizada = this.appearanceManager.construirAparencia(racaId, aparenciaEntrada, false);
      const checkEstrutura = validarEstruturaContrato(normalizada);
      if (!checkEstrutura.valido) {
        this.registrarDiagnostico(
          diagnosticos,
          CODIGOS_DIAGNOSTICO_BAKER.APARENCIA_INVALIDA,
          'erro',
          checkEstrutura.erros.join(' '),
          { racaId }
        );
        return null;
      }
      return normalizada;
    } catch (erro) {
      this.registrarDiagnostico(
        diagnosticos,
        CODIGOS_DIAGNOSTICO_BAKER.APARENCIA_INVALIDA,
        'erro',
        erro?.message || 'Erro ao normalizar aparência.',
        { racaId }
      );
      return null;
    }
  }

  /**
   * Resolve a disponibilidade de todas as peças presentes nas 19 camadas da aparência.
   */
  async resolverPecasDasCamadas(planoComposicao, diagnosticos = []) {
    const mapaModular = planoComposicao?.mapaCamadasModular || {};
    const resolvidas = new Map();
    const resumoStatus = {
      disponiveis: [],
      planejadas: [],
      ausentes: [],
      naoCatalogadas: []
    };

    for (const nomeCamada of ORDEM_CAMADAS_MODULARES) {
      const dadosCamada = mapaModular[nomeCamada];
      if (!dadosCamada) continue;
      if (nomeCamada === 'shadow' || nomeCamada === 'skin') {
        // `shadow` é desenhada pela linha dos pés; `skin` fornece a cor/paleta aplicada sobre `body`
        continue;
      }

      const partId = dadosCamada.partId || dadosCamada.id || null;
      if (!partId) continue;

      const resCarga = await this.partLoader.carregarPeca(partId);
      let mascaraImagem = null;
      if (resCarga.ok && resCarga.peca?.recoloracao?.habilitada && resCarga.peca?.recoloracao?.mascaraCaminho) {
        const resMask = await this.partLoader.carregarMascara(
          partId,
          resCarga.peca.recoloracao.mascaraCaminho
        );
        if (resMask.ok) {
          mascaraImagem = resMask.mascara;
        } else {
          this.registrarDiagnostico(
            diagnosticos,
            CODIGOS_DIAGNOSTICO_BAKER.MASCARA_RECOLORACAO_INVALIDA,
            'aviso',
            `Máscara de recoloração indisponível para "${partId}" (${resMask.codigoDiagnostico}).`,
            { camada: nomeCamada, partId }
          );
        }
      }
      resolvidas.set(nomeCamada, {
        camada: nomeCamada,
        dadosCamada,
        mascaraImagem,
        ...resCarga
      });

      if (resCarga.ok) {
        resumoStatus.disponiveis.push(partId);
      } else if (resCarga.status === STATUS_DISPONIBILIDADE_ASSET.PLANEJADO) {
        resumoStatus.planejadas.push(partId);
        this.registrarDiagnostico(
          diagnosticos,
          CODIGOS_DIAGNOSTICO_BAKER.ASSET_PLANEJADO,
          'info',
          resCarga.mensagem,
          { camada: nomeCamada, partId, caminhoPrevisto: resCarga.peca?.caminhoPrevisto || null }
        );
      } else if (resCarga.codigoDiagnostico === CODIGOS_DIAGNOSTICO_BAKER.PECA_NAO_ENCONTRADA_MANIFESTO) {
        resumoStatus.naoCatalogadas.push(partId);
        this.registrarDiagnostico(
          diagnosticos,
          CODIGOS_DIAGNOSTICO_BAKER.PECA_NAO_ENCONTRADA_MANIFESTO,
          'aviso',
          resCarga.mensagem,
          { camada: nomeCamada, partId }
        );
      } else {
        resumoStatus.ausentes.push(partId);
        this.registrarDiagnostico(
          diagnosticos,
          resCarga.codigoDiagnostico || CODIGOS_DIAGNOSTICO_BAKER.ARQUIVO_AUSENTE,
          'aviso',
          resCarga.mensagem,
          { camada: nomeCamada, partId, caminho: resCarga.peca?.caminho || null }
        );
      }
    }

    return { resolvidas, resumoStatus };
  }

  /**
   * Determina qual direção e se espelhamento horizontal é permitido para uma peça.
   * Nunca espelha automaticamente peças com `permiteEspelhamento === false`.
   */
  resolverDirecaoPeca(peca, direcaoSolicitada, diagnosticos = []) {
    const dirDisp = peca?.direcoesDisponiveis || DIRECOES_PERSONAGEM;
    if (dirDisp.includes(direcaoSolicitada)) {
      return { valida: true, direcaoEfetiva: direcaoSolicitada, espelharX: false };
    }

    if (
      direcaoSolicitada === 'direita' &&
      dirDisp.includes('esquerda') &&
      peca?.permiteEspelhamento === true
    ) {
      return { valida: true, direcaoEfetiva: 'esquerda', espelharX: true };
    }

    if (
      direcaoSolicitada === 'esquerda' &&
      dirDisp.includes('direita') &&
      peca?.permiteEspelhamento === true
    ) {
      return { valida: true, direcaoEfetiva: 'direita', espelharX: true };
    }

    this.registrarDiagnostico(
      diagnosticos,
      CODIGOS_DIAGNOSTICO_BAKER.DIRECAO_INCOMPATIVEL,
      'aviso',
      `Peça "${peca?.id}" não suporta direção "${direcaoSolicitada}" (espelhamento=${Boolean(peca?.permiteEspelhamento)}).`,
      { partId: peca?.id, direcaoSolicitada, direcoesDisponiveis: dirDisp }
    );
    return { valida: false, direcaoEfetiva: null, espelharX: false };
  }

  /**
   * Determina o estado de animação efetivo para uma peça (com fallback controlado para walk/idle).
   */
  resolverAnimacaoPeca(peca, animacaoSolicitada, diagnosticos = []) {
    const animsDisp = peca?.estadosAnimacaoDisponiveis || ['idle', 'walk'];
    if (animsDisp.includes(animacaoSolicitada)) {
      return { valida: true, animacaoEfetiva: animacaoSolicitada, usouFallbackAnimacao: false };
    }

    const fallback = animsDisp.includes('walk')
      ? 'walk'
      : animsDisp.includes('idle')
      ? 'idle'
      : null;

    this.registrarDiagnostico(
      diagnosticos,
      CODIGOS_DIAGNOSTICO_BAKER.ANIMACAO_INCOMPATIVEL,
      'aviso',
      `Peça "${peca?.id}" não suporta animação "${animacaoSolicitada}"; fallback="${fallback || 'omitida'}".`,
      { partId: peca?.id, animacaoSolicitada, animacaoEfetiva: fallback }
    );

    if (!fallback) {
      return { valida: false, animacaoEfetiva: null, usouFallbackAnimacao: false };
    }
    return { valida: true, animacaoEfetiva: fallback, usouFallbackAnimacao: true };
  }

  /**
   * Calcula recorte (sx, sy, sw, sh) de uma peça dentro de sua própria folha de sprites,
   * suportando folhas 1x1, 4x1 (4 direções) e multi-linha (direções x frames).
   */
  calcularRecorteFonte(imagem, peca, direcaoEfetiva, frameIndex) {
    const imgW = imagem.naturalWidth || imagem.width || 0;
    const imgH = imagem.naturalHeight || imagem.height || 0;
    const fw = Math.min(imgW, peca?.dimensoes?.frameWidth || imgW);
    const fh = Math.min(imgH, peca?.dimensoes?.frameHeight || imgH);
    const cols = Math.max(1, Math.floor(imgW / Math.max(1, fw)));
    const rows = Math.max(1, Math.floor(imgH / Math.max(1, fh)));

    const idxDir = Math.max(0, DIRECOES_PERSONAGEM.indexOf(direcaoEfetiva));
    let col = 0;
    let row = 0;

    if (rows === 1 && cols >= 4) {
      // Folha compacta 4x1 (baixo, cima, esquerda, direita)
      col = Math.min(cols - 1, idxDir);
      row = 0;
    } else if (rows > 1) {
      // Folha direcional (linhas = direções, colunas = frames)
      row = Math.min(rows - 1, idxDir);
      col = Math.abs(Math.floor(frameIndex)) % cols;
    } else {
      // Sprite único 1x1 ou tira horizontal de frames
      col = Math.abs(Math.floor(frameIndex)) % cols;
      row = 0;
    }

    return { sx: col * fw, sy: row * fh, sw: fw, sh: fh };
  }

  /**
   * Aplica recoloração em pixel art preservando canal alfa e contornos escuros
   * em um canvas auxiliar isolado (sem mutar a imagem-fonte no cache).
   */
  recolorirRecorteSeNecessario(imagem, recorte, corHex, recolorivel, opcoesRecolor = {}) {
    const {
      mascaraImagem = null,
      recolorMeta = null,
      regioesCores = null,
      paletaId = null,
      diagnosticos = null,
      partId = null
    } = opcoesRecolor || {};

    // Se a peça desabilitou explicitamente a recoloração nos metadados da Etapa 24.7, nunca recolorir!
    if (recolorMeta && recolorMeta.habilitada === false) {
      return { fonte: imagem, ...recorte };
    }

    const temRegioesCustom = Boolean(regioesCores && Object.keys(regioesCores).length > 0);
    if (!recolorivel && !recolorMeta?.habilitada) return { fonte: imagem, ...recorte };
    if (!corHex && !paletaId && !temRegioesCustom) return { fonte: imagem, ...recorte };

    const norm = corHex ? String(corHex).trim().toLowerCase() : '';
    if (!paletaId && !temRegioesCustom && (norm === '#ffffff' || norm === '#fff')) {
      return { fonte: imagem, ...recorte };
    }

    const { canvas: aux, ctx: actx } = this.criarSuperficieCanvas(recorte.sw, recorte.sh);
    if (!aux || !actx || typeof actx.getImageData !== 'function' || typeof actx.putImageData !== 'function') {
      return { fonte: imagem, ...recorte };
    }

    actx.clearRect(0, 0, recorte.sw, recorte.sh);
    actx.drawImage(imagem, recorte.sx, recorte.sy, recorte.sw, recorte.sh, 0, 0, recorte.sw, recorte.sh);
    const imgData = actx.getImageData(0, 0, recorte.sw, recorte.sh);
    if (!imgData?.data || imgData.data.length < recorte.sw * recorte.sh * 4) {
      return { fonte: imagem, ...recorte };
    }

    // Caminho principal Etapa 24.7: recoloração por máscara RGBA multi-região + rampa de 3 tons (sombras/luzes/contornos)
    if (mascaraImagem && this.recolorEngine) {
      const { canvas: mAux, ctx: mCtx } = this.criarSuperficieCanvas(recorte.sw, recorte.sh);
      const mw = mascaraImagem.naturalWidth || mascaraImagem.width || 0;
      const mh = mascaraImagem.naturalHeight || mascaraImagem.height || 0;
      const iw = imagem.naturalWidth || imagem.width || 0;
      const ih = imagem.naturalHeight || imagem.height || 0;

      if (mw === iw && mh === ih && mAux && mCtx && typeof mCtx.getImageData === 'function') {
        mCtx.clearRect(0, 0, recorte.sw, recorte.sh);
        mCtx.drawImage(mascaraImagem, recorte.sx, recorte.sy, recorte.sw, recorte.sh, 0, 0, recorte.sw, recorte.sh);
        const maskImgData = mCtx.getImageData(0, 0, recorte.sw, recorte.sh);
        const resRec = this.recolorEngine.aplicarRecoloracaoRGBA(
          imgData.data,
          { width: recorte.sw, height: recorte.sh, data: maskImgData.data },
          recorte.sw,
          recorte.sh,
          {
            paletaId,
            corPrincipal: corHex,
            regioesCores,
            regioesMetadados: recolorMeta?.regioes || null
          }
        );

        if (resRec.ok && resRec.data) {
          imgData.data.set(resRec.data);
          actx.putImageData(imgData, 0, 0);
          return { fonte: aux, sx: 0, sy: 0, sw: recorte.sw, sh: recorte.sh };
        }
      } else if (diagnosticos) {
        this.registrarDiagnostico(
          diagnosticos,
          CODIGOS_DIAGNOSTICO_BAKER.MASCARA_RECOLORACAO_INVALIDA,
          'aviso',
          `Máscara incompatível (${mw}x${mh} vs ${iw}x${ih}) para "${partId}"; mantendo peça original.`,
          { partId, mw, mh, iw, ih }
        );
        return { fonte: imagem, ...recorte };
      }
    }

    // Fallback seguro sem máscara externa: preserva contornos escuros e aplica multiplicação de cor
    const rgb = parseHexRGB(norm);
    if (!rgb) return { fonte: imagem, ...recorte };

    const d = imgData.data;
    const fr = rgb.r / 255;
    const fg = rgb.g / 255;
    const fb = rgb.b / 255;

    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) continue;
      const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
      if (lum <= 24) continue;
      d[i] = Math.round(d[i] * fr);
      d[i + 1] = Math.round(d[i + 1] * fg);
      d[i + 2] = Math.round(d[i + 2] * fb);
    }

    actx.putImageData(imgData, 0, 0);
    return { fonte: aux, sx: 0, sy: 0, sw: recorte.sw, sh: recorte.sh };
  }

  /**
   * Calcula a posição (dx, dy) de uma peça dentro de um quadro do rig preservando proporções
   * (sem distorcer a peça) e respeitando a âncora física e offsets por direção/frame.
   */
  calcularPosicaoPecaNoQuadro({
    rig,
    camada,
    peca,
    recorte,
    formatoCorpo,
    direcao,
    animacao,
    frameIndex,
    diagnosticos = []
  }) {
    const pontoAncora = peca?.ancoras?.pontoAncora || ANCORA_POR_CAMADA[camada] || 'pes';
    const categoriaOffset = CATEGORIA_OFFSET_POR_CAMADA[camada] || peca?.categoria || null;

    const ancoraResolvida = this.rigResolver.resolverAncora({
      rigId: rig.id,
      formatoCorpo,
      ponto: pontoAncora,
      direcao,
      animacao,
      frameIndex,
      categoriaPeca: categoriaOffset
    });

    if (!ancoraResolvida) {
      this.registrarDiagnostico(
        diagnosticos,
        CODIGOS_DIAGNOSTICO_BAKER.ANCORA_INVALIDA,
        'aviso',
        `Âncora "${pontoAncora}" indisponível no rig "${rig.id}" para camada "${camada}".`,
        { rigId: rig.id, camada, pontoAncora, partId: peca?.id }
      );
      return null;
    }

    const origemX = peca?.ancoras?.origemX ?? 0.5;
    const origemY = peca?.ancoras?.origemY ?? (pontoAncora === 'pes' ? rig.ancoraFisica.y : 0.5);

    const dx = Math.round(ancoraResolvida.x - recorte.sw * origemX);
    const dy = Math.round(ancoraResolvida.y - recorte.sh * origemY);

    return {
      dx,
      dy,
      dw: recorte.sw,
      dh: recorte.sh,
      ancoraResolvida
    };
  }

  /**
   * Compõe um único frame em `(offsetFrameX, offsetFrameY)` no contexto alvo,
   * respeitando rigorosamente `ORDEM_CAMADAS_POR_DIRECAO[direcao]` e as 19 camadas.
   */
  comporFrameNoContexto({
    ctx,
    offsetFrameX,
    offsetFrameY,
    rig,
    aparenciaNormalizada,
    planoComposicao,
    pecasResolvidas,
    direcao,
    animacao,
    frameIndex,
    diagnosticos,
    opcoesPaletas = null,
    opcoesRegioes = null
  }) {
    const ordemDir = ORDEM_CAMADAS_POR_DIRECAO[direcao] || ORDEM_CAMADAS_POR_DIRECAO.baixo;
    const formatoCorpo = aparenciaNormalizada.anatomia?.formatoCorpo || 'padrao';
    const corPele = aparenciaNormalizada.anatomia?.paletaPele?.hex || aparenciaNormalizada.corPele;
    const camadasDesenhadas = [];

    // Clipa estritamente ao limite do frame para impedir vazamento de pixels para quadros vizinhos
    ctx.save?.();
    if (typeof ctx.beginPath === 'function' && typeof ctx.rect === 'function' && typeof ctx.clip === 'function') {
      ctx.beginPath();
      ctx.rect(offsetFrameX, offsetFrameY, rig.quadro.largura, rig.quadro.altura);
      ctx.clip();
    }

    for (const nomeCamada of ordemDir) {
      if (nomeCamada === 'shadow') {
        const ancPes = this.rigResolver.resolverAncora({
          rigId: rig.id,
          formatoCorpo,
          ponto: 'pes',
          direcao,
          animacao,
          frameIndex
        });
        if (ancPes && typeof ctx.fillRect === 'function') {
          const largSombra = Math.round(rig.quadro.largura * 0.34);
          const altSombra = Math.max(3, Math.round(rig.quadro.altura * 0.08));
          ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
          ctx.fillRect(
            offsetFrameX + Math.round(ancPes.x - largSombra / 2),
            offsetFrameY + Math.round(ancPes.y - Math.floor(altSombra / 2)),
            largSombra,
            altSombra
          );
          camadasDesenhadas.push({ camada: 'shadow', partId: 'shadow_base', dx: 0, dy: 0 });
        }
        continue;
      }

      // `skin` aplica tonalidade sobre `body` (evita dupla renderização ambígua)
      if (nomeCamada === 'skin') continue;

      const entrada = pecasResolvidas.get(nomeCamada);
      if (!entrada || !entrada.ok || !entrada.imagem) continue;

      // Compatibilidade de rig/formato corporal da peça
      const { peca, imagem, dadosCamada } = entrada;
      if (
        Array.isArray(peca.rigsCompativeis) &&
        !peca.rigsCompativeis.includes('*') &&
        !peca.rigsCompativeis.includes(rig.id)
      ) {
        continue;
      }

      const checkDir = this.resolverDirecaoPeca(peca, direcao, diagnosticos);
      if (!checkDir.valida) continue;

      const checkAnim = this.resolverAnimacaoPeca(peca, animacao, diagnosticos);
      if (!checkAnim.valida) continue;

      const recorte = this.calcularRecorteFonte(imagem, peca, checkDir.direcaoEfetiva, frameIndex);
      const pos = this.calcularPosicaoPecaNoQuadro({
        rig,
        camada: nomeCamada,
        peca,
        recorte,
        formatoCorpo,
        direcao,
        animacao: checkAnim.animacaoEfetiva,
        frameIndex,
        diagnosticos
      });
      if (!pos) continue;

      const corCamada = nomeCamada === 'body' ? corPele : dadosCamada?.cor || null;
      const paletaCamada =
        opcoesPaletas?.[nomeCamada] ||
        aparenciaNormalizada?.paletasPorCamada?.[nomeCamada] ||
        null;
      const regioesCamada =
        opcoesRegioes?.[nomeCamada] ||
        aparenciaNormalizada?.regioesRecoloridas?.[nomeCamada] ||
        null;
      const pronto = this.recolorirRecorteSeNecessario(
        imagem,
        recorte,
        corCamada,
        Boolean(peca.recolorivel),
        {
          mascaraImagem: entrada.mascaraImagem || null,
          recolorMeta: peca.recoloracao || null,
          paletaId: paletaCamada,
          regioesCores: regioesCamada,
          diagnosticos,
          partId: peca.id
        }
      );

      const destX = offsetFrameX + pos.dx;
      const destY = offsetFrameY + pos.dy;

      if (checkDir.espelharX && typeof ctx.save === 'function' && typeof ctx.translate === 'function' && typeof ctx.scale === 'function') {
        ctx.save();
        ctx.translate(destX + pos.dw, destY);
        ctx.scale(-1, 1);
        ctx.drawImage(pronto.fonte, pronto.sx, pronto.sy, pronto.sw, pronto.sh, 0, 0, pos.dw, pos.dh);
        ctx.restore();
      } else {
        ctx.drawImage(pronto.fonte, pronto.sx, pronto.sy, pronto.sw, pronto.sh, destX, destY, pos.dw, pos.dh);
      }

      camadasDesenhadas.push({
        camada: nomeCamada,
        partId: peca.id,
        dx: pos.dx,
        dy: pos.dy,
        dw: pos.dw,
        dh: pos.dh,
        espelharX: checkDir.espelharX,
        animacaoEfetiva: checkAnim.animacaoEfetiva
      });
    }

    ctx.restore?.();
    return camadasDesenhadas;
  }

  /**
   * Registra a spritesheet composta no TextureManager do Phaser evitando duplicações.
   */
  registrarTexturaNoPhaser(chaveTextura, canvas, rig, direcoes, framesPorDirecao, diagnosticos = []) {
    if (!this.scene?.textures) return false;

    try {
      if (this.scene.textures.exists?.(chaveTextura)) {
        return true;
      }

      // Garante compatibilidade com Phaser addCanvas caso a superfície seja OffscreenCanvas
      let alvoPhaser = canvas;
      if (
        typeof OffscreenCanvas !== 'undefined' &&
        canvas instanceof OffscreenCanvas &&
        typeof document !== 'undefined' &&
        typeof document.createElement === 'function'
      ) {
        const htmlCanvas = document.createElement('canvas');
        htmlCanvas.width = canvas.width;
        htmlCanvas.height = canvas.height;
        const hctx = htmlCanvas.getContext('2d');
        if (hctx) {
          hctx.imageSmoothingEnabled = false;
          hctx.drawImage(canvas, 0, 0);
          alvoPhaser = htmlCanvas;
        }
      }

      if (typeof this.scene.textures.addCanvas !== 'function') {
        this.registrarDiagnostico(
          diagnosticos,
          CODIGOS_DIAGNOSTICO_BAKER.FALHA_REGISTRO_TEXTURA_PHASER,
          'erro',
          'TextureManager do Phaser não possui método addCanvas.',
          { chaveTextura }
        );
        return false;
      }

      const textura = this.scene.textures.addCanvas(chaveTextura, alvoPhaser);
      if (!textura) {
        this.registrarDiagnostico(
          diagnosticos,
          CODIGOS_DIAGNOSTICO_BAKER.FALHA_REGISTRO_TEXTURA_PHASER,
          'erro',
          `Falha ao registrar textura "${chaveTextura}" no Phaser.`,
          { chaveTextura }
        );
        return false;
      }

      const fw = rig.quadro.largura;
      const fh = rig.quadro.altura;
      for (let row = 0; row < direcoes.length; row++) {
        for (let col = 0; col < framesPorDirecao; col++) {
          const frameIdx = row * framesPorDirecao + col;
          textura.add?.(frameIdx, 0, col * fw, row * fh, fw, fh);
        }
      }
      return true;
    } catch (erro) {
      this.registrarDiagnostico(
        diagnosticos,
        CODIGOS_DIAGNOSTICO_BAKER.FALHA_REGISTRO_TEXTURA_PHASER,
        'erro',
        `Erro ao registrar textura "${chaveTextura}" no Phaser: ${erro?.message || erro}`,
        { chaveTextura }
      );
      return false;
    }
  }

  /**
   * Aciona o sistema procedural existente (`ProceduralTextureFactory`) como fallback seguro
   * quando não há peças PNG suficientes ou ocorre falha na composição modular.
   */
  executarFallbackProcedural({
    chaveTextura,
    aparencia,
    racaId,
    motivo,
    diagnosticos,
    resumoStatus = null
  }) {
    this.registrarDiagnostico(
      diagnosticos,
      CODIGOS_DIAGNOSTICO_BAKER.FALLBACK_PROCEDURAL_UTILIZADO,
      'info',
      motivo,
      { chaveTextura, racaId }
    );

    let chaveFinal = chaveTextura;
    let registradoNoPhaser = false;
    if (this.proceduralFactory && typeof this.proceduralFactory.gerarSpritesheetPersonagem === 'function') {
      chaveFinal = this.proceduralFactory.gerarSpritesheetPersonagem(chaveTextura, aparencia, racaId);
      registradoNoPhaser = Boolean(this.scene?.textures?.exists?.(chaveFinal));
    }

    this.ultimosDiagnosticos = [...diagnosticos];
    return {
      ok: true,
      origem: 'fallback_procedural',
      usouFallbackProcedural: true,
      motivoFallback: motivo,
      doCache: false,
      chaveTextura: chaveFinal,
      registradoNoPhaser,
      frameWidth: 32,
      frameHeight: 32,
      framesPorDirecao: 3,
      direcoes: [...DIRECOES_PERSONAGEM],
      larguraSheet: 96,
      alturaSheet: 128,
      canvas: null,
      resumoAssets: resumoStatus,
      diagnosticos
    };
  }

  async cederThread() {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  /**
   * Ponto de entrada principal: compõe (ou recupera do cache LRU) a spritesheet modular
   * completa de um personagem, com fallback procedural transparente quando necessário.
   */
  async comporSpritesheet(aparenciaEntrada, opcoes = {}) {
    const diagnosticos = [];
    const racaIdFallback = opcoes.racaId || 'humano';
    const modoEstrito = Boolean(opcoes.modoEstrito);
    const direcoes =
      Array.isArray(opcoes.direcoes) && opcoes.direcoes.length > 0
        ? opcoes.direcoes.filter((d) => DIRECOES_PERSONAGEM.includes(d))
        : [...DIRECOES_PERSONAGEM];
    const animacao = ESTADOS_ANIMACAO_PERSONAGEM.includes(opcoes.animacao)
      ? opcoes.animacao
      : 'walk';
    const framesPorDirecao = Math.max(1, Math.min(8, Math.floor(opcoes.framesPorDirecao ?? 3)));
    const registrarNoPhaser = opcoes.registrarNoPhaser !== false;
    const minPecasDisponiveis = Math.max(1, opcoes.minPecasDisponiveis ?? 1);
    const exigirCorpoDisponivel = Boolean(opcoes.exigirCorpoDisponivel);
    const ignorarCache = Boolean(opcoes.ignorarCache);

    // 1. Valida / normaliza aparência (v2 + legado)
    const aparenciaNormalizada = this.prepararAparencia(
      aparenciaEntrada,
      racaIdFallback,
      modoEstrito,
      diagnosticos
    );
    if (!aparenciaNormalizada) {
      return this.executarFallbackProcedural({
        chaveTextura: opcoes.chaveTexturaFallback || `fallback_invalida_${racaIdFallback}`,
        aparencia: aparenciaEntrada || {},
        racaId: racaIdFallback,
        motivo: 'Aparência inválida; fallback procedural acionado.',
        diagnosticos
      });
    }

    // 2. Resolve rig e âncoras
    const rigId = opcoes.rigId || aparenciaNormalizada.anatomia?.rigId || 'humanoide_padrao';
    if (!this.rigResolver.possuiRig(rigId)) {
      this.registrarDiagnostico(
        diagnosticos,
        CODIGOS_DIAGNOSTICO_BAKER.RIG_NAO_ENCONTRADO,
        'erro',
        `Rig "${rigId}" não encontrado em character_rig_anchors.json.`,
        { rigId }
      );
      return this.executarFallbackProcedural({
        chaveTextura: opcoes.chaveTexturaFallback || `fallback_rig_${rigId}`,
        aparencia: aparenciaNormalizada,
        racaId: aparenciaNormalizada.racaId,
        motivo: `Rig "${rigId}" ausente; fallback procedural acionado.`,
        diagnosticos
      });
    }
    const rig = this.rigResolver.obterRig(rigId);

    // 3. Calcula chave determinística e consulta Cache LRU
    const chaveCache = this.calcularChaveCache(aparenciaNormalizada, {
      rigId,
      direcoes,
      animacao,
      framesPorDirecao,
      escala: opcoes.escala ?? 1,
      registrarNoPhaser,
      paletasPorCamada: opcoes.paletasPorCamada || null,
      regioesRecoloridas: opcoes.regioesRecoloridas || null
    });
    const chaveTextura = opcoes.chaveTextura || chaveCache;

    if (!ignorarCache) {
      const emCache = this.cache.obter(chaveCache);
      if (emCache) {
        if (registrarNoPhaser && emCache.canvas && !this.scene?.textures?.exists?.(emCache.chaveTextura)) {
          emCache.registradoNoPhaser = this.registrarTexturaNoPhaser(
            emCache.chaveTextura,
            emCache.canvas,
            rig,
            direcoes,
            framesPorDirecao,
            diagnosticos
          );
          if (emCache.registradoNoPhaser) {
            emCache.cenaRegistrada = this.scene;
          }
        }
        return {
          ...emCache,
          doCache: true
        };
      }
    }

    // 4. Resolve as 19 camadas e carrega peças disponíveis (sem tentar baixar `planejado`)
    const planoComposicao =
      aparenciaNormalizada.composicaoCamadas ||
      this.appearanceManager.gerarPlanoComposicao(aparenciaNormalizada);

    const { resolvidas, resumoStatus } = await this.resolverPecasDasCamadas(
      planoComposicao,
      diagnosticos
    );

    const temCorpoDisponivel = Boolean(resolvidas.get('body')?.ok);
    const totalDisponiveis = resumoStatus.disponiveis.length;

    if (totalDisponiveis < minPecasDisponiveis || (exigirCorpoDisponivel && !temCorpoDisponivel)) {
      return this.executarFallbackProcedural({
        chaveTextura: opcoes.chaveTexturaFallback || chaveTextura,
        aparencia: aparenciaNormalizada,
        racaId: aparenciaNormalizada.racaId,
        motivo:
          totalDisponiveis === 0
            ? 'Nenhuma peça PNG modular disponível para esta aparência (assets planejados/ausentes); fallback procedural acionado.'
            : `Peças disponíveis insuficientes (${totalDisponiveis}/${minPecasDisponiveis}); fallback procedural acionado.`,
        diagnosticos,
        resumoStatus
      });
    }

    // 5. Cria superfície OffscreenCanvas / HTMLCanvasElement preservando transparência alfa
    const fw = rig.quadro.largura;
    const fh = rig.quadro.altura;
    const larguraSheet = fw * framesPorDirecao;
    const alturaSheet = fh * direcoes.length;
    const superficie = this.criarSuperficieCanvas(larguraSheet, alturaSheet);

    if (!superficie.canvas || !superficie.ctx) {
      this.registrarDiagnostico(
        diagnosticos,
        CODIGOS_DIAGNOSTICO_BAKER.FALHA_COMPOSICAO,
        'erro',
        'Contexto 2D indisponível para compor spritesheet modular.'
      );
      return this.executarFallbackProcedural({
        chaveTextura: opcoes.chaveTexturaFallback || chaveTextura,
        aparencia: aparenciaNormalizada,
        racaId: aparenciaNormalizada.racaId,
        motivo: 'Contexto gráfico 2D indisponível; fallback procedural acionado.',
        diagnosticos,
        resumoStatus
      });
    }

    const { canvas, ctx, tipoSurface } = superficie;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, larguraSheet, alturaSheet);

    // 6. Compõe cada direção x frame respeitando ORDEM_CAMADAS_POR_DIRECAO e âncoras do rig
    const mapaFrames = {};
    try {
      for (let row = 0; row < direcoes.length; row++) {
        const dir = direcoes[row];
        mapaFrames[dir] = [];
        for (let col = 0; col < framesPorDirecao; col++) {
          const camadasFrame = this.comporFrameNoContexto({
            ctx,
            offsetFrameX: col * fw,
            offsetFrameY: row * fh,
            rig,
            aparenciaNormalizada,
            planoComposicao,
            pecasResolvidas: resolvidas,
            direcao: dir,
            animacao,
            frameIndex: col,
            diagnosticos,
            opcoesPaletas: opcoes.paletasPorCamada || null,
            opcoesRegioes: opcoes.regioesRecoloridas || null
          });
          mapaFrames[dir].push({
            frameIndex: row * framesPorDirecao + col,
            coluna: col,
            linha: row,
            camadasDesenhadas: camadasFrame
          });
        }
        if (opcoes.yieldEntreDirecoes && row < direcoes.length - 1) {
          await this.cederThread();
        }
      }
    } catch (erro) {
      this.registrarDiagnostico(
        diagnosticos,
        CODIGOS_DIAGNOSTICO_BAKER.FALHA_COMPOSICAO,
        'erro',
        `Erro durante composição de frames: ${erro?.message || erro}`
      );
      return this.executarFallbackProcedural({
        chaveTextura: opcoes.chaveTexturaFallback || chaveTextura,
        aparencia: aparenciaNormalizada,
        racaId: aparenciaNormalizada.racaId,
        motivo: `Exceção na composição modular: ${erro?.message || erro}`,
        diagnosticos,
        resumoStatus
      });
    }

    // 7. Registra no Phaser (se solicitado e houver cena vinculada)
    let registradoNoPhaser = false;
    if (registrarNoPhaser && this.scene?.textures) {
      registradoNoPhaser = this.registrarTexturaNoPhaser(
        chaveTextura,
        canvas,
        rig,
        direcoes,
        framesPorDirecao,
        diagnosticos
      );
    }

    const bytesEstimados = CharacterSheetLRUCache.estimarBytesRGBA(larguraSheet, alturaSheet);
    const resultado = {
      ok: true,
      origem: 'modular',
      usouFallbackProcedural: false,
      motivoFallback: null,
      doCache: false,
      chaveCache,
      chaveTextura,
      registradoNoPhaser,
      cenaRegistrada: registradoNoPhaser ? this.scene : null,
      tipoSurface,
      rigId: rig.id,
      ancoraFisica: structuredClone(rig.ancoraFisica),
      linhaPesPx: rig.linhaPesPx,
      frameWidth: fw,
      frameHeight: fh,
      framesPorDirecao,
      direcoes: [...direcoes],
      animacao,
      larguraSheet,
      alturaSheet,
      bytesEstimados,
      canvas,
      mapaFrames,
      resumoAssets: resumoStatus,
      diagnosticos: [...diagnosticos]
    };

    this.cache.definir(chaveCache, resultado, {
      bytes: bytesEstimados,
      refsIniciais: opcoes.reterNoCache ? 1 : 0
    });
    this.ultimosDiagnosticos = [...diagnosticos];

    return resultado;
  }

  invalidarCache(chaveCache, opcoes = {}) {
    return this.cache.invalidar(chaveCache, opcoes);
  }

  limparCache(opcoes = { forcar: true }) {
    return this.cache.limpar(opcoes);
  }

  obterMetricasCache() {
    return this.cache.obterMetricas();
  }
}
