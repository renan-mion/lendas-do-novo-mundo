import { EVENTOS_JOGO } from '../../core/EventBus.js';
import {
  VERSAO_SCHEMA_SAVE,
  migrarDadosDoSave,
  prepararJogadorParaSalvar
} from './SaveMigrations.js';

export { VERSAO_SCHEMA_SAVE };
export const CHAVE_SAVE_PADRAO = 'lendas_novo_mundo_save_v5';
export const CHAVES_SAVE_LEGADAS = Object.freeze([
  'lendas_novo_mundo_save_v4',
  'lendas_novo_mundo_save_v3',
  'lendas_novo_mundo_save_v2'
]);

/**
 * Fachada de persistência retrocompatível integrada ao SaveManager oficial.
 * Mantém leitura/escrita síncrona local para testes legados e sincroniza
 * automaticamente com o SaveManager multiplataforma (slot_1) quando vinculado.
 */
export class StorageService {
  constructor(
    bus = null,
    chave = CHAVE_SAVE_PADRAO,
    storageImpl = null,
    desktopBridge = null,
    saveManager = null
  ) {
    this.bus = bus;
    this.chave = chave;
    this.storage = storageImpl || globalThis.localStorage;
    this.desktopBridge = desktopBridge || globalThis.window?.desktopBridge || null;
    this.saveManager = saveManager || null;
  }

  vincularSaveManager(saveManager) {
    this.saveManager = saveManager;
  }

  lerSaveBruto() {
    if (!this.storage) return null;
    const chaves = [this.chave, ...CHAVES_SAVE_LEGADAS];
    for (const chave of chaves) {
      const valor = this.storage.getItem(chave);
      if (valor) return valor;
    }
    return null;
  }

  existeSave() {
    if (this.lerSaveBruto() !== null) return true;
    return Boolean(this.storage?.getItem?.('lendas_novo_mundo_slot_slot_1'));
  }

  salvar(estadoCompleto) {
    if (!this.storage && !this.desktopBridge && !this.saveManager) {
      throw new Error('Nenhum mecanismo de armazenamento disponível.');
    }

    const envelope = {
      versao: VERSAO_SCHEMA_SAVE,
      atualizadoEm: new Date().toISOString(),
      dados: {
        cenaAtual: estadoCompleto.cenaAtual || 'ExplorationScene',
        jogador: prepararJogadorParaSalvar(estadoCompleto.jogador),
        navio: estadoCompleto.navio || null,
        tripulacao: estadoCompleto.tripulacao || { membros: [], moralGeral: 85 },
        klabautermann: estadoCompleto.klabautermann || null,
        frota: estadoCompleto.frota || null,
        desastresGrandLine: estadoCompleto.desastresGrandLine || null,
        missoes: estadoCompleto.missoes || { ativas: [], concluidas: [], vitoriasCombate: 0 },
        reputacao: estadoCompleto.reputacao || null,
        estadoMundo: estadoCompleto.estadoMundo || { mapas: {}, historicoRetorno: [] },
        ilhas: estadoCompleto.ilhas || {},
        territorios: estadoCompleto.territorios || {},
        chefes: estadoCompleto.chefes || { miniChefesDerrotados: [], chefesPrincipaisDerrotados: [] },
        bounty: estadoCompleto.bounty || null,
        crewBounty: estadoCompleto.crewBounty || {},
        npcsMundo: estadoCompleto.npcsMundo || {},
        devilFruits: estadoCompleto.devilFruits || { historicoAquisicoes: [] },
        haki: estadoCompleto.haki || {
          treinamentosRealizados: [],
          despertarHakiRei: { despertado: false, tentativas: [] }
        },
        naval: estadoCompleto.naval || {
          navioJogador: null,
          patrulhasDerrotadasIds: [],
          encontrosResolvidosIds: [],
          combatesConcluidosIds: []
        },
        gatheringAndSupplies: estadoCompleto.gatheringAndSupplies || {
          fishing: {},
          hunting: {},
          supplies: {}
        }
      }
    };

    const serializado = JSON.stringify(envelope);
    this.storage?.setItem(this.chave, serializado);

    if (this.saveManager) {
      this.saveManager.salvarSlot('slot_1', envelope.dados, { tipoSave: 'manual' }).catch(() => {});
    } else if (this.desktopBridge?.gravarSaveArquivo) {
      this.desktopBridge.gravarSaveArquivo(serializado).catch((err) => {
        this.bus?.emit(EVENTOS_JOGO.ERRO_SISTEMA, { origem: 'DesktopSave', erro: err });
      });
    }

    this.bus?.emit(EVENTOS_JOGO.SAVE_SALVO, {
      chave: this.chave,
      versao: VERSAO_SCHEMA_SAVE,
      atualizadoEm: envelope.atualizadoEm
    });

    return envelope;
  }

  carregar() {
    const bruto = this.lerSaveBruto();
    if (!bruto) return null;

    const parsed = JSON.parse(bruto);
    const migrado = this.migrarParaVersaoAtual(parsed);

    this.bus?.emit(EVENTOS_JOGO.SAVE_CARREGADO, {
      chave: this.chave,
      versaoOriginal: parsed?.versao || 2,
      versaoAtual: VERSAO_SCHEMA_SAVE
    });

    return migrado;
  }

  async sincronizarArquivoDesktop() {
    if (this.saveManager) {
      const resSlot = await this.saveManager.carregarSlot('slot_1');
      if (resSlot.ok && this.storage) {
        const envelopeSync = {
          versao: resSlot.versaoAtual,
          atualizadoEm: resSlot.metadados?.atualizadoEm || new Date().toISOString(),
          dados: resSlot.dados
        };
        this.storage.setItem(this.chave, JSON.stringify(envelopeSync));
        return true;
      }
    }

    if (!this.desktopBridge?.lerSaveArquivo || !this.storage) return false;
    const res = await this.desktopBridge.lerSaveArquivo();
    if (res?.ok && res.conteudo) {
      this.storage.setItem(this.chave, res.conteudo);
      return true;
    }
    return false;
  }

  migrarParaVersaoAtual(envelopeOuDados) {
    const versao = envelopeOuDados?.versao || 2;
    const bruto =
      envelopeOuDados && typeof envelopeOuDados === 'object' && 'dados' in envelopeOuDados
        ? envelopeOuDados.dados
        : envelopeOuDados;

    const dadosMigrados = migrarDadosDoSave({ ...(bruto || {}), jogador: bruto?.jogador || {} }, versao);
    const jogador = dadosMigrados.jogador;

    return {
      versaoMigradaDe: versao,
      cenaAtual: bruto?.cenaAtual || 'ExplorationScene',
      jogador,
      navio: bruto?.navio || null,
      tripulacao: dadosMigrados?.tripulacao || bruto?.tripulacao || { membros: [], moralGeral: 85 },
      klabautermann: dadosMigrados?.klabautermann ?? bruto?.klabautermann ?? null,
      frota: dadosMigrados?.frota ?? bruto?.frota ?? null,
      desastresGrandLine: dadosMigrados?.desastresGrandLine ?? bruto?.desastresGrandLine ?? null,
      missoes: bruto?.missoes || { ativas: [], concluidas: [], vitoriasCombate: 0 },
      reputacao: bruto?.reputacao || null,
      estadoMundo: bruto?.estadoMundo || { mapas: {}, historicoRetorno: [] },
      ilhas: bruto?.ilhas || {},
      territorios: bruto?.territorios || {},
      chefes: bruto?.chefes || { miniChefesDerrotados: [], chefesPrincipaisDerrotados: [] },
      bounty: bruto?.bounty || null,
      crewBounty: bruto?.crewBounty || {},
      npcsMundo: bruto?.npcsMundo || {},
      devilFruits: bruto?.devilFruits || { historicoAquisicoes: [] },
      haki: bruto?.haki || {
        treinamentosRealizados: [],
        despertarHakiRei: { despertado: false, tentativas: [] }
      },
      naval: bruto?.naval || {
        navioJogador: null,
        patrulhasDerrotadasIds: [],
        encontrosResolvidosIds: [],
        combatesConcluidosIds: []
      },
      gatheringAndSupplies: bruto?.gatheringAndSupplies || {
        fishing: {},
        hunting: {},
        supplies: {}
      }
    };
  }

  remover() {
    this.storage?.removeItem(this.chave);
    CHAVES_SAVE_LEGADAS.forEach((chave) => this.storage?.removeItem(chave));
    this.saveManager?.removerSlot('slot_1').catch(() => {});
    this.desktopBridge?.removerSaveArquivo?.().catch(() => {});
    this.bus?.emit(EVENTOS_JOGO.SAVE_REMOVIDO, { chave: this.chave });
  }
}
