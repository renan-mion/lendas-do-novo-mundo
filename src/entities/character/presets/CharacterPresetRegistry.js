import presetsData from '../../../data/character/presets/character_presets.json';
import {
  CATEGORIAS_PRESET,
  congelarProfundamente,
  validarEstruturaPreset
} from './CharacterPresetContract.js';

/**
 * Registro imutável de presets modulares de aparência (Etapa 24.5).
 *
 * Responsabilidades:
 * - Armazenar templates imutáveis sem armazenar cópias de arquivos PNG
 * - Retornar sempre clones independentes (`structuredClone`) para que alterar um personagem
 *   jamais modifique o preset original nem outros personagens que compartilhem o mesmo modelo.
 */
export class CharacterPresetRegistry {
  constructor(dadosCustom = null) {
    const fonte = dadosCustom || presetsData;
    this.versao = fonte?.versao || 1;
    this.mapa = new Map();

    for (const preset of fonte?.presets || []) {
      if (preset?.id) {
        this.mapa.set(preset.id, congelarProfundamente(structuredClone(preset)));
      }
    }
  }

  possui(presetId) {
    return Boolean(presetId && this.mapa.has(presetId));
  }

  obter(presetId) {
    const item = this.mapa.get(presetId);
    return item ? structuredClone(item) : null;
  }

  obterTemplateCongelado(presetId) {
    return this.mapa.get(presetId) || null;
  }

  listarTodos() {
    return [...this.mapa.values()].map((p) => structuredClone(p));
  }

  listarPorCategoria(categoria) {
    return this.listarTodos().filter((p) => p.categoria === categoria);
  }

  listarCategoriasSuportadas() {
    return [...CATEGORIAS_PRESET];
  }

  registrar(preset, { sobrescrever = false } = {}) {
    const check = validarEstruturaPreset(preset);
    if (!check.valido) {
      return { ok: false, erros: check.erros };
    }
    if (!sobrescrever && this.mapa.has(preset.id)) {
      return { ok: false, erros: [`Preset duplicado: "${preset.id}".`] };
    }
    this.mapa.set(preset.id, congelarProfundamente(structuredClone(preset)));
    return { ok: true, id: preset.id };
  }

  contar() {
    return this.mapa.size;
  }
}
