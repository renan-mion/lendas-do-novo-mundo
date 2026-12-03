import {
  VERSAO_SCHEMA_SAVE,
  migrarDadosDoSave,
  prepararJogadorParaSalvar
} from '../services/persistence/SaveMigrations.js';

export { VERSAO_SCHEMA_SAVE };

/**
 * Gerencia versões de arquivos de salvamento, validação de integridade (checksum),
 * detecção de dados corrompidos e migração entre versões antigas e atuais.
 */
export class SaveVersionManager {
  constructor() {
    this.versaoAtual = VERSAO_SCHEMA_SAVE;
  }

  calcularChecksum(dadosObj) {
    const str = JSON.stringify(dadosObj || {});
    let hash = 2166136261;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  empacotarEnvelope(dadosBrutos, metadados = {}) {
    const dadosNormalizados = {
      cenaAtual: dadosBrutos?.cenaAtual || 'ExplorationScene',
      jogador: prepararJogadorParaSalvar(dadosBrutos?.jogador || {}),
      navio: dadosBrutos?.navio || null,
      tripulacao: dadosBrutos?.tripulacao || { membros: [], moralGeral: 85 },
      missoes: dadosBrutos?.missoes || { ativas: [], concluidas: [], vitoriasCombate: 0 },
      reputacao: dadosBrutos?.reputacao || null,
      estadoMundo: dadosBrutos?.estadoMundo || { mapas: {}, historicoRetorno: [] },
      ilhas: dadosBrutos?.ilhas || {},
      territorios: dadosBrutos?.territorios || {},
      chefes: dadosBrutos?.chefes || { miniChefesDerrotados: [], chefesPrincipaisDerrotados: [] },
      bounty: dadosBrutos?.bounty || null,
      crewBounty: dadosBrutos?.crewBounty || {},
      npcsMundo: dadosBrutos?.npcsMundo || {},
      devilFruits: dadosBrutos?.devilFruits || { historicoAquisicoes: [] },
      haki: dadosBrutos?.haki || {
        treinamentosRealizados: [],
        despertarHakiRei: { despertado: false, tentativas: [] }
      },
      naval: dadosBrutos?.naval || {
        navioJogador: null,
        patrulhasDerrotadasIds: [],
        encontrosResolvidosIds: [],
        combatesConcluidosIds: []
      },
      navegacaoMundo: dadosBrutos?.navegacaoMundo || {
        descobertaIlhas: { ilhas: {}, diarioRotas: [] },
        instrumentosNavegacao: null,
        eventosUnicos: { itens: {} }
      },
      gatheringAndSupplies: dadosBrutos?.gatheringAndSupplies || {
        fishing: {},
        hunting: {},
        supplies: {}
      }
    };

    const checksum = this.calcularChecksum(dadosNormalizados);

    return {
      jogo: 'Lendas do Novo Mundo',
      versao: this.versaoAtual,
      ...(metadados.versaoOriginal ? { versaoOriginalImportada: metadados.versaoOriginal } : {}),
      slotId: metadados.slotId || 'slot_1',
      plataformaOrigem: metadados.plataformaOrigem || 'web',
      tipoSave: metadados.tipoSave || 'manual',
      atualizadoEm: new Date().toISOString(),
      checksum,
      dados: dadosNormalizados
    };
  }

  validarEMigrar(jsonOuObjeto) {
    let parsed = jsonOuObjeto;
    if (typeof jsonOuObjeto === 'string') {
      try {
        parsed = JSON.parse(jsonOuObjeto);
      } catch {
        return { valido: false, corrompido: true, erro: 'JSON de salvamento corrompido ou ilegível.' };
      }
    }

    if (!parsed || typeof parsed !== 'object') {
      return { valido: false, corrompido: true, erro: 'Estrutura de salvamento inválida.' };
    }

    const versaoOriginal = parsed.versaoOriginalImportada || parsed.versao || 2;
    const dadosBrutos = 'dados' in parsed ? parsed.dados : parsed;

    if (!dadosBrutos || typeof dadosBrutos !== 'object' || !dadosBrutos.jogador) {
      return { valido: false, corrompido: true, erro: 'Dados do jogador ausentes no arquivo de save.' };
    }

    if (parsed.checksum) {
      const esperado = this.calcularChecksum(dadosBrutos);
      if (esperado !== parsed.checksum) {
        return {
          valido: false,
          corrompido: true,
          erro: 'Falha na verificação de integridade (checksum divergente).'
        };
      }
    }

    const migrado = migrarDadosDoSave({ ...dadosBrutos }, versaoOriginal);

    return {
      valido: true,
      corrompido: false,
      versaoOriginal,
      versaoAtual: this.versaoAtual,
      metadados: {
        slotId: parsed.slotId || 'slot_1',
        plataformaOrigem: parsed.plataformaOrigem || 'desconhecida',
        tipoSave: parsed.tipoSave || 'manual',
        atualizadoEm: parsed.atualizadoEm || null
      },
      dados: {
        ...dadosBrutos,
        jogador: migrado.jogador
      }
    };
  }
}
