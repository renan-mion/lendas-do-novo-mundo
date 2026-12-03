/**
 * Valida se o usuário possui a Akuma no Mi necessária, energia suficiente
 * e recarga (cooldown) zerada antes de executar uma técnica.
 */
export class FruitAbilityValidator {
  constructor(abilityRegistry) {
    this.abilityRegistry = abilityRegistry;
  }

  validarUso(usuario, habilidadeId, recargasAtivas = {}) {
    const hab = this.abilityRegistry.obter(habilidadeId);
    if (!hab) {
      return { ok: false, motivo: `Técnica de Akuma no Mi desconhecida: "${habilidadeId}".` };
    }
    if (!usuario?.akumaNoMi || usuario.akumaNoMi.id !== hab.frutaId) {
      return { ok: false, motivo: `${usuario?.nome || 'Usuário'} não possui o poder da ${hab.frutaNome}.` };
    }
    const turnosRestantes = recargasAtivas[habilidadeId] || 0;
    if (turnosRestantes > 0) {
      return { ok: false, motivo: `${hab.nome} em recarga (${turnosRestantes} turno(s)).` };
    }
    const custo = hab.custo_energia || 15;
    if ((usuario.energiaAtual || 0) < custo) {
      return { ok: false, motivo: `Energia insuficiente para ${hab.nome} (requer ${custo}).` };
    }
    return { ok: true, habilidade: hab };
  }
}
