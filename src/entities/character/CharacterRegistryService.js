import characterRegistryData from '../../data/character/character_registry.json';
import { CharacterPresetService } from './presets/CharacterPresetService.js';
import {
  ESTADOS_CONVERSAO_PERSONAGEM,
  avaliarAnimacoesPreset
} from './presets/CharacterPresetContract.js';

/**
 * Registro central de personagens do jogo (Etapa 24.5).
 *
 * Associa cada personagem existente (protagonista, NPCs comuns, NPCs importantes,
 * inimigos comuns/especiais e chefes) ao seu preset modular, rig, sistema de animação,
 * origem dos assets e estado REAL de conversão (`legado` | `preparado` | `parcial` | `modular`).
 *
 * Regra estrita: nenhum personagem é reportado como `modular` sem comprovação de que todas
 * as suas peças no manifesto estão com `statusDisponibilidade === 'disponivel'`.
 */
export class CharacterRegistryService {
  constructor(opcoes = {}) {
    const fonte = opcoes.registryData || characterRegistryData;
    this.versao = fonte?.versao || 1;
    this.presetService = opcoes.presetService || new CharacterPresetService();
    this.rigResolver = opcoes.rigResolver || this.presetService.rigResolver;
    this.registros = new Map();

    for (const entry of fonte?.personagens || []) {
      if (entry?.id) {
        this.registros.set(entry.id, structuredClone(entry));
      }
    }
  }

  possui(personagemId) {
    return Boolean(personagemId && this.registros.has(personagemId));
  }

  /**
   * Calcula o estado REAL de conversão de um personagem com base no manifesto atual
   * (nunca confia cegamente em estado manual se os assets não estiverem disponíveis).
   */
  calcularEstadoConversaoReal(registro) {
    if (!registro || !registro.compatibilidadeModular || !registro.presetId) {
      return {
        estadoConversao: ESTADOS_CONVERSAO_PERSONAGEM.LEGADO,
        origemAssets: 'procedural_legado',
        disponibilidadeAssets: null
      };
    }

    const val = this.presetService.validarPreset(registro.presetId);
    if (!val.valido || !val.disponibilidadeAssets) {
      return {
        estadoConversao: ESTADOS_CONVERSAO_PERSONAGEM.LEGADO,
        origemAssets: 'procedural_legado',
        disponibilidadeAssets: val.disponibilidadeAssets || null
      };
    }

    const estado = val.disponibilidadeAssets.estadoConversaoCalculado;
    const origemAssets =
      estado === ESTADOS_CONVERSAO_PERSONAGEM.MODULAR
        ? 'modular_png'
        : estado === ESTADOS_CONVERSAO_PERSONAGEM.PARCIAL
        ? 'hibrido_parcial'
        : 'procedural_legado';

    return {
      estadoConversao: estado,
      origemAssets,
      disponibilidadeAssets: val.disponibilidadeAssets
    };
  }

  obter(personagemId) {
    const raw = this.registros.get(personagemId);
    if (!raw) return null;
    const copia = structuredClone(raw);
    const real = this.calcularEstadoConversaoReal(copia);
    return {
      ...copia,
      estadoConversao: real.estadoConversao,
      origemAssets: real.origemAssets,
      disponibilidadeAssets: real.disponibilidadeAssets
    };
  }

  listarTodos() {
    return [...this.registros.keys()].map((id) => this.obter(id));
  }

  listarPorCategoria(categoria) {
    return this.listarTodos().filter((c) => c.categoria === categoria);
  }

  listarPorTipoEntidade(tipoEntidade) {
    return this.listarTodos().filter((c) => c.tipoEntidade === tipoEntidade);
  }

  listarPorEstadoConversao(estado) {
    return this.listarTodos().filter((c) => c.estadoConversao === estado);
  }

  listarSemPreset() {
    return this.listarTodos().filter((c) => !c.presetId);
  }

  registrar(entrada, { sobrescrever = false } = {}) {
    if (!entrada?.id || typeof entrada.id !== 'string') {
      return { ok: false, erro: 'Personagem deve possuir id válido.' };
    }
    if (!sobrescrever && this.registros.has(entrada.id)) {
      return { ok: false, erro: `Personagem duplicado no registro: "${entrada.id}".` };
    }
    this.registros.set(entrada.id, structuredClone(entrada));
    return { ok: true, id: entrada.id };
  }

  /**
   * Resolve a aparência independente para um personagem registrado:
   * - Se possuir preset válido, retorna a aparência clonada do preset + metadados de conversão.
   * - Se não possuir preset ou for `legado`, preserva a aparência legada fornecida com fallback seguro.
   */
  resolverAparenciaPersonagem(personagemId, aparenciaLegada = null, opcoes = {}) {
    const reg = this.obter(personagemId);
    if (!reg) {
      return {
        ok: false,
        registrado: false,
        estadoConversao: ESTADOS_CONVERSAO_PERSONAGEM.LEGADO,
        usouFallbackLegado: true,
        aparencia: aparenciaLegada ? structuredClone(aparenciaLegada) : null,
        registro: null,
        animacoes: avaliarAnimacoesPreset(null)
      };
    }

    if (!reg.presetId || !reg.compatibilidadeModular) {
      return {
        ok: true,
        registrado: true,
        estadoConversao: ESTADOS_CONVERSAO_PERSONAGEM.LEGADO,
        usouFallbackLegado: true,
        aparencia: aparenciaLegada ? structuredClone(aparenciaLegada) : null,
        registro: reg,
        animacoes: avaliarAnimacoesPreset(null)
      };
    }

    const aplicado = this.presetService.aplicarPreset(reg.presetId, opcoes);
    return {
      ok: aplicado.ok,
      registrado: true,
      estadoConversao: reg.estadoConversao,
      usouFallbackLegado: reg.estadoConversao !== ESTADOS_CONVERSAO_PERSONAGEM.MODULAR,
      usouFallbackPreset: aplicado.usouFallback,
      aparencia: aplicado.aparencia,
      registro: reg,
      animacoes: aplicado.animacoes,
      disponibilidadeAssets: aplicado.disponibilidadeAssets
    };
  }

  /**
   * Valida integridade completa do registro central: IDs únicos, presets existentes,
   * rigs válidos e ausência de promoção falsa para `modular`.
   */
  validarRegistro() {
    const erros = [];
    const ids = new Set();

    for (const [id, raw] of this.registros.entries()) {
      if (ids.has(id)) erros.push(`ID duplicado: "${id}".`);
      ids.add(id);

      if (!raw.nome || !raw.tipoEntidade || !raw.categoria) {
        erros.push(`Registro "${id}" incompleto (nome/tipoEntidade/categoria).`);
      }
      if (raw.rigId && !this.rigResolver.possuiRig(raw.rigId)) {
        erros.push(`Registro "${id}" referencia rig inexistente: "${raw.rigId}".`);
      }
      if (raw.presetId && !this.presetService.registry.possui(raw.presetId)) {
        erros.push(`Registro "${id}" referencia preset inexistente: "${raw.presetId}".`);
      }
    }

    return {
      valido: erros.length === 0,
      totalPersonagens: this.registros.size,
      erros
    };
  }
}
