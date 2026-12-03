/**
 * Valida requisitos de desbloqueio, disponibilidade e uso em combate de Haki.
 * Não altera estado diretamente.
 */
export class HakiValidator {
  constructor(registry) {
    this.registry = registry;
  }

  possuiHaki(jogador, hakiId = null) {
    const lista = jogador?.haki || [];
    return hakiId ? lista.some((h) => h.id === hakiId) : lista.length > 0;
  }

  obterHakiJogador(jogador, hakiId) {
    return (jogador?.haki || []).find((h) => h.id === hakiId) || null;
  }

  validarDesbloqueio(jogador, hakiId, contexto = {}) {
    if (!jogador) return { ok: false, motivo: 'Jogador inválido.' };
    const def = this.registry.obterTipo(hakiId);
    if (!def) return { ok: false, motivo: 'Tipo de Haki desconhecido.' };

    if (this.possuiHaki(jogador, hakiId)) {
      return { ok: false, motivo: `${def.nome} já foi despertado.` };
    }

    if (def.tipoAdquisicao === 'treinamento' && !contexto.viaTreinamento) {
      return {
        ok: false,
        motivo: `${def.nome} deve ser aprendido por meio de treinamento dedicado, não apenas subindo de nível.`
      };
    }

    if (def.tipoAdquisicao === 'despertar_raro' && !contexto.viaDespertarRei) {
      return {
        ok: false,
        motivo: `${def.nome} só pode ser despertado através de seu evento raro de despertar.`
      };
    }

    const nivelMin = def.nivelMinimoDesbloqueio || 1;
    if (!contexto.ignorarRequisitosNivel && (jogador.nivel || 1) < nivelMin) {
      return { ok: false, motivo: `${def.nome} exige Nível ${nivelMin}.` };
    }

    return { ok: true, motivo: null };
  }

  validarUsoHabilidade(usuario, habilidade) {
    if (!usuario || !habilidade) {
      return { ok: false, motivo: 'Usuário ou habilidade inválidos.' };
    }

    const hakiId = habilidade.requisitos?.hakiId || habilidade.id;
    const instancia = this.obterHakiJogador(usuario, hakiId);
    if (!instancia) {
      return { ok: false, motivo: 'Você ainda não despertou este tipo de Haki.' };
    }

    const domMin = habilidade.requisitos?.nivelDominioMinimo || 1;
    if ((instancia.nivelDominio || 1) < domMin) {
      return {
        ok: false,
        motivo: `${habilidade.nome} exige Domínio Nível ${domMin} de ${instancia.nome}.`
      };
    }

    const custo = habilidade.custo_energia ?? 0;
    if ((usuario.energiaAtual ?? 0) < custo) {
      return {
        ok: false,
        motivo: `Energia insuficiente para ${habilidade.nome} (requer ${custo}).`
      };
    }

    return { ok: true, motivo: null };
  }
}
