import { STATUS_DISPONIBILIDADE_ASSET } from '../../entities/character/appearance/CharacterAppearanceContract.js';
import { AssetPathResolver } from '../assets/AssetPathResolver.js';

/**
 * Resolve e carrega de forma segura os assets de peças modulares declarados
 * em `character_parts_manifest.json` (Etapa 24.2).
 *
 * Regras estritas:
 * - Peça `planejado` (ou `caminho === null`): NUNCA tenta carregar arquivo inexistente.
 * - Peça `ausente`: registra diagnóstico e retorna indisponível sem quebrar composição.
 * - Peça `disponivel`: carrega via textura já presente no Phaser, loader customizado ou HTML Image,
 *   mantendo cache de imagens-fonte para evitar requisições duplicadas.
 */
export class CharacterPartAssetLoader {
  constructor(opcoes = {}) {
    this.manifestValidator = opcoes.manifestValidator || null;
    this.assetManager = opcoes.assetManager || null;
    this.scene = opcoes.scene || opcoes.assetManager?.scene || null;
    this.pathResolver = opcoes.pathResolver || opcoes.assetManager?.pathResolver || new AssetPathResolver();
    this.carregarImagemFn = typeof opcoes.carregarImagemFn === 'function' ? opcoes.carregarImagemFn : null;
    this.cacheFontes = new Map();
    this.cacheMascaras = new Map();
    this.emCarregamento = new Map();
  }

  vincularCena(novaCena) {
    if (novaCena) this.scene = novaCena;
  }

  limparCacheFontes() {
    this.cacheFontes.clear();
    this.cacheMascaras.clear();
  }

  obterPlataformaAtual() {
    return this.assetManager?.obterPlataformaAtual?.() || 'web';
  }

  /**
   * Resolve a disponibilidade de uma peça no manifesto sem disparar I/O.
   */
  inspecionarPeca(partId) {
    if (!partId || !this.manifestValidator) {
      return { encontrada: false, peca: null, status: STATUS_DISPONIBILIDADE_ASSET.AUSENTE };
    }
    const peca = this.manifestValidator.obterPeca(partId);
    if (!peca) {
      return { encontrada: false, peca: null, status: STATUS_DISPONIBILIDADE_ASSET.AUSENTE };
    }
    return {
      encontrada: true,
      peca,
      status: peca.statusDisponibilidade || STATUS_DISPONIBILIDADE_ASSET.PLANEJADO
    };
  }

  /**
   * Carrega a fonte gráfica (HTMLImageElement, ImageBitmap, Canvas ou buffer de teste)
   * para uma peça do manifesto respeitando seu status de disponibilidade.
   */
  async carregarPeca(partId) {
    const inspecao = this.inspecionarPeca(partId);
    if (!inspecao.encontrada) {
      return {
        ok: false,
        partId,
        status: STATUS_DISPONIBILIDADE_ASSET.AUSENTE,
        codigoDiagnostico: 'PECA_NAO_ENCONTRADA_MANIFESTO',
        mensagem: `Peça "${partId}" não registrada em character_parts_manifest.json.`,
        imagem: null,
        peca: null
      };
    }

    const { peca, status } = inspecao;

    if (status === STATUS_DISPONIBILIDADE_ASSET.PLANEJADO || !peca.caminho) {
      return {
        ok: false,
        partId,
        status: STATUS_DISPONIBILIDADE_ASSET.PLANEJADO,
        codigoDiagnostico: 'ASSET_PLANEJADO',
        mensagem: `Peça "${partId}" está marcada como planejada (sem PNG definitivo ainda).`,
        imagem: null,
        peca
      };
    }

    if (status === STATUS_DISPONIBILIDADE_ASSET.AUSENTE) {
      return {
        ok: false,
        partId,
        status: STATUS_DISPONIBILIDADE_ASSET.AUSENTE,
        codigoDiagnostico: 'ARQUIVO_AUSENTE',
        mensagem: `Peça "${partId}" está marcada como ausente no manifesto (${peca.caminho || peca.caminhoPrevisto || 'sem caminho'}).`,
        imagem: null,
        peca
      };
    }

    // Peça marcada como 'disponivel': consulta cache em memória primeiro
    const chaveCache = `${peca.id}:${peca.caminho}`;
    if (this.cacheFontes.has(chaveCache)) {
      return {
        ok: true,
        partId,
        status: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        codigoDiagnostico: null,
        mensagem: null,
        imagem: this.cacheFontes.get(chaveCache),
        peca,
        doCache: true
      };
    }

    // Verifica se a textura já existe carregada no Phaser TextureManager
    const imgPhaser = this.obterImagemDoPhaser(peca.id);
    if (imgPhaser) {
      this.cacheFontes.set(chaveCache, imgPhaser);
      return {
        ok: true,
        partId,
        status: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        codigoDiagnostico: null,
        mensagem: null,
        imagem: imgPhaser,
        peca,
        doCache: true
      };
    }

    // Deduplica carregamentos concorrentes da mesma peça
    if (this.emCarregamento.has(chaveCache)) {
      return this.emCarregamento.get(chaveCache);
    }

    const promessa = this.executarCarregamento(peca, chaveCache).finally(() => {
      this.emCarregamento.delete(chaveCache);
    });
    this.emCarregamento.set(chaveCache, promessa);
    return promessa;
  }

  /**
   * Carrega sob demanda a máscara RGBA de recoloração de uma peça modular (Etapa 24.7),
   * utilizando cache dedicado e sem jamais quebrar a composição se a máscara estiver ausente.
   */
  async carregarMascara(partId, caminhoMascara) {
    if (!partId || !caminhoMascara) {
      return { ok: false, partId, mascara: null, codigoDiagnostico: 'MASCARA_NAO_DECLARADA' };
    }

    const chaveCache = `mask:${partId}:${caminhoMascara}`;
    if (this.cacheMascaras.has(chaveCache)) {
      return {
        ok: true,
        partId,
        mascara: this.cacheMascaras.get(chaveCache),
        doCache: true,
        codigoDiagnostico: null
      };
    }

    const plataforma = this.obterPlataformaAtual();
    const caminhoResolvido = this.pathResolver.resolverParaLoader(caminhoMascara, plataforma);
    if (!caminhoResolvido) {
      return { ok: false, partId, mascara: null, codigoDiagnostico: 'MASCARA_CAMINHO_INVALIDO' };
    }

    try {
      const img = this.carregarImagemFn
        ? await this.carregarImagemFn(caminhoResolvido, { id: `${partId}_mask`, ehMascara: true })
        : await this.carregarViaBrowserImage(caminhoResolvido);

      if (!img || (!(img.width > 0) && !(img.naturalWidth > 0))) {
        return { ok: false, partId, mascara: null, codigoDiagnostico: 'MASCARA_INVALIDA' };
      }

      this.cacheMascaras.set(chaveCache, img);
      return { ok: true, partId, mascara: img, doCache: false, codigoDiagnostico: null };
    } catch (erro) {
      return {
        ok: false,
        partId,
        mascara: null,
        codigoDiagnostico: 'FALHA_CARREGAMENTO_MASCARA',
        mensagem: erro?.message || String(erro)
      };
    }
  }

  obterImagemDoPhaser(chave) {
    if (!this.scene?.textures?.exists?.(chave)) return null;
    const tex = this.scene.textures.get?.(chave);
    const src = tex?.getSourceImage?.();
    if (src && (src.width > 0 || src.naturalWidth > 0)) {
      return src;
    }
    return null;
  }

  async executarCarregamento(peca, chaveCache) {
    const plataforma = this.obterPlataformaAtual();
    const caminhoResolvido = this.pathResolver.resolverParaLoader(peca.caminho, plataforma);

    if (!caminhoResolvido) {
      return {
        ok: false,
        partId: peca.id,
        status: STATUS_DISPONIBILIDADE_ASSET.AUSENTE,
        codigoDiagnostico: 'ARQUIVO_AUSENTE',
        mensagem: `Caminho inválido para peça "${peca.id}": ${peca.caminho}`,
        imagem: null,
        peca
      };
    }

    try {
      let imagem = null;
      if (this.carregarImagemFn) {
        imagem = await this.carregarImagemFn(caminhoResolvido, peca);
      } else {
        imagem = await this.carregarViaBrowserImage(caminhoResolvido);
      }

      if (!imagem || (!(imagem.width > 0) && !(imagem.naturalWidth > 0))) {
        return {
          ok: false,
          partId: peca.id,
          status: STATUS_DISPONIBILIDADE_ASSET.AUSENTE,
          codigoDiagnostico: 'FALHA_CARREGAMENTO',
          mensagem: `Imagem vazia ou ilegível ao carregar peça "${peca.id}" (${caminhoResolvido}).`,
          imagem: null,
          peca
        };
      }

      this.cacheFontes.set(chaveCache, imagem);
      return {
        ok: true,
        partId: peca.id,
        status: STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL,
        codigoDiagnostico: null,
        mensagem: null,
        imagem,
        peca,
        doCache: false
      };
    } catch (erro) {
      return {
        ok: false,
        partId: peca.id,
        status: STATUS_DISPONIBILIDADE_ASSET.AUSENTE,
        codigoDiagnostico: 'FALHA_CARREGAMENTO',
        mensagem: `Falha ao carregar peça "${peca.id}" (${caminhoResolvido}): ${erro?.message || erro}`,
        imagem: null,
        peca
      };
    }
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
}
