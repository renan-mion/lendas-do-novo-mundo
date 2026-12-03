/**
 * Decide a reação do animal ao ser rastreado/abordado na caça:
 * - fugir (animais ariscos quando o caçador não é furtivo o suficiente)
 * - atacar (animais agressivos/territoriais engajam o TacticalCombatEngine)
 * - abate_furtivo (caça rápida bem-sucedida para animais de menor dificuldade)
 */
export class HuntingEncounterResolver {
  resolverAbordagem(jogador, animal, opcoes = {}) {
    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const des = jogador?.atributos?.destreza ?? 10;
    const forca = jogador?.atributos?.forca ?? 10;
    const bonusFurtividade = Math.max(0, (des - 10) * 0.03);

    // Se o jogador forçar combate direto ou o animal for altamente agressivo
    if (opcoes.iniciarCombateDireto || rng() < (animal.agressividade ?? 0.3)) {
      return {
        desfecho: 'combate',
        unidadeInimiga: this.construirUnidadeCombate(animal),
        mensagem: `🐗 ${animal.nome} partiu para o ataque! Prepare-se para o combate!`
      };
    }

    const chanceFugaEfetiva = Math.max(0.05, (animal.chanceFuga ?? 0.3) - bonusFurtividade);
    if (rng() < chanceFugaEfetiva) {
      return {
        desfecho: 'fugiu',
        mensagem: `🦌 ${animal.nome} percebeu sua aproximação e fugiu mata adentro!`
      };
    }

    const poderCaca = (forca + des) / 2;
    const limiarAbate = 10 + (animal.dificuldadeCaca || 1) * 2;
    if (poderCaca >= limiarAbate || opcoes.garantirAbate) {
      return {
        desfecho: 'abatido',
        mensagem: `🏹 Caçada precisa! Você abateu ${animal.nome} rapidamente.`
      };
    }

    return {
      desfecho: 'combate',
      unidadeInimiga: this.construirUnidadeCombate(animal),
      mensagem: `⚔️ ${animal.nome} resistiu ao cerco e iniciou combate!`
    };
  }

  construirUnidadeCombate(animal) {
    return {
      id: `caca_${animal.animalId || animal.id}`,
      animalId: animal.animalId || animal.id,
      nome: animal.nome,
      lado: 'inimigo',
      nivel: animal.nivel || 1,
      x: 7,
      y: 5,
      hpAtual: animal.hpMax || 18,
      hpMax: animal.hpMax || 18,
      defesa: animal.defesa || 10,
      movimentoMax: animal.movimentoMax || 5,
      movimentoRestante: animal.movimentoMax || 5,
      acaoDisponivel: true,
      usuarioAkuma: false,
      danoBase: animal.danoBase || 4,
      aparencia: {
        corPele: animal.aparencia?.corCorpo || '#78350f',
        corCabelo: animal.aparencia?.corDetalhe || '#451a03',
        corRoupa: animal.aparencia?.corCorpo || '#78350f',
        corCalca: animal.aparencia?.corDetalhe || '#451a03',
        acessorio: ''
      },
      racaId: 'mink',
      modoZoan: false,
      status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
    };
  }
}
