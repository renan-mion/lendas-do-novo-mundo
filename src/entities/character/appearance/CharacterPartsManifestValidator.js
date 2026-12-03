import partsManifestData from '../../../data/character/character_parts_manifest.json';
import {
  DIRECOES_PERSONAGEM,
  ESTADOS_ANIMACAO_PERSONAGEM,
  FORMATOS_CORPO_PERMITIDOS,
  STATUS_DISPONIBILIDADE_ASSET
} from './CharacterAppearanceContract.js';

const STATUS_VALIDOS = new Set(Object.values(STATUS_DISPONIBILIDADE_ASSET));

/**
 * Gerencia consulta e validação estrutural de `character_parts_manifest.json`.
 * Diferencia estritamente assets `planejado`, `disponivel` e `ausente`,
 * garantindo que peças ainda não produzidas nunca quebrem o carregamento do jogo.
 */
export class CharacterPartsManifestValidator {
  constructor(manifestoCustom = null) {
    this.manifesto = structuredClone(manifestoCustom || partsManifestData);
    this.indicePorId = new Map();
    for (const p of this.manifesto.pecas || []) {
      if (p?.id) this.indicePorId.set(p.id, p);
    }
  }

  obterPeca(id) {
    const p = this.indicePorId.get(id);
    return p ? structuredClone(p) : null;
  }

  listarTodas() {
    return (this.manifesto.pecas || []).map((p) => structuredClone(p));
  }

  listarPorCategoria(categoria) {
    return this.listarTodas().filter((p) => p.categoria === categoria);
  }

  listarPorStatus(status) {
    return this.listarTodas().filter((p) => p.statusDisponibilidade === status);
  }

  listarCompativeis({
    categoria = null,
    racaId = null,
    rigId = null,
    formatoCorpo = null,
    apenasDisponiveis = false
  } = {}) {
    return this.listarTodas().filter((p) => {
      if (categoria && p.categoria !== categoria) return false;
      if (apenasDisponiveis && p.statusDisponibilidade !== STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL) {
        return false;
      }
      if (racaId && !(p.racasCompativeis || ['*']).includes('*') && !p.racasCompativeis.includes(racaId)) {
        return false;
      }
      if (rigId && !(p.rigsCompativeis || ['*']).includes('*') && !p.rigsCompativeis.includes(rigId)) {
        return false;
      }
      if (
        formatoCorpo &&
        !(p.formatosCorpoCompativeis || ['*']).includes('*') &&
        !p.formatosCorpoCompativeis.includes(formatoCorpo)
      ) {
        return false;
      }
      return true;
    });
  }

  /**
   * Valida integridade completa do manifesto de peças modulares.
   * Quando `verificarExistenciaArquivo` é fornecido (ex.: em testes com fs.existsSync),
   * verifica que peças marcadas `disponivel` existem no disco e que nenhuma peça `planejado`
   * declara caminho ativo obrigatório.
   */
  validarManifesto(manifestoAlvo = this.manifesto, opcoes = {}) {
    const erros = [];
    const idsVistos = new Set();
    const pecas = manifestoAlvo?.pecas;

    if (!Array.isArray(pecas) || pecas.length === 0) {
      return {
        valido: false,
        totalPecas: 0,
        contagemPorStatus: { planejado: 0, disponivel: 0, ausente: 0 },
        erros: ['Manifesto de peças modulares vazio ou inválido.']
      };
    }

    const contagemPorStatus = { planejado: 0, disponivel: 0, ausente: 0 };

    for (const p of pecas) {
      if (!p?.id || typeof p.id !== 'string') {
        erros.push('Entrada sem id válido no manifesto de peças.');
        continue;
      }
      if (idsVistos.has(p.id)) {
        erros.push(`ID duplicado no manifesto de peças: "${p.id}".`);
      }
      idsVistos.add(p.id);

      if (!p.nome || !p.categoria || !p.camada) {
        erros.push(`Peça "${p.id}" deve possuir nome, categoria e camada.`);
      }

      if (!STATUS_VALIDOS.has(p.statusDisponibilidade)) {
        erros.push(`Peça "${p.id}" possui statusDisponibilidade inválido: "${p.statusDisponibilidade}".`);
      } else {
        contagemPorStatus[p.statusDisponibilidade] += 1;
      }

      // Peças planejadas ou ausentes NÃO podem declarar caminho ativo apontando para PNG inexistente
      if (p.statusDisponibilidade === STATUS_DISPONIBILIDADE_ASSET.PLANEJADO && p.caminho !== null) {
        erros.push(`Peça planejada "${p.id}" deve manter caminho: null (use caminhoPrevisto).`);
      }
      if (p.statusDisponibilidade === STATUS_DISPONIBILIDADE_ASSET.DISPONIVEL) {
        if (!p.caminho || typeof p.caminho !== 'string') {
          erros.push(`Peça disponível "${p.id}" deve declarar caminho válido.`);
        } else if (typeof opcoes.verificarExistenciaArquivo === 'function') {
          if (!opcoes.verificarExistenciaArquivo(p.caminho)) {
            erros.push(`Arquivo físico ausente para peça disponível "${p.id}": ${p.caminho}.`);
          }
        }
      }

      if (!p.dimensoes || p.dimensoes.frameWidth <= 0 || p.dimensoes.frameHeight <= 0) {
        erros.push(`Peça "${p.id}" com dimensões inválidas.`);
      }

      for (const dir of p.direcoesDisponiveis || []) {
        if (!DIRECOES_PERSONAGEM.includes(dir)) {
          erros.push(`Peça "${p.id}" declara direção inválida: "${dir}".`);
        }
      }
      for (const anim of p.estadosAnimacaoDisponiveis || []) {
        if (!ESTADOS_ANIMACAO_PERSONAGEM.includes(anim)) {
          erros.push(`Peça "${p.id}" declara estado de animação inválido: "${anim}".`);
        }
      }
      for (const fmt of p.formatosCorpoCompativeis || []) {
        if (fmt !== '*' && !FORMATOS_CORPO_PERMITIDOS.includes(fmt)) {
          erros.push(`Peça "${p.id}" declara formatoCorpo inválido: "${fmt}".`);
        }
      }
    }

    return {
      valido: erros.length === 0,
      totalPecas: pecas.length,
      contagemPorStatus,
      erros
    };
  }
}
