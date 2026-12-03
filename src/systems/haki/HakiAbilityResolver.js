import { EVENTOS_HAKI } from './HakiEvents.js';

/**
 * Integra os tipos de Haki às habilidades desbloqueáveis e define
 * explicitamente como cada habilidade interage (ou permanece independente) de Akuma no Mi.
 */
export class HakiAbilityResolver {
  constructor(registry, validator, abilityManager = null, bus = null) {
    this.registry = registry;
    this.validator = validator;
    this.abilityManager = abilityManager;
    this.bus = bus;

    if (this.abilityManager?.registry) {
      this.sincronizarCatalogoNoAbilityRegistry();
    }
  }

  sincronizarCatalogoNoAbilityRegistry() {
    if (!this.abilityManager?.registry) return;
    for (const hab of this.registry.listarHabilidades()) {
      this.abilityManager.registry.registrar(hab);
    }
  }

  desbloquearHabilidadesDisponiveis(jogador) {
    if (!jogador) return [];
    if (!Array.isArray(jogador.habilidades)) jogador.habilidades = [];

    const desbloqueadasAgora = [];
    for (const def of this.registry.listarHabilidades()) {
      const hakiId = def.requisitos?.hakiId;
      const instanciaHaki = (jogador.haki || []).find((h) => h.id === hakiId);
      if (!instanciaHaki) continue;

      const domMin = def.requisitos?.nivelDominioMinimo || 1;
      const nivelMin = def.requisitos?.nivelMinimo || 1;
      if ((instanciaHaki.nivelDominio || 1) < domMin) continue;
      if ((jogador.nivel || 1) < nivelMin) continue;
      if (jogador.habilidades.some((h) => h.id === def.id)) continue;

      const { requisitos, ...dadosLimpos } = def;
      const habFicha = structuredClone(dadosLimpos);
      jogador.habilidades.push(habFicha);
      desbloqueadasAgora.push(habFicha);

      this.bus?.emit(EVENTOS_HAKI.HAKI_HABILIDADE_DESBLOQUEADA, {
        habilidadeId: habFicha.id,
        nome: habFicha.nome,
        hakiId
      });
    }

    return desbloqueadasAgora;
  }

  listarHabilidadesDoJogador(jogador, hakiId = null) {
    return (jogador?.habilidades || []).filter((h) => {
      if (h.origem !== 'haki') return false;
      if (!hakiId) return true;
      const def = this.registry.obterHabilidade(h.id);
      return def?.requisitos?.hakiId === hakiId;
    });
  }

  resolverInteracaoComFruta(habilidade, usuario, alvo = null) {
    const def = this.registry.obterHabilidade(habilidade?.id) || habilidade;
    const regraFruta = def?.interacaoAkumaNoMi || { compativelComFruta: true };
    const alvoEhLogia =
      alvo?.usuarioAkuma &&
      (alvo?.akumaNoMi?.categoria === 'Logia' || alvo?.categoriaFruta === 'Logia');

    const anulaLogia = Boolean(regraFruta.anulaLogia);
    let bonusSinergia = 0;

    if (
      def?.id === 'haoshoku_choque_supremo' &&
      (usuario?.status?.armamentoAtivo || (usuario?.haki || []).some((h) => h.id === 'haki_armamento')) &&
      alvo?.usuarioAkuma
    ) {
      bonusSinergia = 6;
    }

    return {
      compativelComUsuarioFruta: Boolean(regraFruta.compativelComFruta ?? true),
      anulaIntangibilidadeLogia: anulaLogia,
      atingeAlvoLogia: !alvoEhLogia || anulaLogia,
      bonusSinergia,
      descricaoRegra: regraFruta.regra || 'Sistema independente de Akuma no Mi.'
    };
  }
}
