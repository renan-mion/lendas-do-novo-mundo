import zoroDemoPresetData from '../../data/character/presets/zoro_wano_demo_preset.json';
import zoroExtractedManifestData from '../../data/character/zoro_wano_extracted_manifest.json';
import { AssetPathResolver } from '../assets/AssetPathResolver.js';
import { PaletteRecolorEngine } from './PaletteRecolorEngine.js';
import { CharacterSheetLRUCache } from './CharacterSheetLRUCache.js';
import { ModularCharacterSheetBaker } from './ModularCharacterSheetBaker.js';

export const MODOS_DEMO_ZORO = Object.freeze({
  ANIMACAO_REFERENCIA: 'animacao_referencia',
  PECAS_MODULARES: 'pecas_modulares'
});

/**
 * Serviço isolado de demonstração do Roronoa Zoro (Wano) para a tela de Criação de Personagem
 * (Etapa 24.8).
 *
 * Reaproveita integralmente a infraestrutura existente:
 * - `ModularCharacterSheetBaker` (superfícies de canvas e ciclo de vida)
 * - `PaletteRecolorEngine` (algoritmo determinístico `luminance_ramp_hsl_v1` da Etapa 24.7)
 * - `CharacterSheetLRUCache` (cache LRU limitado por memória e liberável ao sair)
 * - `AssetPathResolver` (compatível com Web, Electron e Capacitor Android)
 *
 * Garantias:
 * - Carregamento estritamente sob demanda (nunca pré-carrega todas as paletas nem todos os PNGs)
 * - Proteção contra múltiplos carregamentos simultâneos
 * - 100% isolado: nunca modifica estado do jogador em criação, saves, equipamentos ou combate
 * - Nunca inventa direções/animações ausentes nem finge recolorir frames sem máscara.
 */
export class ZoroWanoDemoService {
  constructor(opcoes = {}) {
    this.preset = structuredClone(opcoes.preset || zoroDemoPresetData);
    this.manifestoExtraido = structuredClone(opcoes.manifestoExtraido || zoroExtractedManifestData);
    this.baker = opcoes.baker || new ModularCharacterSheetBaker({
      preferirOffscreenCanvas: opcoes.preferirOffscreenCanvas !== false,
      canvasFactory: opcoes.canvasFactory
    });
    this.recolorEngine = opcoes.recolorEngine || this.baker.recolorEngine || new PaletteRecolorEngine();
    this.pathResolver = opcoes.pathResolver || new AssetPathResolver();
    this.platformManager = opcoes.platformManager || null;
    this.carregarImagemFn = typeof opcoes.carregarImagemFn === 'function' ? opcoes.carregarImagemFn : null;

    this.cacheImagens = new Map();
    this.emCarregamentoImagens = new Map();
    this.cacheRecoloracoes = new CharacterSheetLRUCache({
      maxEntradas: opcoes.maxEntradasCache ?? 16,
      maxBytes: opcoes.maxBytesCache ?? 8 * 1024 * 1024,
      onEvict: (_chave, valor) => {
        if (valor && typeof valor === 'object') {
          valor.canvas = null;
          valor.data = null;
        }
      }
    });

    this.indiceManifesto = new Map();
    for (const item of this.manifestoExtraido.assets || []) {
      if (item?.id) this.indiceManifesto.set(item.id, item);
    }

    this.emPreparacao = false;
    this.promessaPreparacao = null;
    this.estadoDemo = this.criarEstadoInicialDemo();
  }

  obterPlataformaAtual() {
    if (this.platformManager?.isMobile?.()) return 'mobile';
    if (this.platformManager?.isDesktop?.()) return 'desktop';
    return 'web';
  }

  obterPreset() {
    return structuredClone(this.preset);
  }

  criarEstadoInicialDemo() {
    const padrao = this.preset.aparenciaPadraoDemo || {};
    return {
      ativo: false,
      modo: MODOS_DEMO_ZORO.ANIMACAO_REFERENCIA,
      estadoAnimacao: padrao.estadoAnimacao || 'parado',
      direcao: padrao.direcao || 'baixo',
      frameIndex: padrao.frameIndex || 0,
      categoriaPecaAtiva: padrao.categoriaPecaAtiva || 'hair',
      pecaPorCategoria: structuredClone(padrao.pecaPorCategoria || {}),
      paletaPorCategoria: structuredClone(padrao.paletaPorCategoria || {}),
      ultimoErro: null
    };
  }

  obterEstadoAtual() {
    return structuredClone(this.estadoDemo);
  }

  /**
   * Valida integralmente o preset de demonstração contra o manifesto extraído
   * e (quando `verificarExistenciaArquivo` for fornecido) contra arquivos físicos no disco.
   */
  validarPresetDemo(opcoes = {}) {
    const erros = [];
    const idsVerificados = new Set();

    if (!this.preset?.id || this.preset.id !== 'preset_demo_zoro_wano') {
      erros.push('ID do preset de demonstração inválido ou ausente.');
    }
    if (this.preset?.jogavel !== false || this.preset?.somenteDemonstracao !== true) {
      erros.push('Preset de demonstração deve declarar jogavel: false e somenteDemonstracao: true.');
    }

    const checarRef = (ref, contexto) => {
      if (!ref?.id || !ref?.caminho) {
        erros.push(`Referência incompleta em ${contexto}.`);
        return;
      }
      idsVerificados.add(ref.id);
      const itemMf = this.indiceManifesto.get(ref.id);
      if (!itemMf) {
        erros.push(`Asset "${ref.id}" (${contexto}) não existe em zoro_wano_extracted_manifest.json.`);
        return;
      }
      if (itemMf.estadoValidacao !== 'aprovado') {
        erros.push(`Asset pendente/não aprovado "${ref.id}" não pode ser marcado como disponível em ${contexto}.`);
      }
      if (itemMf.caminho !== ref.caminho) {
        erros.push(`Caminho divergente para "${ref.id}": preset="${ref.caminho}" vs manifesto="${itemMf.caminho}".`);
      }
      if (typeof opcoes.verificarExistenciaArquivo === 'function') {
        const pathCheck = ref.caminhoFisico || `public/${ref.caminho}`;
        if (!opcoes.verificarExistenciaArquivo(pathCheck)) {
          erros.push(`Arquivo físico ausente para "${ref.id}": ${pathCheck}.`);
        }
        if (ref.recolorivel && ref.mascaraCaminhoFisico && !opcoes.verificarExistenciaArquivo(ref.mascaraCaminhoFisico)) {
          erros.push(`Máscara física ausente para "${ref.id}": ${ref.mascaraCaminhoFisico}.`);
        }
      }
    };

    if (this.preset.retratoReferencia) {
      checarRef(this.preset.retratoReferencia, 'retratoReferencia');
    }

    for (const [cat, lista] of Object.entries(this.preset.pecasModularesAprovadas || {})) {
      for (const item of lista || []) {
        checarRef(item, `pecasModularesAprovadas.${cat}`);
      }
    }

    for (const [estado, cfg] of Object.entries(this.preset.animacoesDisponiveis || {})) {
      for (const [dir, frames] of Object.entries(cfg.framesPorDirecao || {})) {
        for (const frame of frames || []) {
          checarRef(frame, `animacoesDisponiveis.${estado}.${dir}`);
        }
      }
    }

    return {
      valido: erros.length === 0,
      totalReferenciasValidadas: idsVerificados.size,
      erros
    };
  }

  /**
   * Carrega sob demanda uma imagem (PNG ou máscara RGBA) com deduplicação de requisições
   * concorrentes e resolução de caminho compatível com Web, Electron e Capacitor Android.
   */
  async carregarImagemAsset(caminhoRelativoPublic, chaveUnica = caminhoRelativoPublic) {
    if (!caminhoRelativoPublic) {
      return { ok: false, imagem: null, erro: 'Caminho de asset vazio.' };
    }

    if (this.cacheImagens.has(chaveUnica)) {
      return { ok: true, imagem: this.cacheImagens.get(chaveUnica), doCache: true, erro: null };
    }

    if (this.emCarregamentoImagens.has(chaveUnica)) {
      return this.emCarregamentoImagens.get(chaveUnica);
    }

    const plataforma = this.obterPlataformaAtual();
    const caminhoResolvido = this.pathResolver.resolverParaLoader(caminhoRelativoPublic, plataforma);

    const promessa = (async () => {
      try {
        let imagem = null;
        if (this.carregarImagemFn) {
          imagem = await this.carregarImagemFn(caminhoResolvido, { chave: chaveUnica, caminhoOriginal: caminhoRelativoPublic });
        } else {
          imagem = await this.carregarViaBrowserImage(caminhoResolvido);
        }

        if (!imagem || (!(imagem.width > 0) && !(imagem.naturalWidth > 0))) {
          return { ok: false, imagem: null, erro: `Imagem inválida ou vazia em "${caminhoResolvido}".` };
        }

        this.cacheImagens.set(chaveUnica, imagem);
        return { ok: true, imagem, doCache: false, erro: null };
      } catch (erro) {
        return {
          ok: false,
          imagem: null,
          erro: `Falha ao carregar "${caminhoResolvido}": ${erro?.message || erro}`
        };
      } finally {
        this.emCarregamentoImagens.delete(chaveUnica);
      }
    })();

    this.emCarregamentoImagens.set(chaveUnica, promessa);
    return promessa;
  }

  carregarViaBrowserImage(url) {
    return new Promise((resolve, reject) => {
      if (typeof Image === 'undefined') {
        reject(new Error('API Image indisponível neste ambiente.'));
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Não foi possível carregar "${url}".`));
      img.src = url;
    });
  }

  /**
   * Inicia a demonstração do Zoro carregando apenas os assets iniciais necessários
   * (frame inicial + peça de cabelo inicial + sua máscara), prevenindo múltiplas chamadas simultâneas.
   */
  async iniciarDemonstracao() {
    if (this.emPreparacao && this.promessaPreparacao) {
      return this.promessaPreparacao;
    }

    this.emPreparacao = true;
    this.promessaPreparacao = (async () => {
      try {
        const val = this.validarPresetDemo();
        if (!val.valido) {
          const msg = `Preset de demonstração inválido: ${val.erros.join(' ')}`;
          this.estadoDemo.ultimoErro = msg;
          return { ok: false, erro: msg };
        }

        this.estadoDemo = this.criarEstadoInicialDemo();
        this.estadoDemo.ativo = true;

        const frameInicial = this.obterFrameAnimacaoAtual();
        if (!frameInicial) {
          const msg = 'Frame inicial de referência do Zoro não encontrado no preset.';
          this.estadoDemo.ultimoErro = msg;
          return { ok: false, erro: msg };
        }

        const resFrame = await this.carregarImagemAsset(frameInicial.caminho, frameInicial.id);
        if (!resFrame.ok) {
          this.estadoDemo.ativo = false;
          this.estadoDemo.ultimoErro = resFrame.erro;
          return { ok: false, erro: resFrame.erro };
        }

        return {
          ok: true,
          presetId: this.preset.id,
          rotulo: this.preset.rotuloDemonstracao,
          estado: this.obterEstadoAtual()
        };
      } catch (erro) {
        this.estadoDemo.ativo = false;
        const msg = erro?.message || 'Erro inesperado ao carregar demonstração do Zoro Wano.';
        this.estadoDemo.ultimoErro = msg;
        return { ok: false, erro: msg };
      } finally {
        this.emPreparacao = false;
        this.promessaPreparacao = null;
      }
    })();

    return this.promessaPreparacao;
  }

  definirModo(modo) {
    if (!Object.values(MODOS_DEMO_ZORO).includes(modo)) return false;
    this.estadoDemo.modo = modo;
    return true;
  }

  listarAnimacoesDisponiveis() {
    return Object.entries(this.preset.animacoesDisponiveis || {}).map(([id, cfg]) => ({
      id,
      estadoContrato: cfg.estadoContrato,
      totalFrames: cfg.totalFrames,
      direcoesDisponiveis: [...(cfg.direcoesDisponiveis || [])]
    }));
  }

  obterDirecoesParaAnimacao(estadoAnimacao = this.estadoDemo.estadoAnimacao) {
    const cfg = this.preset.animacoesDisponiveis?.[estadoAnimacao];
    return cfg ? [...(cfg.direcoesDisponiveis || [])] : [];
  }

  definirAnimacao(estadoAnimacao) {
    const cfg = this.preset.animacoesDisponiveis?.[estadoAnimacao];
    if (!cfg) return false;
    this.estadoDemo.estadoAnimacao = estadoAnimacao;
    const dirs = cfg.direcoesDisponiveis || [];
    if (!dirs.includes(this.estadoDemo.direcao)) {
      this.estadoDemo.direcao = dirs[0] || 'baixo';
    }
    this.estadoDemo.frameIndex = 0;
    return true;
  }

  definirDirecao(direcao) {
    const dirs = this.obterDirecoesParaAnimacao(this.estadoDemo.estadoAnimacao);
    if (!dirs.includes(direcao)) return false;
    this.estadoDemo.direcao = direcao;
    this.estadoDemo.frameIndex = 0;
    return true;
  }

  avancarFrameAnimacao(passo = 1) {
    const frames = this.obterFramesAtuais();
    if (frames.length === 0) return 0;
    this.estadoDemo.frameIndex = (this.estadoDemo.frameIndex + passo + frames.length) % frames.length;
    return this.estadoDemo.frameIndex;
  }

  obterFramesAtuais() {
    const cfg = this.preset.animacoesDisponiveis?.[this.estadoDemo.estadoAnimacao];
    if (!cfg) return [];
    const dirs = cfg.direcoesDisponiveis || [];
    const dirEfetiva = dirs.includes(this.estadoDemo.direcao) ? this.estadoDemo.direcao : dirs[0];
    return cfg.framesPorDirecao?.[dirEfetiva] || [];
  }

  obterFrameAnimacaoAtual() {
    const frames = this.obterFramesAtuais();
    if (frames.length === 0) return null;
    const idx = Math.abs(this.estadoDemo.frameIndex) % frames.length;
    return frames[idx] || frames[0];
  }

  listarCategoriasModularesDisponiveis() {
    return (this.preset.camadasDisponiveis || []).map((cat) => {
      const pecas = this.preset.pecasModularesAprovadas?.[cat] || [];
      const infoRec = this.preset.regioesRecoloriveis?.[cat] || null;
      return {
        categoria: cat,
        totalPecas: pecas.length,
        recolorivel: Boolean(infoRec),
        regioes: infoRec?.regioes || [],
        paletaGrupo: infoRec?.paletaGrupo || null,
        permitirCorPersonalizada: Boolean(infoRec?.permitirCorPersonalizada)
      };
    });
  }

  listarPecasDaCategoria(categoria = this.estadoDemo.categoriaPecaAtiva) {
    return structuredClone(this.preset.pecasModularesAprovadas?.[categoria] || []);
  }

  obterPecaAtiva(categoria = this.estadoDemo.categoriaPecaAtiva) {
    const lista = this.preset.pecasModularesAprovadas?.[categoria] || [];
    const idSel = this.estadoDemo.pecaPorCategoria?.[categoria];
    return lista.find((p) => p.id === idSel) || lista[0] || null;
  }

  obterPaletasParaCategoria(categoria = this.estadoDemo.categoriaPecaAtiva) {
    const infoRec = this.preset.regioesRecoloriveis?.[categoria];
    if (!infoRec?.paletaGrupo) return [];
    return structuredClone(this.preset.paletasDisponiveis?.[infoRec.paletaGrupo] || []);
  }

  definirCategoriaPeca(categoria) {
    if (!(this.preset.camadasDisponiveis || []).includes(categoria)) return false;
    this.estadoDemo.categoriaPecaAtiva = categoria;
    return true;
  }

  selecionarPeca(categoria, partId) {
    const lista = this.preset.pecasModularesAprovadas?.[categoria] || [];
    if (!lista.some((p) => p.id === partId)) return false;
    this.estadoDemo.categoriaPecaAtiva = categoria;
    this.estadoDemo.pecaPorCategoria[categoria] = partId;
    return true;
  }

  /**
   * Seleciona uma paleta predefinida ou cor hex personalizada para uma região da peça ativa.
   * Rejeita peças sem máscara/recoloração habilitada ou cores livres em categorias controladas (ex.: pele).
   */
  selecionarCor(categoria, corOuPaleta, regiao = 'regiao_primaria') {
    const peca = this.obterPecaAtiva(categoria);
    if (!peca || !peca.recolorivel) {
      return { ok: false, motivo: `Peça "${peca?.id || categoria}" não suporta recoloração.` };
    }
    if (!peca.regioes?.[regiao]) {
      return { ok: false, motivo: `Região "${regiao}" indisponível para "${peca.id}".` };
    }

    if (corOuPaleta === 'original') {
      if (!this.estadoDemo.paletaPorCategoria[categoria]) {
        this.estadoDemo.paletaPorCategoria[categoria] = {};
      }
      this.estadoDemo.paletaPorCategoria[categoria][regiao] = 'original';
      return { ok: true, categoria, regiao, valor: 'original' };
    }

    const paletasCat = this.obterPaletasParaCategoria(categoria);
    const paletaEncontrada = paletasCat.find((p) => p.id === corOuPaleta) || this.recolorEngine.obterPaleta(corOuPaleta);
    const permitirCustom = Boolean(peca.regioes[regiao]?.permitirCorPersonalizada);

    if (!paletaEncontrada && !permitirCustom) {
      return {
        ok: false,
        motivo: `A categoria "${categoria}" aceita somente paletas controladas.`
      };
    }

    if (!paletaEncontrada && !this.recolorEngine.derivarRampaTresTons(corOuPaleta)) {
      return { ok: false, motivo: `Cor ou paleta inválida: "${corOuPaleta}".` };
    }

    if (!this.estadoDemo.paletaPorCategoria[categoria]) {
      this.estadoDemo.paletaPorCategoria[categoria] = {};
    }
    this.estadoDemo.paletaPorCategoria[categoria][regiao] = corOuPaleta;
    return {
      ok: true,
      categoria,
      regiao,
      valor: corOuPaleta
    };
  }

  restaurarCoresOriginais(categoria = null) {
    const padrao = this.preset.aparenciaPadraoDemo?.paletaPorCategoria || {};
    if (categoria) {
      this.estadoDemo.paletaPorCategoria[categoria] = structuredClone(
        padrao[categoria] || { regiao_primaria: 'original' }
      );
      return true;
    }
    this.estadoDemo.paletaPorCategoria = structuredClone(padrao);
    return true;
  }

  resolverMapaCoresAtivo(categoria, peca) {
    const selecao = this.estadoDemo.paletaPorCategoria?.[categoria] || {};
    const paletasCat = this.obterPaletasParaCategoria(categoria);
    const regioesCores = {};

    for (const [reg, valor] of Object.entries(selecao)) {
      if (!valor || valor === 'original' || !peca.regioes?.[reg]) continue;
      const pal = paletasCat.find((p) => p.id === valor);
      if (pal) {
        regioesCores[reg] = pal.sombra && pal.iluminacao ? pal : pal.corPrincipal;
      } else {
        regioesCores[reg] = valor;
      }
    }
    return regioesCores;
  }

  /**
   * Obtém (ou compõe e armazena no cache LRU) a superfície renderizada da peça modular ativa
   * com a recoloração por paleta aplicada sobre a máscara RGBA real.
   */
  async obterSuperficiePecaAtiva(categoria = this.estadoDemo.categoriaPecaAtiva) {
    const peca = this.obterPecaAtiva(categoria);
    if (!peca) {
      return { ok: false, erro: `Nenhuma peça aprovada disponível na categoria "${categoria}".` };
    }

    const resImg = await this.carregarImagemAsset(peca.caminho, peca.id);
    if (!resImg.ok) {
      return { ok: false, erro: resImg.erro };
    }

    const regioesCores = peca.recolorivel ? this.resolverMapaCoresAtivo(categoria, peca) : {};
    const precisaRecolorir = peca.recolorivel && Object.keys(regioesCores).length > 0 && Boolean(peca.mascaraCaminho);

    if (!precisaRecolorir) {
      return {
        ok: true,
        peca,
        recolorida: false,
        doCache: Boolean(resImg.doCache),
        imagem: resImg.imagem,
        largura: resImg.imagem.naturalWidth || resImg.imagem.width,
        altura: resImg.imagem.naturalHeight || resImg.imagem.height
      };
    }

    const chaveCache = CharacterSheetLRUCache.gerarChaveDeterministica(
      {
        partId: peca.id,
        versao: this.preset.versao,
        regioesCores
      },
      'zoro_demo_part'
    );

    const hit = this.cacheRecoloracoes.obter(chaveCache);
    if (hit) {
      return {
        ok: true,
        peca,
        recolorida: true,
        doCache: true,
        chaveCache,
        imagem: hit.canvas,
        data: hit.data,
        largura: hit.larguraSheet,
        altura: hit.alturaSheet,
        regioesAplicadas: hit.regioesAplicadas
      };
    }

    const resMask = await this.carregarImagemAsset(peca.mascaraCaminho, `${peca.id}_mask`);
    if (!resMask.ok) {
      return {
        ok: true,
        peca,
        recolorida: false,
        aviso: resMask.erro,
        imagem: resImg.imagem,
        largura: resImg.imagem.naturalWidth || resImg.imagem.width,
        altura: resImg.imagem.naturalHeight || resImg.imagem.height
      };
    }

    const w = resImg.imagem.naturalWidth || resImg.imagem.width;
    const h = resImg.imagem.naturalHeight || resImg.imagem.height;
    const surfSrc = this.baker.criarSuperficieCanvas(w, h);
    const surfMask = this.baker.criarSuperficieCanvas(w, h);
    if (!surfSrc.ctx || !surfMask.ctx || typeof surfSrc.ctx.getImageData !== 'function') {
      return { ok: false, erro: 'Contexto 2D indisponível para aplicar recoloração.' };
    }

    surfSrc.ctx.clearRect(0, 0, w, h);
    surfSrc.ctx.drawImage(resImg.imagem, 0, 0, w, h, 0, 0, w, h);
    const srcImgData = surfSrc.ctx.getImageData(0, 0, w, h);

    surfMask.ctx.clearRect(0, 0, w, h);
    surfMask.ctx.drawImage(resMask.imagem, 0, 0, w, h, 0, 0, w, h);
    const maskImgData = surfMask.ctx.getImageData(0, 0, w, h);

    const resRec = this.recolorEngine.aplicarRecoloracaoRGBA(
      srcImgData.data,
      { width: w, height: h, data: maskImgData.data },
      w,
      h,
      {
        regioesCores,
        regioesMetadados: peca.regioes
      }
    );

    if (!resRec.ok) {
      return { ok: false, erro: resRec.erro };
    }

    srcImgData.data.set(resRec.data);
    surfSrc.ctx.putImageData(srcImgData, 0, 0);

    const entradaCache = {
      canvas: surfSrc.canvas,
      data: resRec.data,
      larguraSheet: w,
      alturaSheet: h,
      regioesAplicadas: resRec.regioesAplicadas
    };
    this.cacheRecoloracoes.definir(chaveCache, entradaCache);

    return {
      ok: true,
      peca,
      recolorida: true,
      doCache: false,
      chaveCache,
      imagem: surfSrc.canvas,
      data: resRec.data,
      largura: w,
      altura: h,
      regioesAplicadas: resRec.regioesAplicadas
    };
  }

  /**
   * Renderiza a demonstração atual (animação de referência completa OU peça modular recolorida)
   * no canvas alvo preservando transparência, proporções e renderização pixel-art.
   */
  async renderizarNoCanvas(canvas) {
    if (!canvas) return { ok: false, erro: 'Canvas de pré-visualização ausente.' };
    const ctx = canvas.getContext('2d');
    if (!ctx) return { ok: false, erro: 'Contexto 2D indisponível.' };

    const cw = canvas.width || 144;
    const ch = canvas.height || 144;
    ctx.clearRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = false;

    if (this.estadoDemo.modo === MODOS_DEMO_ZORO.ANIMACAO_REFERENCIA) {
      const frame = this.obterFrameAnimacaoAtual();
      if (!frame) return { ok: false, erro: 'Nenhum frame disponível para o estado selecionado.' };
      const resImg = await this.carregarImagemAsset(frame.caminho, frame.id);
      if (!resImg.ok) return { ok: false, erro: resImg.erro };

      const iw = resImg.imagem.naturalWidth || resImg.imagem.width;
      const ih = resImg.imagem.naturalHeight || resImg.imagem.height;
      const escala = Math.min(cw / Math.max(1, iw), ch / Math.max(1, ih));
      const dw = Math.max(1, Math.round(iw * escala));
      const dh = Math.max(1, Math.round(ih * escala));
      const dx = Math.floor((cw - dw) / 2);
      const dy = Math.floor((ch - dh) / 2);
      ctx.drawImage(resImg.imagem, 0, 0, iw, ih, dx, dy, dw, dh);

      return {
        ok: true,
        modo: MODOS_DEMO_ZORO.ANIMACAO_REFERENCIA,
        frame,
        recolorido: false
      };
    }

    const resPeca = await this.obterSuperficiePecaAtiva(this.estadoDemo.categoriaPecaAtiva);
    if (!resPeca.ok) return { ok: false, erro: resPeca.erro };

    const iw = resPeca.largura;
    const ih = resPeca.altura;
    const margem = 10;
    const escala = Math.min((cw - margem * 2) / Math.max(1, iw), (ch - margem * 2) / Math.max(1, ih));
    const dw = Math.max(1, Math.round(iw * escala));
    const dh = Math.max(1, Math.round(ih * escala));
    const dx = Math.floor((cw - dw) / 2);
    const dy = Math.floor((ch - dh) / 2);
    ctx.drawImage(resPeca.imagem, 0, 0, iw, ih, dx, dy, dw, dh);

    return {
      ok: true,
      modo: MODOS_DEMO_ZORO.PECAS_MODULARES,
      peca: resPeca.peca,
      recolorido: Boolean(resPeca.recolorida),
      doCache: Boolean(resPeca.doCache),
      regioesAplicadas: resPeca.regioesAplicadas || [],
      data: resPeca.data || null
    };
  }

  /**
   * Encerra a demonstração e libera todos os recursos temporários e entradas de cache LRU.
   */
  liberarRecursosTemporarios() {
    const entradasLiberadas = this.cacheRecoloracoes.limpar({ forcar: true });
    const imagensLiberadas = this.cacheImagens.size;
    this.cacheImagens.clear();
    this.emCarregamentoImagens.clear();
    this.estadoDemo = this.criarEstadoInicialDemo();
    return {
      entradasCacheLiberadas: entradasLiberadas,
      imagensTemporariasLiberadas: imagensLiberadas
    };
  }
}
