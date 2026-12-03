import hakiTypesData from '../../data/powers/haki/haki_types.json';
import hakiAbilitiesData from '../../data/powers/haki/haki_abilities.json';
import hakiProgressionData from '../../data/powers/haki/haki_progression.json';

/**
 * Registro central dos tipos de Haki (Observação, Armamento, Rei),
 * tabelas de evolução e catálogo de habilidades associadas.
 */
export class HakiRegistry {
  constructor(opcoes = {}) {
    this.tipos = new Map();
    this.habilidades = new Map();
    this.progressao = structuredClone(opcoes.progressao || hakiProgressionData);

    const listaTipos = opcoes.tipos || hakiTypesData;
    const listaHabilidades = opcoes.habilidades || hakiAbilitiesData.habilidades || [];

    listaTipos.forEach((t) => this.registrarTipo(t));
    listaHabilidades.forEach((h) => this.registrarHabilidade(h));
  }

  registrarTipo(definicao) {
    if (!definicao?.id) throw new Error('Definição de Haki sem id.');
    this.tipos.set(definicao.id, structuredClone(definicao));
    return true;
  }

  registrarHabilidade(habilidade) {
    if (!habilidade?.id) throw new Error('Habilidade de Haki sem id.');
    this.habilidades.set(habilidade.id, structuredClone(habilidade));
    return true;
  }

  obterTipo(hakiId) {
    const def = this.tipos.get(hakiId);
    return def ? structuredClone(def) : null;
  }

  listarTipos() {
    return [...this.tipos.values()].map((t) => structuredClone(t));
  }

  obterHabilidade(habilidadeId) {
    const hab = this.habilidades.get(habilidadeId);
    return hab ? structuredClone(hab) : null;
  }

  listarHabilidades(hakiId = null) {
    return [...this.habilidades.values()]
      .filter((h) => !hakiId || h.requisitos?.hakiId === hakiId)
      .map((h) => structuredClone(h));
  }

  obterConfiguracaoNivel(hakiId, nivelDominio = 1) {
    const mapaNiveis = this.progressao?.evolucaoPorTipo?.[hakiId]?.niveis || {};
    const nivelClamped = Math.max(1, Math.min(this.progressao.nivelMaximoDominio || 5, nivelDominio));
    return structuredClone(mapaNiveis[String(nivelClamped)] || {});
  }

  xpNecessarioParaNivel(nivelDominio = 1) {
    return this.progressao?.xpPorNivel?.[String(nivelDominio)] ?? 100;
  }

  obterNivelMaximoDominio() {
    return this.progressao?.nivelMaximoDominio || 5;
  }
}
