/**
 * Catálogo de eventos do sistema de embarcações e combate naval.
 */
export const EVENTOS_NAVIOS = Object.freeze({
  NAVIO_CRIADO: 'navio:criado',
  NAVIO_ATUALIZADO: 'navio:atualizado',
  NAVIO_DANIFICADO: 'navio:danificado',
  NAVIO_REPARADO: 'navio:reparado',
  NAVIO_DESTRUIDO: 'navio:destruido',
  NAVIO_MELHORADO: 'navio:melhorado',

  PATRULHA_GERADA: 'naval:patrulha_gerada',
  JOGADOR_DETECTADO: 'naval:jogador_detectado',
  PERSEGUICAO_INICIADA: 'naval:perseguicao_iniciada',
  JOGADOR_ESCAPOU: 'naval:jogador_escapou',
  ENCONTRO_ESTADO_ALTERADO: 'naval:encontro_estado_alterado',

  COMBATE_NAVAL_INICIADO: 'naval:combate_iniciado',
  COMBATE_NAVAL_TURNO: 'naval:combate_turno',
  COMBATE_NAVAL_ACAO: 'naval:combate_acao',
  COMBATE_NAVAL_ENCERRADO: 'naval:combate_encerrado',
  ABORDAGEM_SOLICITADA: 'naval:abordagem_solicitada'
});
