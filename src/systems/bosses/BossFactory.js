import { TIPOS_REACAO_ESPECIAL } from '../combat/SpecialReactionsManager.js';

/**
 * Constrói entidades de combatente prontas para o TacticalCombatEngine
 * a partir da definição do mini chefe ou do chefe principal + suportes ativos,
 * incluindo Reações Especiais de Chefe (Capítulo 9 do Expanded Handbook).
 */
export class BossFactory {
  constructor(difficultyResolver, supportResolver) {
    this.difficultyResolver = difficultyResolver;
    this.supportResolver = supportResolver;
  }

  criarCombatenteMiniChefe(miniChefe, definicaoIlha) {
    const status = this.difficultyResolver.resolverStatusChefe(miniChefe, definicaoIlha);
    return {
      id: miniChefe.id,
      nome: miniChefe.nome,
      lado: 'inimigo',
      papelChefe: 'mini_chefe',
      ilhaId: definicaoIlha.id,
      regiaoId: miniChefe.regiaoId,
      nivel: status.nivel,
      x: 7,
      y: 5,
      hpAtual: status.hpMax,
      hpMax: status.hpMax,
      defesa: status.defesa,
      movimentoMax: miniChefe.movimento || 5,
      movimentoRestante: miniChefe.movimento || 5,
      acaoDisponivel: true,
      usuarioAkuma: Boolean(miniChefe.usuarioAkuma),
      danoBase: status.danoBase,
      habilidades: structuredClone(miniChefe.habilidades || []),
      reacoesEspeciaisChefe: structuredClone(
        miniChefe.reacoesEspeciaisChefe || {
          porRodada: 1,
          usosPorTipo: 2,
          chanceAtivacao: 0.4,
          tipos: [TIPOS_REACAO_ESPECIAL.APARAR_GOLPE, TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE]
        }
      ),
      aparencia: structuredClone(miniChefe.aparencia || {}),
      racaId: 'humano',
      modoZoan: false,
      status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
    };
  }

  criarEncontroChefePrincipal(definicaoIlha, miniChefesDaIlha, bossStateManager) {
    const chefe = definicaoIlha.chefePrincipal;
    const status = this.difficultyResolver.resolverStatusChefe(chefe, definicaoIlha);
    const suportes = this.supportResolver.resolverSuportesAtivos(miniChefesDaIlha, bossStateManager);

    const hpFinal = status.hpMax + suportes.bonusAtributos.hpMax;
    const danoFinal = status.danoBase + suportes.bonusAtributos.danoBase;
    const defesaFinal = status.defesa + suportes.bonusAtributos.defesa;

    const comandante = {
      id: chefe.id,
      nome: chefe.nome,
      lado: 'inimigo',
      papelChefe: 'chefe_principal',
      ilhaId: definicaoIlha.id,
      nivel: status.nivel,
      x: 7,
      y: 4,
      hpAtual: hpFinal,
      hpMax: hpFinal,
      defesa: defesaFinal,
      movimentoMax: chefe.movimento || 5,
      movimentoRestante: chefe.movimento || 5,
      acaoDisponivel: true,
      usuarioAkuma: Boolean(chefe.usuarioAkuma),
      danoBase: danoFinal,
      recuperacaoPorTurno: suportes.recuperacaoPorTurno,
      habilidades: [
        ...structuredClone(chefe.habilidades || []),
        ...suportes.habilidadesExtras
      ],
      reacoesEspeciaisChefe: structuredClone(
        chefe.reacoesEspeciaisChefe || {
          porRodada: 2,
          usosPorTipo: 3,
          chanceAtivacao: 0.5,
          tipos: [
            TIPOS_REACAO_ESPECIAL.APARAR_GOLPE,
            TIPOS_REACAO_ESPECIAL.PASSO_RELAMPAGO,
            TIPOS_REACAO_ESPECIAL.CONTRA_ATAQUE
          ]
        }
      ),
      aparencia: structuredClone(chefe.aparencia || {}),
      racaId: 'humano',
      modoZoan: false,
      status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
    };

    const unidades = [comandante];
    suportes.reforcosUnidades.forEach((ref, idx) => {
      unidades.push({
        id: ref.id,
        nome: ref.nome,
        lado: 'inimigo',
        papelChefe: 'reforco_mini_chefe',
        x: 7,
        y: Math.min(8, 6 + idx),
        hpAtual: ref.hpMax || 18,
        hpMax: ref.hpMax || 18,
        defesa: ref.defesa || 10,
        movimentoMax: 5,
        movimentoRestante: 5,
        acaoDisponivel: true,
        usuarioAkuma: false,
        danoBase: ref.danoBase || 5,
        aparencia: structuredClone(chefe.aparencia || {}),
        racaId: 'humano',
        modoZoan: false,
        status: { esquivaGarantida: false, armamentoAtivo: false, atordoado: false }
      });
    });

    return {
      unidades,
      suportesAtivos: suportes
    };
  }
}
