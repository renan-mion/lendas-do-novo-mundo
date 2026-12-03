/**
 * Calcula a recompensa individual de cada integrante do bando considerando
 * nível, soma de atributos/força, habilidades especiais, participação em aventuras,
 * conquistas importantes e ações relevantes, respeitando o teto proporcional ao capitão.
 */
export class CrewBountyCalculator {
  constructor(crewRules) {
    this.crewRules = crewRules;
  }

  calcularRecompensaMembro(membro, contexto = {}) {
    const {
      recompensaCapitao = 0,
      participacoesAventura = 1,
      conquistasImportantes = 0,
      acoesRelevantes = 0
    } = contexto;

    if (recompensaCapitao <= 0) {
      return 0;
    }

    const r = this.crewRules.regras;
    const nivel = membro.nivel || 1;
    const attrs = membro.atributos || {};
    const somaAtributos = Object.values(attrs).reduce((acc, v) => acc + (Number(v) || 10), 0);
    const excessoAtributos = Math.max(0, somaAtributos - 60);
    const qtdHabilidades = Array.isArray(membro.habilidades) ? membro.habilidades.length : 0;

    const bruto =
      nivel * (r.pesoNivel ?? 250000) +
      excessoAtributos * (r.pesoForcaAtributos ?? 45000) +
      qtdHabilidades * (r.pesoHabilidadeEspecial ?? 300000) +
      participacoesAventura * (r.pesoParticipacaoAventura ?? 200000) +
      conquistasImportantes * (r.pesoConquistaImportante ?? 400000) +
      acoesRelevantes * (r.pesoAcaoRelevante ?? 250000);

    const arredondado = Math.max(100000, Math.round(bruto / 100000) * 100000);
    return this.crewRules.aplicarTetoCapitao(arredondado, recompensaCapitao);
  }
}
