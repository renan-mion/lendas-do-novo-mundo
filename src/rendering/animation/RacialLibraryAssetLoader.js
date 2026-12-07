import { carregarManifestoCorposPrototipo } from '../../devtools/HumanBodiesDevLoader.js';
import {
  resolverCorpoBaseCompartilhado,
  validarManifestoRacialControlado,
  validarManifestoRoupasLaterais,
  ehRoupaLateralAtiva,
  ehRoupaLateralVazia,
  MAPA_DIRECAO_PT_PARA_EN
} from '../../entities/character/appearance/RacialLibraryCatalog.js';
import { CharacterRigResolver } from '../../entities/character/appearance/CharacterRigResolver.js';
import { AssetPathResolver } from '../assets/AssetPathResolver.js';

export class RacialLibraryAssetLoader {
  constructor(opcoes = {}) {
    this.rigResolver = opcoes.rigResolver || new CharacterRigResolver();
    this.pathResolver = opcoes.pathResolver || new AssetPathResolver();
    this.manifestoCarregadorFn =
      typeof opcoes.manifestoCarregadorFn === 'function'
        ? opcoes.manifestoCarregadorFn
        : () => carregarManifestoCorposPrototipo('humanoid');
    this.manifestoRoupasCarregadorFn =
      typeof opcoes.manifestoRoupasCarregadorFn === 'function'
        ? opcoes.manifestoRoupasCarregadorFn
        : () => carregarManifestoCorposPrototipo('sd_top_adventurer');
    this.carregarImagemFn = typeof opcoes.carregarImagemFn === 'function' ? opcoes.carregarImagemFn : null;
    this.verificarExistenciaFn =
      typeof opcoes.verificarExistenciaFn === 'function' ? opcoes.verificarExistenciaFn : null;

    this.manifestoValidado = null;
    this.promessaManifesto = null;
    this.manifestoRoupasValidado = null;
    this.promessaManifestoRoupas = null;
    this.indicePorId = new Map();
    this.indiceCorpo = new Map();
    this.indiceRoupas = new Map();

    this.cacheImagens = new Map();
    this.emCarregamento = new Map();
    this.telemetria = {
      manifestoCarregado: false,
      requisicoesImagem: 0,
      cacheHits: 0,
      cacheMisses: 0,
      falhasIsoladas: 0,
      generosCarregados: new Set(),
      caminhosCarregados: new Set()
    };
  }

  async garantirManifestoCarregado() {
    if (this.manifestoValidado) return this.manifestoValidado;
    if (this.promessaManifesto) return this.promessaManifesto;

    this.promessaManifesto = Promise.resolve()
      .then(() => this.manifestoCarregadorFn())
      .then((manifestoBruto) => {
        const validacao = validarManifestoRacialControlado(manifestoBruto, {
          rigResolver: this.rigResolver,
          verificarExistenciaFn: this.verificarExistenciaFn
        });
        this.indexarAssetsAprovados(validacao.aprovados);
        this.manifestoValidado = { ...validacao, etapa: manifestoBruto?.etapa || '24.10.5.3', versao: manifestoBruto?.versao || 1 };
        this.telemetria.manifestoCarregado = true;
        return this.manifestoValidado;
      })
      .finally(() => { this.promessaManifesto = null; });

    return this.promessaManifesto;
  }

  async garantirManifestoRoupasCarregado() {
    if (this.manifestoRoupasValidado) return this.manifestoRoupasValidado;
    if (this.promessaManifestoRoupas) return this.promessaManifestoRoupas;

    this.promessaManifestoRoupas = Promise.resolve()
      .then(() => this.manifestoRoupasCarregadorFn())
      .then((manifestoBruto) => {
        const validacao = validarManifestoRoupasLaterais(manifestoBruto, {
          verificarExistenciaFn: this.verificarExistenciaFn
        });
        this.indexarRoupasAprovadas(validacao.aprovados);
        this.manifestoRoupasValidado = { ...validacao, etapa: manifestoBruto?.etapa || '24.10.5.3', versao: manifestoBruto?.versao || 1 };
        return this.manifestoRoupasValidado;
      })
      .finally(() => { this.promessaManifestoRoupas = null; });

    return this.promessaManifestoRoupas;
  }

  indexarAssetsAprovados(aprovados = []) {
    this.indicePorId.clear();
    this.indiceCorpo.clear();
    for (const asset of aprovados) {
      this.indicePorId.set(asset.id, asset);
      const genEn = asset.generoPasta || (asset.genero === 'feminino' ? 'female' : 'male');
      this.indiceCorpo.set(`${genEn}|${asset.direcao}|${asset.animacao}|${asset.quadroIndice}`, asset);
    }
  }

  indexarRoupasAprovadas(aprovados = []) {
    this.indiceRoupas.clear();
    for (const asset of aprovados) {
      this.indiceRoupas.set(`${asset.categoria}|${asset.pecaId}|${asset.direcao}|${asset.animacao}|${asset.quadroIndice}`, asset);
    }
  }

  normalizarEstadoCorpoSimplificado(animacao = 'idle') {
    const k = String(animacao || 'idle').trim().toLowerCase();
    if (k === 'walk' || k === 'caminhada' || k === 'run' || k === 'corrida') return 'walk';
    if (k === 'fallen' || k === 'death' || k === 'morte' || k === 'dormindo' || k === 'inconsciente') return 'fallen';
    return 'idle';
  }

  normalizarDirecaoEn(direcao = 'baixo') {
    const k = String(direcao || 'baixo').trim().toLowerCase();
    if (k === 'down' || k === 'up' || k === 'left') return k;
    if (k === 'right') return 'left';
    return MAPA_DIRECAO_PT_PARA_EN[k] || 'down';
  }

  resolverAssetCorpo(racaId, genero, animacao = 'idle', direcao = 'baixo', frameIndex = 0) {
    const corpoCfg = resolverCorpoBaseCompartilhado(racaId, genero);
    if (!corpoCfg) return null;
    const animNorm = this.normalizarEstadoCorpoSimplificado(animacao);
    const dirEn = animNorm === 'fallen' ? 'down' : this.normalizarDirecaoEn(direcao);
    const maxQuadros = animNorm === 'walk' ? 2 : 1;
    const quadro = (Math.abs(Math.floor(frameIndex || 0)) % maxQuadros) + 1;

    return (
      this.indiceCorpo.get(`${corpoCfg.generoPasta}|${dirEn}|${animNorm}|${quadro}`) ||
      this.indiceCorpo.get(`${corpoCfg.generoPasta}|${dirEn}|${animNorm}|1`) ||
      this.indiceCorpo.get(`${corpoCfg.generoPasta}|down|idle|1`) ||
      null
    );
  }

  resolverAssetRoupa(categoria, _genero, pecaId, animacao = 'idle', direcao = 'baixo', frameIndex = 0) {
    if (!pecaId || !ehRoupaLateralAtiva(pecaId) || ehRoupaLateralVazia(pecaId)) return null;
    const animNorm = this.normalizarEstadoCorpoSimplificado(animacao);
    const dirEn = animNorm === 'fallen' ? 'down' : this.normalizarDirecaoEn(direcao);
    const maxQuadros = animNorm === 'walk' ? 2 : 1;
    const quadro = (Math.abs(Math.floor(frameIndex || 0)) % maxQuadros) + 1;

    return (
      this.indiceRoupas.get(`${categoria}|${pecaId}|${dirEn}|${animNorm}|${quadro}`) ||
      this.indiceRoupas.get(`${categoria}|${pecaId}|${dirEn}|${animNorm}|1`) ||
      this.indiceRoupas.get(`${categoria}|${pecaId}|down|idle|1`) ||
      null
    );
  }

  async carregarImagemAsset(asset) {
    if (!asset?.caminho) {
      this.telemetria.falhasIsoladas += 1;
      return { ok: false, asset: asset || null, imagem: null, motivo: 'Asset sem caminho válido.' };
    }
    this.telemetria.requisicoesImagem += 1;
    const chave = asset.caminho;
    if (this.cacheImagens.has(chave)) {
      this.telemetria.cacheHits += 1;
      return { ok: true, doCache: true, asset, imagem: this.cacheImagens.get(chave) };
    }
    if (this.emCarregamento.has(chave)) return this.emCarregamento.get(chave);

    this.telemetria.cacheMisses += 1;
    const promessa = Promise.resolve()
      .then(async () => {
        const url = this.pathResolver.resolverParaLoader(asset.caminho, 'web');
        let imagem = null;
        const ehJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(String(navigator.userAgent || ''));
        if (this.carregarImagemFn) {
          imagem = await this.carregarImagemFn(asset, url);
        } else if (typeof Image !== 'undefined' && !ehJsdom) {
          imagem = await new Promise((resolveImg, rejectImg) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolveImg(img);
            img.onerror = () => rejectImg(new Error(`Falha ao carregar imagem: ${url}`));
            img.src = url;
          });
        }
        if (!imagem) {
          this.telemetria.falhasIsoladas += 1;
          return { ok: false, doCache: false, asset, imagem: null, motivo: `Indisponível: ${asset.caminho}` };
        }
        this.cacheImagens.set(chave, imagem);
        this.telemetria.caminhosCarregados.add(chave);
        if (asset.generoPasta || asset.genero) this.telemetria.generosCarregados.add(asset.generoPasta || asset.genero);
        return { ok: true, doCache: false, asset, imagem };
      })
      .catch((erro) => {
        this.telemetria.falhasIsoladas += 1;
        return { ok: false, doCache: false, asset, imagem: null, motivo: erro?.message || 'Erro isolado' };
      })
      .finally(() => { this.emCarregamento.delete(chave); });

    this.emCarregamento.set(chave, promessa);
    return promessa;
  }

  obterMetricas() {
    return {
      manifestoCarregado: this.telemetria.manifestoCarregado,
      totalAssetsAprovadosManifesto: this.indicePorId.size,
      totalImagensEmCache: this.cacheImagens.size,
      requisicoesImagem: this.telemetria.requisicoesImagem,
      cacheHits: this.telemetria.cacheHits,
      cacheMisses: this.telemetria.cacheMisses,
      falhasIsoladas: this.telemetria.falhasIsoladas,
      generosCarregados: [...this.telemetria.generosCarregados],
      caminhosCarregados: [...this.telemetria.caminhosCarregados]
    };
  }

  limparCache() {
    const total = this.cacheImagens.size;
    this.cacheImagens.clear();
    this.emCarregamento.clear();
    this.telemetria.caminhosCarregados.clear();
    this.telemetria.generosCarregados.clear();
    return { imagensRemovidas: total };
  }
}
