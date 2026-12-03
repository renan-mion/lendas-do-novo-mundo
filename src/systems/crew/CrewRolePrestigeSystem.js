import crewRolesData from '../../data/crew/crew_roles.json';

/**
 * Gerencia os 12 Papéis de Tripulação (Crew Roles) e o sistema de Prestígio Pirata
 * (Pirate Prestige Score — Tiers 1, 2 e 3) do Dungeons & Devil Fruits: Expanded Handbook.
 */
export class CrewRolePrestigeSystem {
  constructor(dadosCustom = null) {
    const fonte = dadosCustom || crewRolesData;
    this.roles = structuredClone(fonte.roles || []);
    this.aliasesLegados = structuredClone(fonte.aliasesLegados || {});
  }

  listarPapeis() {
    return structuredClone(this.roles);
  }

  normalizarPapelId(funcaoOuRoleId) {
    if (!funcaoOuRoleId) return null;
    const chave = String(funcaoOuRoleId).toLowerCase().trim();
    if (this.roles.some((r) => r.id === chave)) return chave;
    return this.aliasesLegados[chave] || null;
  }

  obterPapel(funcaoOuRoleId) {
    const id = this.normalizarPapelId(funcaoOuRoleId);
    if (!id) return null;
    const found = this.roles.find((r) => r.id === id);
    return found ? structuredClone(found) : null;
  }

  calcularPrestigioPirata(contexto = {}) {
    const nivel = Math.max(1, Number(contexto.nivelJogador || contexto.jogador?.nivel || 1));
    const fama = Math.max(0, Number(contexto.fama || contexto.reputacao?.fama || 0));
    const recompensa = Math.max(
      0,
      Number(contexto.recompensaBerries || contexto.reputacao?.recompensaBerries || 0)
    );
    const ilhasDescobertas = Math.max(0, Number(contexto.ilhasDescobertas || 0));
    const bonusPrestigioFrota = Math.max(0, Number(contexto.bonusPrestigioFrota || 0));
    const lealdadeMedia =
      typeof contexto.lealdadeMedia === 'number' ? contexto.lealdadeMedia : 70;

    let score = 1;
    if (nivel >= 3) score += 1;
    if (nivel >= 6) score += 1;
    if (nivel >= 10) score += 1;
    if (fama >= 30 || recompensa >= 15000000) score += 1;
    if (fama >= 80 || recompensa >= 50000000) score += 1;
    if (fama >= 160 || recompensa >= 150000000) score += 1;
    if (ilhasDescobertas >= 4) score += 1;
    if (lealdadeMedia >= 80) score += 1;
    score += Math.min(2, Math.floor(bonusPrestigioFrota / 2));

    const finalScore = Math.max(1, Math.min(10, score));
    const tierAtual = finalScore >= 5 ? 3 : finalScore >= 3 ? 2 : 1;
    const titulo =
      finalScore >= 8
        ? 'Imperador em Ascensão'
        : finalScore >= 5
        ? 'Supernova Lendário'
        : finalScore >= 3
        ? 'Capitão Renomado'
        : 'Bando Novato';

    return {
      score: finalScore,
      tierAtual,
      titulo
    };
  }

  obterTiersDesbloqueados(roleId, prestigioScore = 1) {
    const papel = this.obterPapel(roleId);
    if (!papel) return [];
    return papel.tiers.filter((t) => prestigioScore >= t.prestigioMinimo);
  }

  agregarModificadoresPapeis(membros = [], papelCapitaoId = 'captain', prestigioScore = 1) {
    const papeisAtivosIds = new Set();
    const capNorm = this.normalizarPapelId(papelCapitaoId) || 'captain';
    papeisAtivosIds.add(capNorm);

    for (const m of membros) {
      if (m.amotinado) continue;
      const roleId = this.normalizarPapelId(m.papelOficialId || m.funcao);
      if (roleId) papeisAtivosIds.add(roleId);
    }

    const mods = {
      papeisAtivos: [...papeisAtivosIds],
      habilidadesDesbloqueadas: [],
      bonusDanoNaval: 0,
      bonusAcertoNaval: 0,
      bonusEvasaoNaval: 0,
      bonusFugaNaval: 0,
      bonusVelocidadeNavio: 0,
      reparoCascoTurno: 0,
      reparoCascoViagem: 0,
      bonusVinculoKlabautermann: 0,
      reducaoConsumoSuprimentos: 0,
      recuperacaoHpViagem: 0,
      bonusCuraSurto: 0,
      bonusMoralDiario: 0,
      bonusLealdadePagamento: 0,
      reducaoRiscoMotim: 0,
      bonusRaioDeteccao: 0,
      reducaoEstabilizacaoLogPose: 0,
      descontoSalarios: 0,
      descontoLojas: 0,
      bonusCapacidadeFrota: 0,
      multiplicadorBerries: 1,
      multiplicadorXp: 1,
      multiplicadorCuraComida: 1
    };

    for (const roleId of papeisAtivosIds) {
      const papel = this.obterPapel(roleId);
      if (!papel) continue;
      const tiers = this.obterTiersDesbloqueados(roleId, prestigioScore);
      for (const t of tiers) {
        mods.habilidadesDesbloqueadas.push({
          roleId,
          roleNome: papel.nome,
          icone: papel.icone,
          tier: t.tier,
          nome: t.nome,
          descricao: t.descricao
        });
        const m = t.modificadores || {};
        mods.bonusDanoNaval += m.bonusDanoNaval || 0;
        mods.bonusAcertoNaval += m.bonusAcertoNaval || 0;
        mods.bonusEvasaoNaval += m.bonusEvasaoNaval || 0;
        mods.bonusFugaNaval += m.bonusFugaNaval || 0;
        mods.bonusVelocidadeNavio += m.bonusVelocidadeNavio || 0;
        mods.reparoCascoTurno += m.reparoCascoTurno || 0;
        mods.reparoCascoViagem += m.reparoCascoViagem || 0;
        mods.bonusVinculoKlabautermann += m.bonusVinculoKlabautermann || 0;
        mods.reducaoConsumoSuprimentos += m.reducaoConsumoSuprimentos || 0;
        mods.recuperacaoHpViagem += m.recuperacaoHpViagem || 0;
        mods.bonusCuraSurto += m.bonusCuraSurto || 0;
        mods.bonusMoralDiario += m.bonusMoralDiario || 0;
        mods.bonusLealdadePagamento += m.bonusLealdadePagamento || 0;
        mods.reducaoRiscoMotim += m.reducaoRiscoMotim || 0;
        mods.bonusRaioDeteccao += m.bonusRaioDeteccao || 0;
        mods.reducaoEstabilizacaoLogPose += m.reducaoEstabilizacaoLogPose || 0;
        mods.descontoSalarios += m.descontoSalarios || 0;
        mods.descontoLojas += m.descontoLojas || 0;
        mods.bonusCapacidadeFrota += m.bonusCapacidadeFrota || 0;
        if (m.multiplicadorBerries) mods.multiplicadorBerries *= m.multiplicadorBerries;
        if (m.multiplicadorXp) mods.multiplicadorXp *= m.multiplicadorXp;
        if (m.multiplicadorCuraComida) mods.multiplicadorCuraComida *= m.multiplicadorCuraComida;
      }
    }

    mods.descontoSalarios = Math.min(0.5, mods.descontoSalarios);
    mods.descontoLojas = Math.min(0.35, mods.descontoLojas);
    mods.reducaoRiscoMotim = Math.min(0.6, mods.reducaoRiscoMotim);
    mods.bonusEvasaoNaval = Math.min(0.45, mods.bonusEvasaoNaval);
    return mods;
  }
}
