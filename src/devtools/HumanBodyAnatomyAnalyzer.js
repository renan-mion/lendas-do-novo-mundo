import humanBasesManifestData from '../data/character/human_bases_manifest.json';
import partsManifestData from '../data/character/character_parts_manifest.json';
import { CharacterRigResolver } from '../entities/character/appearance/CharacterRigResolver.js';

export const ANCORAS_PROPOSTAS_ROUPAS_ADAPTAVEIS = Object.freeze([
  'pescoco',
  'ombroEsquerdo',
  'ombroDireito',
  'cotoveloEsquerdo',
  'cotoveloDireito',
  'pulsoEsquerdo',
  'pulsoDireito',
  'centroTorax',
  'cintura',
  'quadril',
  'joelhos',
  'tornozelos'
]);

/**
 * Ferramenta de auditoria anatômica e compatibilidade dos corpos humanos extraídos (Etapa 24.9).
 * Isolada do gameplay e da UI de produção.
 */
export class HumanBodyAnatomyAnalyzer {
  constructor(opcoes = {}) {
    this.manifestoCorpos = structuredClone(opcoes.manifestoCorpos || humanBasesManifestData);
    this.manifestoPecas = structuredClone(opcoes.manifestoPecas || partsManifestData);
    this.rigResolver = opcoes.rigResolver || new CharacterRigResolver();
  }

  listarAssets(filtros = {}) {
    let lista = (this.manifestoCorpos.assets || []).map((a) => structuredClone(a));
    if (filtros.genero) lista = lista.filter((a) => a.genero === filtros.genero);
    if (filtros.formatoCorpo) lista = lista.filter((a) => a.formatoCorpo === filtros.formatoCorpo);
    if (filtros.animacao) lista = lista.filter((a) => a.animacao === filtros.animacao);
    if (filtros.direcao) lista = lista.filter((a) => a.direcao === filtros.direcao);
    if (filtros.estadoValidacao) lista = lista.filter((a) => a.estadoValidacao === filtros.estadoValidacao);
    return lista;
  }

  obterComparacaoAnatomica() {
    return structuredClone(this.manifestoCorpos.comparacaoAnatomica || {});
  }

  /**
   * Compara as âncoras existentes no rig `humanoide_padrao` (Etapa 24.1) com as 12 âncoras
   * anatômicas necessárias para roupas adaptáveis, retornando lacunas objetivas.
   */
  auditarLacunasAncoras(rigId = 'humanoide_padrao') {
    const rig = this.rigResolver.obterRig(rigId);
    const existentes = Object.keys(rig?.ancoras || {});
    const equivalencias = {
      pescoco: null,
      ombroEsquerdo: 'ombros',
      ombroDireito: 'ombros',
      cotoveloEsquerdo: 'bracoEsquerdo',
      cotoveloDireito: 'bracoDireito',
      pulsoEsquerdo: 'maoSecundaria',
      pulsoDireito: 'maoPrincipal',
      centroTorax: null,
      cintura: null,
      quadril: 'quadril',
      joelhos: null,
      tornozelos: 'pes'
    };

    const ausentes = [];
    const parciais = [];
    const cobertas = [];

    for (const anc of ANCORAS_PROPOSTAS_ROUPAS_ADAPTAVEIS) {
      if (existentes.includes(anc)) {
        cobertas.push(anc);
      } else if (equivalencias[anc] && existentes.includes(equivalencias[anc])) {
        parciais.push({ ancoraProposta: anc, aproximacaoAtual: equivalencias[anc] });
      } else {
        ausentes.push(anc);
      }
    }

    return {
      rigId,
      ancorasAtuaisRig: existentes,
      cobertasExatas: cobertas,
      cobertasApenasPorAproximacao: parciais,
      ausentesNoRigAtual: ausentes,
      ancorasAtuaisSuficientes: ausentes.length === 0 && parciais.length === 0
    };
  }

  validarIntegridadeManifesto() {
    const erros = [];
    const ids = new Set();
    const hashes = new Set();
    const formatosSistema = new Set(['padrao', 'robusto', 'esguio', 'agil', 'alongado']);
    const estadosValidos = new Set(['aprovado', 'revisao_manual', 'rejeitado']);
    const assets = this.manifestoCorpos.assets || [];

    for (const a of assets) {
      if (!a.id || ids.has(a.id)) {
        erros.push(`ID ausente ou duplicado: "${a.id}".`);
      }
      ids.add(a.id);

      if (!a.sha256) {
        erros.push(`Hash SHA-256 ausente em "${a.id}".`);
      } else if (hashes.has(a.sha256)) {
        erros.push(`Arquivo duplicado (SHA-256) detectado em "${a.id}".`);
      }
      hashes.add(a.sha256);

      if (!estadosValidos.has(a.estadoValidacao)) {
        erros.push(`Estado de validação inválido em "${a.id}": "${a.estadoValidacao}".`);
      }
      if (!a.rigCompativel || !this.rigResolver.possuiRig(a.rigCompativel)) {
        erros.push(`Rig inválido em "${a.id}": "${a.rigCompativel}".`);
      }
      if (!formatosSistema.has(a.formatoSistemaCorrespondente)) {
        erros.push(`formatoSistemaCorrespondente inválido em "${a.id}": "${a.formatoSistemaCorrespondente}".`);
      }
      if (!a.dimensoes || a.dimensoes.largura <= 0 || a.dimensoes.altura <= 0) {
        erros.push(`Dimensões inválidas em "${a.id}".`);
      }
      if (!a.ancorasIdentificadas || !a.ancorasIdentificadas.pes || !a.ancorasIdentificadas.cabeca) {
        erros.push(`Âncoras obrigatórias (cabeca/pes) ausentes em "${a.id}".`);
      }
      if (a.compatibilidadeModular?.disponivelParaJogo === true) {
        erros.push(`Asset "${a.id}" não deveria ser marcado disponivelParaJogo antes da calibração final.`);
      }
    }

    // Verifica compatibilidade estrutural com as peças `body` do manifesto principal
    const bodiesPrincipais = (this.manifestoPecas.pecas || []).filter((p) => p.categoria === 'body');
    const formatosPrincipais = bodiesPrincipais.map((b) => b.id);

    return {
      valido: erros.length === 0,
      totalAssets: assets.length,
      totalModelos: Object.keys(this.manifestoCorpos.comparacaoAnatomica || {}).length,
      bodiesManifestoPrincipal: formatosPrincipais,
      erros
    };
  }
}
