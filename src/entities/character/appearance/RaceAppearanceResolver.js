import racesAppearanceData from '../../../data/character/races/races_appearance.json';
import skinColorsData from '../../../data/character/palettes/skin_colors.json';

/**
 * Resolve características visuais, anatomias, rigs, proporções, cores de pele,
 * cabelos, rostos e variações exclusivas de cada raça a partir dos catálogos JSON.
 */
export class RaceAppearanceResolver {
  constructor(racesCustom = null, skinColorsCustom = null) {
    this.racas = structuredClone(racesCustom || racesAppearanceData.racas || {});
    this.coresPele = new Map(
      (skinColorsCustom || skinColorsData.cores || []).map((c) => [c.id, structuredClone(c)])
    );
  }

  possuiRaca(racaId) {
    return Boolean(this.racas[racaId]);
  }

  obterDefinicaoRacial(racaId) {
    const def = this.racas[racaId] || this.racas.humano;
    return structuredClone(def);
  }

  listarDefinicoesRaciais() {
    return Object.values(this.racas).map((r) => structuredClone(r));
  }

  obterRigIdDaRaca(racaId) {
    return this.obterDefinicaoRacial(racaId).rigId || 'humanoide_padrao';
  }

  listarRigsPermitidosParaRaca(racaId) {
    const def = this.obterDefinicaoRacial(racaId);
    const prim = def.rigId || 'humanoide_padrao';
    const alts = Array.isArray(def.rigsAlternativos) ? def.rigsAlternativos : [];
    return [...new Set([prim, ...alts])];
  }

  obterAnatomiaDaRaca(racaId) {
    return structuredClone(this.obterDefinicaoRacial(racaId).anatomia || { tipo: 'humanoide' });
  }

  obterProporcoesDaRaca(racaId) {
    return structuredClone(
      this.obterDefinicaoRacial(racaId).proporcoes || {
        larguraCorpo: 1,
        alturaCorpo: 1,
        escalaCabeca: 1,
        comprimentoMembros: 1
      }
    );
  }

  listarFormatosCorpoPermitidos(racaId) {
    const def = this.obterDefinicaoRacial(racaId);
    return structuredClone(
      def.anatomia?.formatosCorpoPermitidos || [def.formatoCorpo || 'padrao']
    );
  }

  listarPartesCorporaisAdicionais(racaId) {
    return structuredClone(this.obterDefinicaoRacial(racaId).partesCorporaisAdicionais || []);
  }

  listarCoresPelePermitidas(racaId) {
    const def = this.obterDefinicaoRacial(racaId);
    return (def.coresPelePermitidas || [])
      .map((corId) => this.coresPele.get(corId))
      .filter(Boolean)
      .map((c) => structuredClone(c));
  }

  obterCorPelePorId(corId) {
    const c = this.coresPele.get(corId);
    return c ? structuredClone(c) : null;
  }

  resolverCorPelePorHexOuId(racaId, corPeleIdOuHex) {
    const permitidas = this.listarCoresPelePermitidas(racaId);
    if (!corPeleIdOuHex) {
      return permitidas[0] || { id: 'pele_clara_pessego', nome: 'Clara Pêssego', hex: '#f1c27d', grupo: 'humana' };
    }
    const porId = permitidas.find((c) => c.id === corPeleIdOuHex);
    if (porId) return porId;

    const hexNorm = String(corPeleIdOuHex).toLowerCase();
    const porHex = permitidas.find((c) => c.hex.toLowerCase() === hexNorm);
    return porHex || null;
  }

  listarCabelosPermitidos(racaId) {
    const def = this.obterDefinicaoRacial(racaId);
    return structuredClone(def.cabelosPermitidos || ['cabelo_curto']);
  }

  listarRostosPermitidos(racaId) {
    const def = this.obterDefinicaoRacial(racaId);
    return structuredClone(def.rostosPermitidos || ['rosto_determinado']);
  }

  listarOlhosPermitidos(racaId) {
    const def = this.obterDefinicaoRacial(racaId);
    return structuredClone(def.olhosPermitidos || ['olhos_determinados']);
  }

  listarExpressoesPermitidas(racaId) {
    const def = this.obterDefinicaoRacial(racaId);
    return structuredClone(def.expressoesPermitidas || ['expr_neutra']);
  }

  listarBarbasPermitidas(racaId) {
    const def = this.obterDefinicaoRacial(racaId);
    return structuredClone(def.barbasPermitidas || ['barba_nenhuma']);
  }

  listarMarcasFaciaisPermitidas(racaId) {
    const def = this.obterDefinicaoRacial(racaId);
    return structuredClone(def.marcasFaciaisPermitidas || ['marca_nenhuma']);
  }

  listarVariacoesVisuais(racaId) {
    const def = this.obterDefinicaoRacial(racaId);
    return structuredClone(def.variacoesVisuais || ['padrao']);
  }
}
