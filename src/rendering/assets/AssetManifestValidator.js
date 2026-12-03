import { AssetPathResolver } from './AssetPathResolver.js';
import { CATEGORIAS_ASSETS } from './AssetRegistry.js';

const CAMADAS_VALIDAS = new Set([
  'terreno_base',
  'detalhes_terreno',
  'objetos_baixos',
  'entidades',
  'objetos_altos',
  'efeitos',
  'primeiro_plano',
  'completo',
  'ui'
]);

/**
 * Valida o manifesto de assets, dimensões, pontos de ancoragem, colisões,
 * portabilidade de caminhos (Web/Electron/Android) e gera relatório explícito
 * de recursos ausentes ou em estado placeholder.
 */
export class AssetManifestValidator {
  constructor(pathResolver = new AssetPathResolver()) {
    this.pathResolver = pathResolver;
  }

  validarManifesto(manifesto) {
    const erros = [];
    const avisos = [];
    const idsVistos = new Set();

    if (!manifesto || typeof manifesto !== 'object') {
      return {
        valido: false,
        totalEntradas: 0,
        erros: ['Manifesto de assets nulo ou inválido.'],
        avisos
      };
    }

    const listas = [
      { nome: 'tilesets', tipo: 'tileset', itens: manifesto.tilesets || [] },
      { nome: 'spritesheets', tipo: 'spritesheet', itens: manifesto.spritesheets || [] },
      { nome: 'imagens', tipo: 'imagem', itens: manifesto.imagens || [] },
      { nome: 'atlas', tipo: 'atlas', itens: manifesto.atlas || [] },
      { nome: 'catalogo', tipo: 'imagem', itens: manifesto.catalogo || [] }
    ];

    let totalEntradas = 0;

    for (const grupo of listas) {
      for (const item of grupo.itens) {
        totalEntradas += 1;
        const id = item.id || item.chave;
        if (!id) {
          erros.push(`[${grupo.nome}] Entrada sem "id"/"chave".`);
          continue;
        }
        if (idsVistos.has(id)) {
          erros.push(`[${id}] Identificador duplicado no manifesto.`);
        }
        idsVistos.add(id);

        // Validação de caminho multiplataforma
        const checkPath = this.pathResolver.validarCaminhoDeclarado(item.caminho);
        if (!checkPath.valido) {
          for (const prob of checkPath.problemas) {
            erros.push(`[${id}] ${prob}`);
          }
        }

        // Categoria
        const categoria = item.categoria || (grupo.tipo === 'tileset' ? 'tilesets' : null);
        if (categoria && !CATEGORIAS_ASSETS.includes(categoria)) {
          avisos.push(`[${id}] Categoria fora da taxonomia oficial: "${categoria}".`);
        }

        // Dimensões
        const larg = item.dimensoes?.largura ?? item.largura ?? item.larguraTile ?? item.frameWidth;
        const alt = item.dimensoes?.altura ?? item.altura ?? item.alturaTile ?? item.frameHeight;
        if (typeof larg !== 'number' || larg <= 0 || typeof alt !== 'number' || alt <= 0) {
          erros.push(`[${id}] Dimensões inválidas (${larg}x${alt}).`);
        }

        // Origem / Ancoragem
        const anc = item.ancoragem || item.origem;
        if (anc) {
          if (typeof anc.x !== 'number' || anc.x < 0 || anc.x > 1 || typeof anc.y !== 'number' || anc.y < 0 || anc.y > 1) {
            erros.push(`[${id}] Origem/ancoragem fora do intervalo [0..1]: (${anc.x}, ${anc.y}).`);
          }
        }

        // Escala
        if (item.escala !== undefined && (typeof item.escala !== 'number' || item.escala <= 0)) {
          erros.push(`[${id}] Escala inválida: ${item.escala}.`);
        }

        // Metadados estendidos da biblioteca de sprites (Etapa 22.2)
        if (
          item.tipoAsset !== undefined &&
          !['tile_repeatable', 'tile_transition', 'object', 'tileset'].includes(item.tipoAsset)
        ) {
          erros.push(`[${id}] tipoAsset inválido: "${item.tipoAsset}".`);
        }
        if (item.padding !== undefined && (typeof item.padding !== 'number' || item.padding < 0)) {
          erros.push(`[${id}] padding inválido: ${item.padding}.`);
        }
        if (item.sourceBboxInAtlas) {
          const b = item.sourceBboxInAtlas;
          if (
            typeof b.x0 !== 'number' ||
            typeof b.y0 !== 'number' ||
            typeof b.x1 !== 'number' ||
            typeof b.y1 !== 'number' ||
            b.x1 <= b.x0 ||
            b.y1 <= b.y0
          ) {
            erros.push(`[${id}] sourceBboxInAtlas inválido.`);
          }
        }
        if (item.revisaoManual && !String(item.notasRevisao || '').trim()) {
          avisos.push(`[${id}] marcado para revisão manual sem notasRevisao.`);
        }

        // Camada
        if (item.camada && !CAMADAS_VALIDAS.has(item.camada)) {
          avisos.push(`[${id}] Camada de renderização não padronizada: "${item.camada}".`);
        }

        // Variações
        if (Array.isArray(item.variacoes)) {
          for (const v of item.variacoes) {
            if (v.caminho) {
              const vPath = this.pathResolver.validarCaminhoDeclarado(v.caminho);
              if (!vPath.valido) {
                erros.push(`[${id}:variacao:${v.id || '?'}] ${vPath.problemas.join(' ')}`);
              }
            }
          }
        }
      }
    }

    return {
      valido: erros.length === 0,
      totalEntradas,
      erros,
      avisos
    };
  }

  /**
   * Audita a existência física dos arquivos declarados usando uma função verificadora
   * injetável (ex.: fs.existsSync em testes/CI ou fetch HEAD em dev).
   */
  auditarArquivosDeclarados(registry, existeArquivoFn) {
    const presentes = [];
    const ausentes = [];

    for (const reg of registry.listarTodos()) {
      const caminhoFisico = this.pathResolver.resolverCaminhoFisicoPublic(reg.caminho);
      const existe = Boolean(existeArquivoFn(caminhoFisico, reg));
      if (existe) {
        presentes.push({ id: reg.id, categoria: reg.categoria, caminho: reg.caminho, caminhoFisico });
      } else {
        ausentes.push({
          id: reg.id,
          categoria: reg.categoria,
          bioma: reg.bioma,
          caminho: reg.caminho,
          caminhoFisico,
          statusArte: reg.statusArte
        });
      }
    }

    return {
      totalDeclarados: presentes.length + ausentes.length,
      totalPresentes: presentes.length,
      totalAusentes: ausentes.length,
      percentualPronto:
        presentes.length + ausentes.length > 0
          ? Number(((presentes.length / (presentes.length + ausentes.length)) * 100).toFixed(1))
          : 0,
      presentes,
      ausentes
    };
  }

  /**
   * Validação reproduzível completa (Etapa 22.3):
   * - Arquivos inexistentes referenciados pelo manifesto (filtráveis por statusArte='definitivo')
   * - Arquivos físicos em public/assets/ sem registro no manifesto
   * - Caminhos duplicados no manifesto
   * - Extensões incorretas, dimensões inválidas e caminhos inconsistentes
   */
  auditarIntegridadeCompleta(registry, { existeArquivoFn, listarArquivosPublicFn } = {}) {
    const todos = registry.listarTodos();
    const caminhosRegistrados = new Map();
    const caminhosDuplicados = [];
    const caminhosInconsistentes = [];
    const extensoesIncorretas = [];
    const dimensoesInvalidas = [];
    const arquivosDefinitivosAusentes = [];
    const arquivosPendentesAusentes = [];

    for (const reg of todos) {
      const checkPath = this.pathResolver.validarCaminhoDeclarado(reg.caminho);
      if (!checkPath.valido) {
        caminhosInconsistentes.push({ id: reg.id, caminho: reg.caminho, problemas: checkPath.problemas });
      }
      if (!/\.(png|webp|json)$/i.test(reg.caminho || '')) {
        extensoesIncorretas.push({ id: reg.id, caminho: reg.caminho });
      }
      if (
        typeof reg.dimensoes?.largura !== 'number' ||
        reg.dimensoes.largura <= 0 ||
        typeof reg.dimensoes?.altura !== 'number' ||
        reg.dimensoes.altura <= 0
      ) {
        dimensoesInvalidas.push({ id: reg.id, dimensoes: reg.dimensoes });
      }

      if (caminhosRegistrados.has(reg.caminho)) {
        caminhosDuplicados.push({
          caminho: reg.caminho,
          ids: [caminhosRegistrados.get(reg.caminho), reg.id]
        });
      } else {
        caminhosRegistrados.set(reg.caminho, reg.id);
      }

      if (typeof existeArquivoFn === 'function') {
        const fisico = this.pathResolver.resolverCaminhoFisicoPublic(reg.caminho);
        if (!existeArquivoFn(fisico, reg)) {
          if (reg.statusArte === 'definitivo') {
            arquivosDefinitivosAusentes.push({ id: reg.id, caminho: reg.caminho, caminhoFisico: fisico });
          } else {
            arquivosPendentesAusentes.push({ id: reg.id, caminho: reg.caminho, statusArte: reg.statusArte });
          }
        }
      }
    }

    const arquivosNaoRegistrados = [];
    if (typeof listarArquivosPublicFn === 'function') {
      const fisicos = listarArquivosPublicFn();
      for (const caminhoRelPublic of fisicos) {
        const norm = this.pathResolver.normalizarCaminho(caminhoRelPublic);
        // Sprites modulares de personagens (Etapa 24+) possuem manifestos e validadores dedicados
        if (norm.startsWith('assets/sprites/characters/')) {
          continue;
        }
        if (!caminhosRegistrados.has(norm)) {
          arquivosNaoRegistrados.push(norm);
        }
      }
    }

    const integro =
      caminhosDuplicados.length === 0 &&
      caminhosInconsistentes.length === 0 &&
      extensoesIncorretas.length === 0 &&
      dimensoesInvalidas.length === 0 &&
      arquivosDefinitivosAusentes.length === 0 &&
      arquivosNaoRegistrados.length === 0;

    return {
      integro,
      totalRegistrados: todos.length,
      caminhosDuplicados,
      caminhosInconsistentes,
      extensoesIncorretas,
      dimensoesInvalidas,
      arquivosDefinitivosAusentes,
      arquivosPendentesAusentes,
      arquivosNaoRegistrados
    };
  }
}
