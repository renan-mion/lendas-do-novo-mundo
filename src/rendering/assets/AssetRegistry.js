import { AssetPathResolver } from './AssetPathResolver.js';

export const CATEGORIAS_ASSETS = Object.freeze([
  'tilesets',
  'terrains',
  'vegetation',
  'trees',
  'buildings',
  'objects',
  'characters',
  'npcs',
  'enemies',
  'ships',
  'effects',
  'animations',
  'portraits',
  'ui'
]);

export const TIPOS_ASSET_BIBLIOTECA = Object.freeze({
  TILE_REPEATABLE: 'tile_repeatable',
  TILE_TRANSITION: 'tile_transition',
  OBJECT: 'object'
});

export const STATUS_ARTE = Object.freeze({
  DEFINITIVO: 'definitivo',
  PENDENTE: 'pendente_arte',
  PLACEHOLDER_TEMPORARIO: 'placeholder_temporario'
});

/**
 * Registro centralizado e extensível de metadados de assets (Schema v2 com
 * retrocompatibilidade total com o manifesto v1 e metadados da biblioteca lendas-assets).
 *
 * Permite registrar e consultar múltiplos assets por categoria, subcategoria,
 * tipo de asset (tile_repeatable, tile_transition, object), bioma, biblioteca,
 * revisão manual e tags sem alterar o código do renderizador.
 */
export class AssetRegistry {
  constructor(pathResolver = new AssetPathResolver()) {
    this.pathResolver = pathResolver;
    this.registros = new Map();
    this.porCategoria = new Map();
    this.porBioma = new Map();
    this.porTag = new Map();
    this.porBiblioteca = new Map();
    this.direcaoArtistica = null;
    this.bibliotecasIntegradas = [];
    this.versaoSchema = 2;
  }

  limpar() {
    this.registros.clear();
    this.porCategoria.clear();
    this.porBioma.clear();
    this.porTag.clear();
    this.porBiblioteca.clear();
    this.bibliotecasIntegradas = [];
  }

  normalizarRegistro(entrada, tipoPadrao = 'imagem') {
    const id = entrada.id || entrada.chave;
    if (!id) {
      throw new Error('AssetRegistry: registro de asset exige "id" ou "chave".');
    }

    const tipo = entrada.tipo || tipoPadrao;
    const caminhoBruto = entrada.caminho || '';
    const caminhoNormalizado = this.pathResolver.normalizarCaminho(caminhoBruto);
    const nomeArquivo = entrada.nomeArquivo || caminhoNormalizado.split('/').pop() || `${id}.png`;

    const largura =
      entrada.dimensoes?.largura ??
      entrada.largura ??
      entrada.larguraTile ??
      entrada.frameWidth ??
      32;
    const altura =
      entrada.dimensoes?.altura ??
      entrada.altura ??
      entrada.alturaTile ??
      entrada.frameHeight ??
      32;

    const origem = {
      x: entrada.origem?.x ?? entrada.ancoragem?.x ?? 0.5,
      y: entrada.origem?.y ?? entrada.ancoragem?.y ?? (tipo === 'imagem' && altura > 32 ? 1.0 : 0.5)
    };

    const ancoragem = {
      x: entrada.ancoragem?.x ?? origem.x,
      y: entrada.ancoragem?.y ?? origem.y,
      baseFisicaOffsetY: entrada.ancoragem?.baseFisicaOffsetY ?? 0
    };

    const colisao = entrada.colisao
      ? {
          solido: Boolean(entrada.colisao.solido),
          larguraTiles: entrada.colisao.larguraTiles ?? 1,
          alturaTiles: entrada.colisao.alturaTiles ?? 1,
          offsetX: entrada.colisao.offsetX ?? 0,
          offsetY: entrada.colisao.offsetY ?? 0,
          recortePorta: entrada.colisao.recortePorta ? structuredClone(entrada.colisao.recortePorta) : null
        }
      : {
          solido: false,
          larguraTiles: Math.max(1, Math.round(largura / 32)),
          alturaTiles: Math.max(1, Math.round(altura / 32)),
          offsetX: 0,
          offsetY: 0,
          recortePorta: null
        };

    const biomas = Array.isArray(entrada.biomas)
      ? [...entrada.biomas]
      : entrada.bioma
      ? [entrada.bioma]
      : ['global'];

    return {
      id,
      chave: id,
      nomeArquivo,
      tipo,
      tipoAsset: entrada.tipoAsset || (tipo === 'tileset' ? 'tileset' : 'object'),
      caminhoBruto,
      caminho: caminhoNormalizado,
      caminhoOrigemPacote: entrada.caminhoOrigemPacote || null,
      caminhoAtlasJson: entrada.caminhoAtlasJson
        ? this.pathResolver.normalizarCaminho(entrada.caminhoAtlasJson)
        : null,
      categoria: entrada.categoria || (tipo === 'tileset' ? 'tilesets' : 'objects'),
      categoriaBiblioteca: entrada.categoriaBiblioteca || null,
      subcategoria: entrada.subcategoria || null,
      bibliotecaOrigem: entrada.bibliotecaOrigem || 'core',
      bioma: biomas[0] || 'global',
      biomas,
      dimensoes: {
        largura,
        altura,
        larguraTiles: entrada.dimensoes?.larguraTiles ?? Number((largura / 32).toFixed(2)),
        alturaTiles: entrada.dimensoes?.alturaTiles ?? Number((altura / 32).toFixed(2)),
        frameWidth: entrada.frameWidth ?? entrada.larguraTile ?? largura,
        frameHeight: entrada.frameHeight ?? entrada.alturaTile ?? altura
      },
      origem,
      ancoragem,
      escala: entrada.escala ?? 1,
      escalaGridBase32: entrada.escalaGridBase32 ?? null,
      transparencia: entrada.transparencia !== false,
      padding: typeof entrada.padding === 'number' ? entrada.padding : 0,
      sourceBboxInAtlas: entrada.sourceBboxInAtlas ? structuredClone(entrada.sourceBboxInAtlas) : null,
      colisao,
      variacoes: Array.isArray(entrada.variacoes) ? structuredClone(entrada.variacoes) : [],
      animacoes: entrada.animacoes ? structuredClone(entrada.animacoes) : null,
      camada: entrada.camada || (tipo === 'tileset' ? 'terreno_base' : 'objetos_altos'),
      tags: Array.isArray(entrada.tags) ? [...entrada.tags] : [],
      carregamento: entrada.carregamento || 'sob_demanda',
      statusArte: entrada.statusArte || STATUS_ARTE.PENDENTE,
      revisaoManual: Boolean(entrada.revisaoManual),
      notasRevisao: entrada.notasRevisao || '',
      qc: entrada.qc ? structuredClone(entrada.qc) : null,
      auditoria: entrada.auditoria ? structuredClone(entrada.auditoria) : null,
      terrenosSuportados: Array.isArray(entrada.terrenosSuportados)
        ? [...entrada.terrenosSuportados]
        : []
    };
  }

  registrar(entrada, tipoPadrao = 'imagem') {
    const normalizado = this.normalizarRegistro(entrada, tipoPadrao);
    if (this.registros.has(normalizado.id)) {
      return { ok: false, duplicado: true, id: normalizado.id, registro: this.registros.get(normalizado.id) };
    }

    this.registros.set(normalizado.id, normalizado);

    if (!this.porCategoria.has(normalizado.categoria)) {
      this.porCategoria.set(normalizado.categoria, new Set());
    }
    this.porCategoria.get(normalizado.categoria).add(normalizado.id);

    if (!this.porBiblioteca.has(normalizado.bibliotecaOrigem)) {
      this.porBiblioteca.set(normalizado.bibliotecaOrigem, new Set());
    }
    this.porBiblioteca.get(normalizado.bibliotecaOrigem).add(normalizado.id);

    for (const bioma of normalizado.biomas) {
      if (!this.porBioma.has(bioma)) {
        this.porBioma.set(bioma, new Set());
      }
      this.porBioma.get(bioma).add(normalizado.id);
    }

    for (const tag of normalizado.tags) {
      if (!this.porTag.has(tag)) {
        this.porTag.set(tag, new Set());
      }
      this.porTag.get(tag).add(normalizado.id);
    }

    return { ok: true, duplicado: false, id: normalizado.id, registro: normalizado };
  }

  carregarManifesto(manifesto) {
    this.limpar();
    if (!manifesto) return { totalRegistrados: 0, duplicados: [] };

    this.versaoSchema = manifesto.versaoSchema || 1;
    this.direcaoArtistica = manifesto.direcao_artistica
      ? structuredClone(manifesto.direcao_artistica)
      : null;
    this.bibliotecasIntegradas = Array.isArray(manifesto.bibliotecasIntegradas)
      ? structuredClone(manifesto.bibliotecasIntegradas)
      : [];

    const duplicados = [];
    const processar = (lista, tipoPadrao) => {
      for (const item of lista || []) {
        const res = this.registrar(item, tipoPadrao);
        if (res.duplicado) duplicados.push(res.id);
      }
    };

    processar(manifesto.tilesets, 'tileset');
    processar(manifesto.spritesheets, 'spritesheet');
    processar(manifesto.imagens, 'imagem');
    processar(manifesto.atlas, 'atlas');
    processar(manifesto.catalogo, 'imagem');

    return {
      totalRegistrados: this.registros.size,
      duplicados
    };
  }

  obter(id) {
    const reg = this.registros.get(id);
    return reg ? structuredClone(reg) : null;
  }

  possui(id) {
    return this.registros.has(id);
  }

  listarTodos() {
    return [...this.registros.values()].map((r) => structuredClone(r));
  }

  listarPorCategoria(categoria) {
    const ids = this.porCategoria.get(categoria);
    if (!ids) return [];
    return [...ids].map((id) => structuredClone(this.registros.get(id)));
  }

  listarPorBiblioteca(bibliotecaOrigem = 'lendas-assets-v1') {
    const ids = this.porBiblioteca.get(bibliotecaOrigem);
    if (!ids) return [];
    return [...ids].map((id) => structuredClone(this.registros.get(id)));
  }

  listarPorCategoriaBiblioteca(categoriaBiblioteca, bibliotecaOrigem = null) {
    return this.listarTodos().filter((r) => {
      if (bibliotecaOrigem && r.bibliotecaOrigem !== bibliotecaOrigem) return false;
      return r.categoriaBiblioteca === categoriaBiblioteca;
    });
  }

  listarPorTipoAsset(tipoAsset, bibliotecaOrigem = null) {
    return this.listarTodos().filter((r) => {
      if (bibliotecaOrigem && r.bibliotecaOrigem !== bibliotecaOrigem) return false;
      return r.tipoAsset === tipoAsset;
    });
  }

  listarParaRevisaoManual(bibliotecaOrigem = null) {
    return this.listarTodos().filter((r) => {
      if (!r.revisaoManual) return false;
      if (bibliotecaOrigem && r.bibliotecaOrigem !== bibliotecaOrigem) return false;
      return true;
    });
  }

  listarPorBioma(bioma, incluirGlobais = true) {
    const ids = new Set(this.porBioma.get(bioma) || []);
    if (incluirGlobais && bioma !== 'global') {
      for (const gid of this.porBioma.get('global') || []) {
        ids.add(gid);
      }
    }
    return [...ids].map((id) => structuredClone(this.registros.get(id)));
  }

  listarPorTag(tag) {
    const ids = this.porTag.get(tag);
    if (!ids) return [];
    return [...ids].map((id) => structuredClone(this.registros.get(id)));
  }

  buscar({
    categoria = null,
    categoriaBiblioteca = null,
    subcategoria = null,
    tipoAsset = null,
    bibliotecaOrigem = null,
    bioma = null,
    tags = [],
    tipo = null,
    carregamento = null,
    revisaoManual = null
  } = {}) {
    return this.listarTodos().filter((r) => {
      if (categoria && r.categoria !== categoria) return false;
      if (categoriaBiblioteca && r.categoriaBiblioteca !== categoriaBiblioteca) return false;
      if (subcategoria && r.subcategoria !== subcategoria) return false;
      if (tipoAsset && r.tipoAsset !== tipoAsset) return false;
      if (bibliotecaOrigem && r.bibliotecaOrigem !== bibliotecaOrigem) return false;
      if (tipo && r.tipo !== tipo) return false;
      if (carregamento && r.carregamento !== carregamento) return false;
      if (revisaoManual !== null && r.revisaoManual !== Boolean(revisaoManual)) return false;
      if (bioma && !r.biomas.includes(bioma) && !r.biomas.includes('global')) return false;
      if (tags.length > 0 && !tags.every((t) => r.tags.includes(t))) return false;
      return true;
    });
  }

  obterResumoCategorias() {
    const resumo = {};
    for (const [cat, ids] of this.porCategoria.entries()) {
      resumo[cat] = ids.size;
    }
    return resumo;
  }

  obterResumoPorTipoAsset(bibliotecaOrigem = null) {
    const resumo = {};
    const lista = bibliotecaOrigem ? this.listarPorBiblioteca(bibliotecaOrigem) : this.listarTodos();
    for (const r of lista) {
      const k = r.tipoAsset || 'object';
      resumo[k] = (resumo[k] || 0) + 1;
    }
    return resumo;
  }

  listarPorStatusAuditoria(status, bibliotecaOrigem = null) {
    const lista = bibliotecaOrigem ? this.listarPorBiblioteca(bibliotecaOrigem) : this.listarTodos();
    return lista.filter((r) => r.auditoria?.status === status);
  }

  obterResumoAuditoria(bibliotecaOrigem = 'lendas-assets-v1') {
    const lista = bibliotecaOrigem ? this.listarPorBiblioteca(bibliotecaOrigem) : this.listarTodos();
    const resumo = {
      total: lista.length,
      aprovado: 0,
      corrigido: 0,
      corrigido_com_observacao: 0,
      metadados_corrigidos: 0,
      revisao_pendente: 0,
      nao_auditado: 0
    };
    for (const r of lista) {
      const st = r.auditoria?.status || 'nao_auditado';
      resumo[st] = (resumo[st] || 0) + 1;
    }
    return resumo;
  }
}
