/**
 * Gera instâncias de animais compatíveis com a ilha/bioma atual.
 */
export class AnimalSpawnResolver {
  constructor(animalRegistry) {
    this.animalRegistry = animalRegistry;
    this.contador = 0;
  }

  gerarAnimaisParaIlha(ilhaId, bioma = 'tropical') {
    const porIlha = this.animalRegistry.listarPorHabitat(ilhaId);
    const lista = porIlha.length > 0 ? porIlha : this.animalRegistry.listarPorHabitat(bioma);

    return lista.map((def, idx) => {
      this.contador += 1;
      return {
        instanciaId: `${def.id}_${this.contador}`,
        animalId: def.id,
        nome: def.nome,
        ilhaId,
        nivel: def.nivel,
        comportamento: def.comportamento,
        agressividade: def.agressividade,
        chanceFuga: def.chanceFuga,
        dificuldadeCaca: def.dificuldadeCaca,
        hpMax: def.hpMax,
        defesa: def.defesa,
        danoBase: def.danoBase,
        movimentoMax: def.movimentoMax,
        xp: def.xp,
        aparencia: structuredClone(def.aparencia),
        recursosObtidos: structuredClone(def.recursosObtidos),
        abatido: false,
        fugiu: false,
        ordem: idx
      };
    });
  }
}
