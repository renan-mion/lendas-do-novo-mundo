/**
 * Gera missões dinâmicas de patrulha ou coleta vinculadas a regiões e ilhas.
 */
export class QuestGenerator {
  gerarMissaoRegional({ id, titulo, descricao, regiaoId, recompensas }) {
    return {
      id,
      tipo: 'secundaria',
      titulo,
      descricao,
      objetivos: [
        {
          id: `obj_${id}`,
          tipo: 'regiao_visitada',
          alvo: regiaoId,
          descricao: `Explorar ${regiaoId}`
        }
      ],
      recompensas: recompensas || { xp: 60, berries: 900, fama: 10 },
      consequencias: {}
    };
  }
}
