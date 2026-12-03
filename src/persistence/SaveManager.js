import { EVENTOS_JOGO } from '../core/EventBus.js';
import { SaveAdapter } from './SaveAdapter.js';
import { SaveVersionManager } from './SaveVersionManager.js';

export const PREFIXO_SLOT_SAVE = 'lendas_novo_mundo_slot_';
export const CHAVE_AUTOSAVE = 'lendas_novo_mundo_autosave';
export const CHAVE_BACKUP_SUFFIX = '_backup';
export const SLOTS_OFICIAIS = Object.freeze(['slot_1', 'slot_2', 'slot_3', 'slot_4', 'slot_5']);

/**
 * Gerenciador centralizado e único de salvamento multiplataforma.
 * Valida estritamente identificadores de slots (slot_1..slot_5 e autosave),
 * garante consistência entre salvar, listar, carregar e excluir,
 * realiza backups automáticos, detecta corrupção e suporta exportação/importação JSON.
 */
export class SaveManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.platformManager = opcoes.platformManager || null;
    const storageBackend = opcoes.storageBackend || this.platformManager?.getStorage();
    this.adapter = opcoes.adapter || new SaveAdapter(storageBackend);
    this.versionManager = opcoes.versionManager || new SaveVersionManager();
    this.maxSlots = opcoes.maxSlots || 5;
    this.slotsPermitidos = Array.from({ length: this.maxSlots }, (_, i) => `slot_${i + 1}`);
  }

  validarSlotId(slotId) {
    if (typeof slotId !== 'string' || !slotId.trim()) {
      return { valido: false, erro: 'Identificador de slot inválido ou vazio.' };
    }
    const limpo = slotId.trim();
    if (limpo === 'autosave' || limpo === CHAVE_AUTOSAVE) {
      return { valido: true, slotNormalizado: 'autosave' };
    }
    const normalizado = limpo.startsWith(PREFIXO_SLOT_SAVE)
      ? limpo.slice(PREFIXO_SLOT_SAVE.length)
      : limpo;

    if (!this.slotsPermitidos.includes(normalizado)) {
      return {
        valido: false,
        erro: `Slot '${slotId}' não permitido. Utilize: ${this.slotsPermitidos.join(', ')} ou 'autosave'.`
      };
    }
    return { valido: true, slotNormalizado: normalizado };
  }

  chaveParaSlot(slotId = 'slot_1') {
    const check = this.validarSlotId(slotId);
    if (!check.valido) {
      throw new Error(check.erro);
    }
    if (check.slotNormalizado === 'autosave') return CHAVE_AUTOSAVE;
    return `${PREFIXO_SLOT_SAVE}${check.slotNormalizado}`;
  }

  async salvarSlot(slotId, estadoCompleto, opcoes = {}) {
    const check = this.validarSlotId(slotId);
    if (!check.valido) {
      return { ok: false, motivo: check.erro };
    }
    if (!this.adapter?.backend) {
      return { ok: false, motivo: 'Backend de armazenamento indisponível.' };
    }

    const slotNorm = check.slotNormalizado;
    const chave = this.chaveParaSlot(slotNorm);
    const plataforma = this.platformManager?.getPlatform?.() || 'web';

    try {
      const anterior = await this.adapter.read(chave);
      if (anterior) {
        await this.adapter.write(`${chave}${CHAVE_BACKUP_SUFFIX}`, anterior);
      }

      const envelope = this.versionManager.empacotarEnvelope(estadoCompleto, {
        slotId: slotNorm,
        plataformaOrigem: plataforma,
        tipoSave: opcoes.tipoSave || 'manual',
        versaoOriginal: opcoes.versaoOriginal || null
      });

      const serializado = JSON.stringify(envelope);
      const gravou = await this.adapter.write(chave, serializado);
      if (gravou === false) {
        return { ok: false, motivo: 'Falha ao gravar dados no armazenamento da plataforma.' };
      }

      this.bus?.emit(EVENTOS_JOGO.SAVE_SALVO, {
        chave,
        slotId: slotNorm,
        plataforma,
        versao: envelope.versao,
        atualizadoEm: envelope.atualizadoEm
      });

      return { ok: true, slotId: slotNorm, envelope };
    } catch (erro) {
      this.bus?.emit(EVENTOS_JOGO.ERRO_SISTEMA, { origem: 'SaveManager.salvarSlot', erro });
      return { ok: false, motivo: erro?.message || 'Erro inesperado ao salvar partida.' };
    }
  }

  async salvarAutomatico(estadoCompleto) {
    return this.salvarSlot('autosave', estadoCompleto, { tipoSave: 'automatico' });
  }

  async carregarSlot(slotId, opcoes = { usarBackupSeCorrompido: true }) {
    const check = this.validarSlotId(slotId);
    if (!check.valido) {
      return { ok: false, motivo: check.erro };
    }
    if (!this.adapter?.backend) {
      return { ok: false, motivo: 'Backend de armazenamento indisponível.' };
    }

    const slotNorm = check.slotNormalizado;
    const chave = this.chaveParaSlot(slotNorm);

    try {
      const bruto = await this.adapter.read(chave);
      if (!bruto) {
        return { ok: false, motivo: 'Nenhum salvamento encontrado neste slot.' };
      }

      const resultado = this.versionManager.validarEMigrar(bruto);
      if (resultado.valido) {
        this.bus?.emit(EVENTOS_JOGO.SAVE_CARREGADO, {
          chave,
          slotId: slotNorm,
          versaoOriginal: resultado.versaoOriginal,
          versaoAtual: resultado.versaoAtual
        });
        return { ok: true, recuperadoDeBackup: false, ...resultado };
      }

      if (opcoes.usarBackupSeCorrompido) {
        const backupBruto = await this.adapter.read(`${chave}${CHAVE_BACKUP_SUFFIX}`);
        if (backupBruto) {
          const resBackup = this.versionManager.validarEMigrar(backupBruto);
          if (resBackup.valido) {
            await this.adapter.write(chave, backupBruto);
            this.bus?.emit(EVENTOS_JOGO.SAVE_CARREGADO, {
              chave,
              slotId: slotNorm,
              recuperadoDeBackup: true,
              versaoOriginal: resBackup.versaoOriginal,
              versaoAtual: resBackup.versaoAtual
            });
            return { ok: true, recuperadoDeBackup: true, ...resBackup };
          }
        }
      }

      return {
        ok: false,
        corrompido: true,
        motivo: resultado.erro || 'Arquivo de salvamento corrompido.'
      };
    } catch (erro) {
      this.bus?.emit(EVENTOS_JOGO.ERRO_SISTEMA, { origem: 'SaveManager.carregarSlot', erro });
      return { ok: false, motivo: erro?.message || 'Falha ao ler armazenamento.' };
    }
  }

  async removerSlot(slotId) {
    const check = this.validarSlotId(slotId);
    if (!check.valido) {
      return false;
    }
    const slotNorm = check.slotNormalizado;
    const chave = this.chaveParaSlot(slotNorm);
    await this.adapter.remove(chave);
    await this.adapter.remove(`${chave}${CHAVE_BACKUP_SUFFIX}`);
    this.bus?.emit(EVENTOS_JOGO.SAVE_REMOVIDO, { chave, slotId: slotNorm });
    return true;
  }

  async existeAlgumSave() {
    for (const slotId of [...this.slotsPermitidos, 'autosave']) {
      const bruto = await this.adapter.read(this.chaveParaSlot(slotId));
      if (bruto) return true;
    }
    return false;
  }

  async listarSlotsDisponiveis() {
    const slots = [];
    for (const id of this.slotsPermitidos) {
      const bruto = await this.adapter.read(this.chaveParaSlot(id));
      if (!bruto) {
        slots.push({ slotId: id, ocupado: false });
        continue;
      }
      const check = this.versionManager.validarEMigrar(bruto);
      if (check.valido) {
        slots.push({
          slotId: id,
          ocupado: true,
          corrompido: false,
          nomeJogador: check.dados.jogador?.nome || 'Aventureiro',
          nivel: check.dados.jogador?.nivel || 1,
          plataformaOrigem: check.metadados.plataformaOrigem,
          atualizadoEm: check.metadados.atualizadoEm
        });
      } else {
        slots.push({
          slotId: id,
          ocupado: true,
          corrompido: true,
          erro: check.erro
        });
      }
    }
    return slots;
  }

  async exportarPartida(slotId = 'slot_1') {
    const carregado = await this.carregarSlot(slotId);
    if (!carregado.ok) {
      return { ok: false, motivo: carregado.motivo };
    }

    const envelopePortatil = this.versionManager.empacotarEnvelope(carregado.dados, {
      slotId: this.validarSlotId(slotId).slotNormalizado,
      plataformaOrigem: this.platformManager?.getPlatform?.() || 'web',
      tipoSave: 'exportacao_portatil'
    });

    return {
      ok: true,
      nomeArquivo: `lendas-novo-mundo-${slotId}-${Date.now()}.json`,
      conteudoJson: JSON.stringify(envelopePortatil, null, 2),
      envelope: envelopePortatil
    };
  }

  async importarPartida(conteudoJson, slotDestino = 'slot_1') {
    const checkSlot = this.validarSlotId(slotDestino);
    if (!checkSlot.valido) {
      return { ok: false, motivo: checkSlot.erro };
    }

    const validacao = this.versionManager.validarEMigrar(conteudoJson);
    if (!validacao.valido) {
      return {
        ok: false,
        corrompido: validacao.corrompido,
        motivo: validacao.erro
      };
    }

    const salvo = await this.salvarSlot(checkSlot.slotNormalizado, validacao.dados, {
      tipoSave: 'importado_cross_platform',
      versaoOriginal: validacao.versaoOriginal
    });

    if (!salvo.ok) {
      return salvo;
    }

    return {
      ok: true,
      slotDestino: checkSlot.slotNormalizado,
      plataformaOrigem: validacao.metadados.plataformaOrigem,
      envelope: salvo.envelope
    };
  }
}
