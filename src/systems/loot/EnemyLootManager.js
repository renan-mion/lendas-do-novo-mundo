import itemsData from '../../data/items/items_catalog.json';
import { DECISOES_FINALIZACAO } from '../combat/EnemyFinisherManager.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';

const TABELA_SAQUE_POR_CATEGORIA = Object.freeze({
  bandido: {
    berriesMin: 70,
    berriesMax: 160,
    consumiveis: [
      { id: 'carne_assada', chance: 0.45 },
      { id: 'agua_pura', chance: 0.4 }
    ],
    equipamentos: [{ id: 'espada_cutelo', chance: 0.08 }]
  },
  chefe_bandido: {
    berriesMin: 200,
    berriesMax: 380,
    consumiveis: [
      { id: 'carne_assada', chance: 0.65 },
      { id: 'agua_pura', chance: 0.5 },
      { id: 'kit_suprimentos', chance: 0.3 }
    ],
    equipamentos: [
      { id: 'espada_cutelo', chance: 0.3 },
      { id: 'sobretudo_capitao', chance: 0.2 }
    ]
  },
  pirata: {
    berriesMin: 90,
    berriesMax: 200,
    consumiveis: [
      { id: 'carne_assada', chance: 0.45 },
      { id: 'agua_pura', chance: 0.4 },
      { id: 'polvora_refinada', chance: 0.25 }
    ],
    equipamentos: [{ id: 'pistola_pederneira', chance: 0.1 }]
  },
  chefe_pirata: {
    berriesMin: 240,
    berriesMax: 440,
    consumiveis: [
      { id: 'carne_assada', chance: 0.65 },
      { id: 'kit_suprimentos', chance: 0.4 }
    ],
    equipamentos: [
      { id: 'pistola_pederneira', chance: 0.3 },
      { id: 'sobretudo_capitao', chance: 0.25 }
    ]
  },
  soldado_marinha: {
    berriesMin: 80,
    berriesMax: 180,
    consumiveis: [
      { id: 'agua_pura', chance: 0.5 },
      { id: 'kit_suprimentos', chance: 0.3 }
    ],
    equipamentos: [{ id: 'colete_marinha', chance: 0.12 }]
  },
  oficial_marinha: {
    berriesMin: 230,
    berriesMax: 420,
    consumiveis: [
      { id: 'carne_assada', chance: 0.55 },
      { id: 'kit_suprimentos', chance: 0.45 }
    ],
    equipamentos: [
      { id: 'colete_marinha', chance: 0.3 },
      { id: 'pistola_pederneira', chance: 0.22 }
    ]
  }
});

/**
 * Gerencia corpos mortos e inimigos inconscientes deixados no mapa após o combate:
 * - Gera inventário de saque próprio e equilibrado por tipo/categoria de inimigo
 * - Permite pilhar Berries, consumíveis e equipamentos transferindo para o inventário real do jogador
 * - Impede saquear o mesmo inimigo mais de uma vez mantendo o corpo visível no mapa
 * - Persiste entre transições de mapa e salvamentos.
 */
export class EnemyLootManager {
  constructor(opcoes = {}) {
    this.bus = opcoes.bus || null;
    this.playerService = opcoes.playerService || null;
    this.inventorySystem = opcoes.inventorySystem || null;
    this.catalogoItens = new Map((itemsData.itens || []).map((it) => [it.id, it]));
    this.corposPorMapa = new Map();
  }

  vincularServicos({ playerService, inventorySystem }) {
    if (playerService) this.playerService = playerService;
    if (inventorySystem) this.inventorySystem = inventorySystem;
  }

  inferirCategoriaInimigo(inimigo) {
    if (inimigo?.categoriaInimigo && TABELA_SAQUE_POR_CATEGORIA[inimigo.categoriaInimigo]) {
      return inimigo.categoriaInimigo;
    }
    const nome = String(inimigo?.nome || '').toLowerCase();
    const faccao = String(inimigo?.faccao || '').toLowerCase();
    const ehChefe =
      nome.includes('capitão') ||
      nome.includes('líder') ||
      nome.includes('tenente') ||
      nome.includes('sargento') ||
      nome.includes('chefe') ||
      nome.includes('contramestre');

    if (faccao === 'marinheiro' || nome.includes('marinha') || nome.includes('fuzileiro')) {
      return ehChefe ? 'oficial_marinha' : 'soldado_marinha';
    }
    if (nome.includes('bandido')) {
      return ehChefe ? 'chefe_bandido' : 'bandido';
    }
    return ehChefe ? 'chefe_pirata' : 'pirata';
  }

  gerarConteudoSaque(inimigo, rng = Math.random, estadoFinal = DECISOES_FINALIZACAO.MATAR) {
    const categoria = this.inferirCategoriaInimigo(inimigo);
    const tabela = TABELA_SAQUE_POR_CATEGORIA[categoria] || TABELA_SAQUE_POR_CATEGORIA.bandido;
    const dif = Math.max(1, inimigo?.dificuldade || 1);
    const ehInconsciente = estadoFinal === DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE;

    // Inimigos inconscientes mantêm provisões e moedas nos bolsos (sem despojar armaduras pesadas)
    const fatorBerries = ehInconsciente ? 0.85 : 1.0;
    const minB = Math.round(tabela.berriesMin * (1 + (dif - 1) * 0.25) * fatorBerries);
    const maxB = Math.round(tabela.berriesMax * (1 + (dif - 1) * 0.25) * fatorBerries);
    const berries = Math.round(minB + rng() * Math.max(0, maxB - minB));

    const itens = [];
    const idsAdicionados = new Set();

    for (const entrada of tabela.consumiveis || []) {
      if (rng() < entrada.chance && !idsAdicionados.has(entrada.id)) {
        const def = this.catalogoItens.get(entrada.id);
        if (def) {
          itens.push({
            id: def.id,
            nome: def.nome,
            categoria: def.categoria,
            descricao: def.descricao || '',
            quantidade: 1
          });
          idsAdicionados.add(def.id);
        }
      }
    }

    // Garante pelo menos 1 item consumível leve caso nenhum tenha sido sorteado em chefes/oficiais
    if (itens.length === 0 && (categoria.startsWith('chefe_') || categoria.startsWith('oficial_'))) {
      const defPadrao = this.catalogoItens.get('carne_assada');
      if (defPadrao) {
        itens.push({
          id: defPadrao.id,
          nome: defPadrao.nome,
          categoria: defPadrao.categoria,
          descricao: defPadrao.descricao || '',
          quantidade: 1
        });
        idsAdicionados.add(defPadrao.id);
      }
    }

    // No máximo 1 equipamento por inimigo (apenas corpos derrotados em letalidade largam armaduras/armas principais)
    const equipamentosPermitidos = ehInconsciente
      ? (tabela.equipamentos || []).filter((e) => e.id !== 'sobretudo_capitao' && e.id !== 'colete_marinha')
      : tabela.equipamentos || [];
    for (const eq of equipamentosPermitidos) {
      if (rng() < eq.chance && !idsAdicionados.has(eq.id)) {
        const def = this.catalogoItens.get(eq.id);
        if (def) {
          itens.push({
            id: def.id,
            nome: def.nome,
            categoria: def.categoria,
            descricao: def.descricao || '',
            quantidade: 1
          });
          idsAdicionados.add(def.id);
          break;
        }
      }
    }

    return { categoria, berries, itens };
  }

  registrarCorpoDerrotado({ mapaId, combateId, inimigo, estadoFinal, rng = Math.random }) {
    if (!mapaId || !inimigo) return null;
    if (
      estadoFinal !== DECISOES_FINALIZACAO.MATAR &&
      estadoFinal !== DECISOES_FINALIZACAO.DEIXAR_INCONSCIENTE
    ) {
      return null;
    }

    const uid = `${combateId || 'cmb'}:${inimigo.id}`;
    const lista = this.obterListaMapa(mapaId);
    const existente = lista.find((c) => c.uid === uid);
    if (existente) return existente;

    const saque = this.gerarConteudoSaque(inimigo, rng, estadoFinal);
    const corpo = {
      uid,
      mapaId,
      inimigoId: inimigo.id,
      nome: inimigo.nome,
      faccaoInimigo: inimigo.faccao || 'pirata',
      categoriaInimigo: saque.categoria,
      estadoFinal,
      x: inimigo.x,
      y: inimigo.y,
      aparencia: structuredClone(inimigo.aparencia || {}),
      racaId: inimigo.racaId || 'humano',
      berries: saque.berries,
      itens: saque.itens,
      saqueado: saque.berries <= 0 && saque.itens.length === 0
    };

    lista.push(corpo);
    this.bus?.emit('saque:corpo_registrado', { mapaId, corpo: structuredClone(corpo) });
    return corpo;
  }

  obterListaMapa(mapaId) {
    if (!this.corposPorMapa.has(mapaId)) {
      this.corposPorMapa.set(mapaId, []);
    }
    return this.corposPorMapa.get(mapaId);
  }

  listarCorposNoMapa(mapaId) {
    return this.obterListaMapa(mapaId);
  }

  obterCorpoPorUid(mapaId, uid) {
    return this.obterListaMapa(mapaId).find((c) => c.uid === uid) || null;
  }

  obterCorpoEm(mapaId, x, y) {
    const lista = this.obterListaMapa(mapaId);
    // Prioriza corpos ainda não saqueados caso haja mais de um no mesmo tile
    return (
      lista.find((c) => c.x === x && c.y === y && !c.saqueado) ||
      lista.find((c) => c.x === x && c.y === y) ||
      null
    );
  }

  obterCorpoProximo(mapaId, tileX, tileY, frenteX, frenteY) {
    return (
      this.obterCorpoEm(mapaId, tileX, tileY) ||
      this.obterCorpoEm(mapaId, frenteX, frenteY) ||
      null
    );
  }

  atualizarEstadoSaqueado(corpo) {
    if (!corpo) return;
    if ((corpo.berries || 0) <= 0 && (!corpo.itens || corpo.itens.length === 0)) {
      corpo.saqueado = true;
    }
  }

  coletarBerries(mapaId, uid, jogadorCustom = null) {
    const corpo = this.obterCorpoPorUid(mapaId, uid);
    const jogador = jogadorCustom || this.playerService?.obterEstado?.();
    if (!corpo || !jogador) {
      return { ok: false, motivo: 'Corpo ou jogador inválido.' };
    }
    if (corpo.saqueado || (corpo.berries || 0) <= 0) {
      return { ok: false, motivo: 'Não há Berries restantes neste inimigo.' };
    }

    const valor = corpo.berries;
    corpo.berries = 0;
    jogador.berries = (jogador.berries || 0) + valor;
    this.atualizarEstadoSaqueado(corpo);
    this.playerService?.notificarAtualizacao?.();
    this.bus?.emit('saque:atualizado', { mapaId, corpo: structuredClone(corpo) });
    this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
      mensagem: `💰 Você saqueou ฿ ${valor.toLocaleString('pt-BR')} de ${corpo.nome}.`
    });
    return { ok: true, berriesColetados: valor, corpo };
  }

  coletarItem(mapaId, uid, itemId, jogadorCustom = null) {
    const corpo = this.obterCorpoPorUid(mapaId, uid);
    const jogador = jogadorCustom || this.playerService?.obterEstado?.();
    if (!corpo || !jogador) {
      return { ok: false, motivo: 'Corpo ou jogador inválido.' };
    }
    if (corpo.saqueado) {
      return { ok: false, motivo: `${corpo.nome} já foi completamente saqueado.` };
    }

    const idx = (corpo.itens || []).findIndex((it) => it.id === itemId);
    if (idx === -1) {
      return { ok: false, motivo: 'Item já foi coletado ou não existe no saque.' };
    }

    const [item] = corpo.itens.splice(idx, 1);
    if (this.inventorySystem) {
      const okAdd = this.inventorySystem.adicionarItem(jogador, item.id, item.quantidade || 1);
      if (!okAdd) {
        this.playerService?.adicionarItem?.(item);
      }
    } else if (this.playerService) {
      this.playerService.adicionarItem(item);
    } else {
      if (!Array.isArray(jogador.inventario)) jogador.inventario = [];
      const existente = jogador.inventario.find((i) => i.id === item.id);
      if (existente) existente.quantidade += item.quantidade || 1;
      else jogador.inventario.push({ ...item, quantidade: item.quantidade || 1 });
    }

    this.atualizarEstadoSaqueado(corpo);
    this.playerService?.notificarAtualizacao?.();
    this.bus?.emit('saque:atualizado', { mapaId, corpo: structuredClone(corpo) });
    this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
      mensagem: `🎒 Você pegou ${item.quantidade || 1}x ${item.nome} de ${corpo.nome}.`
    });
    return { ok: true, item, corpo };
  }

  saquearTudo(mapaId, uid, jogadorCustom = null) {
    const corpo = this.obterCorpoPorUid(mapaId, uid);
    const jogador = jogadorCustom || this.playerService?.obterEstado?.();
    if (!corpo || !jogador) {
      return { ok: false, motivo: 'Corpo ou jogador inválido.' };
    }
    if (corpo.saqueado) {
      return { ok: false, motivo: `${corpo.nome} já foi saqueado anteriormente.` };
    }

    let berriesColetados = 0;
    const itensColetados = [];

    if ((corpo.berries || 0) > 0) {
      const rB = this.coletarBerries(mapaId, uid, jogador);
      if (rB.ok) berriesColetados = rB.berriesColetados;
    }

    for (const item of [...(corpo.itens || [])]) {
      const rI = this.coletarItem(mapaId, uid, item.id, jogador);
      if (rI.ok) itensColetados.push(rI.item);
    }

    corpo.saqueado = true;
    this.bus?.emit('saque:atualizado', { mapaId, corpo: structuredClone(corpo) });
    return {
      ok: true,
      berriesColetados,
      itensColetados,
      corpo
    };
  }

  serializar() {
    const mapas = {};
    for (const [mapaId, lista] of this.corposPorMapa.entries()) {
      mapas[mapaId] = structuredClone(lista);
    }
    return { mapas };
  }

  restaurar(dadosSalvos) {
    this.corposPorMapa.clear();
    if (dadosSalvos?.mapas && typeof dadosSalvos.mapas === 'object') {
      for (const [mapaId, lista] of Object.entries(dadosSalvos.mapas)) {
        if (Array.isArray(lista)) {
          this.corposPorMapa.set(mapaId, structuredClone(lista));
        }
      }
    }
  }
}
