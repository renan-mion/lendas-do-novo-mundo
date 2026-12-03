import underworldData from '../../data/items/underworld_market.json';

/**
 * Gerencia o Mercado Negro do Submundo (Underworld Marketplace) e o sistema oficial
 * de Avaliação de Akuma no Mi (Devil Fruit Appraisal — D&DF Expanded Handbook Cap. 7):
 * - Compra de itens raros clandestinos (Enciclopédia das Akuma no Mi, Frutas Misteriosas,
 *   Dials proibidos, Lâminas Meito e Antídotos lendários)
 * - Avaliação de Akuma no Mi Misteriosas:
 *   • 50% de chance base via Avaliador Clandestino (com taxa por raridade)
 *   • +25% bônus se houver Arqueólogo na tripulação
 *   • 100% garantido e gratuito se o jogador possuir a Enciclopédia das Akuma no Mi
 * - Consumo às cegas ou revenda valorizada no Submundo após avaliação.
 */
export class UnderworldMarketSystem {
  constructor({ devilFruitManager = null, inventorySystem = null, bus = null, dadosCustom = null } = {}) {
    this.devilFruitManager = devilFruitManager;
    this.inventorySystem = inventorySystem;
    this.bus = bus;
    const fonte = dadosCustom || underworldData;
    this.taxaPorRaridade = structuredClone(fonte.taxaAvaliacaoPorRaridade || {});
    this.chanceBaseAvaliador = fonte.chanceBaseAvaliador ?? 0.5;
    this.bonusChanceArqueologo = fonte.bonusChanceArqueologo ?? 0.25;
    this.estoque = structuredClone(fonte.estoqueClandestino || []);
    this.sequenciaFruta = 1;
  }

  vincularServicos({ devilFruitManager = null, inventorySystem = null } = {}) {
    if (devilFruitManager) this.devilFruitManager = devilFruitManager;
    if (inventorySystem) this.inventorySystem = inventorySystem;
  }

  listarOfertas(prestigioScore = 1, jogador = null) {
    return this.estoque
      .filter((o) => {
        if (o.tipo === 'enciclopedia' && jogador?.possuiEnciclopediaAkuma) return false;
        return prestigioScore >= (o.prestigioMinimo || 1);
      })
      .map((o) => structuredClone(o));
  }

  garantirFrutasMisteriosas(jogador) {
    if (!jogador) return [];
    if (!Array.isArray(jogador.frutasMisteriosas)) jogador.frutasMisteriosas = [];
    return jogador.frutasMisteriosas;
  }

  sortearFrutaReal(raridadesAlvo = ['paramecia', 'zoan'], rng = Math.random) {
    const todas = this.devilFruitManager?.registry?.listarTodas?.() || [];
    const filtradas = todas.filter((f) => raridadesAlvo.includes(f.raridade));
    const pool = filtradas.length ? filtradas : todas;
    if (!pool.length) {
      return {
        id: 'gomu_gomu',
        nome: 'Gomu Gomu no Mi',
        categoria: 'Paramecia',
        raridade: 'paramecia',
        valorComercio: 8000
      };
    }
    return structuredClone(pool[Math.floor(rng() * pool.length)]);
  }

  comprarOferta(jogador, ofertaId, opcoes = {}) {
    const prestigioScore = opcoes.prestigioScore ?? 1;
    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const oferta = this.estoque.find((o) => o.id === ofertaId);
    if (!oferta) return { ok: false, motivo: 'Oferta clandestina não encontrada.' };

    if (prestigioScore < (oferta.prestigioMinimo || 1)) {
      return {
        ok: false,
        motivo: `Contatos insuficientes no Submundo (requer Prestígio Pirata ${oferta.prestigioMinimo}+).`
      };
    }

    if (oferta.tipo === 'enciclopedia' && jogador.possuiEnciclopediaAkuma) {
      return { ok: false, motivo: 'Você já possui a Enciclopédia das Akuma no Mi.' };
    }

    const desconto = Math.max(0, Math.min(0.25, opcoes.descontoLojas || 0));
    const precoFinal = Math.round(oferta.preco * (1 - desconto));
    if ((jogador.berries || 0) < precoFinal) {
      return { ok: false, motivo: `Berries insuficientes (requer ฿ ${precoFinal.toLocaleString('pt-BR')}).` };
    }

    jogador.berries -= precoFinal;

    if (oferta.tipo === 'enciclopedia') {
      jogador.possuiEnciclopediaAkuma = true;
      this.bus?.emit('submundo:compra', { oferta: oferta.nome, precoFinal });
      return {
        ok: true,
        precoFinal,
        mensagem: `📖 Você adquiriu a ${oferta.nome}! Agora pode avaliar qualquer Akuma no Mi com 100% de precisão sem taxas!`
      };
    }

    if (oferta.tipo === 'fruta_misteriosa') {
      const frutaReal = this.sortearFrutaReal(oferta.raridadeAlvo, rng);
      const misteriosa = {
        uid: `myst_${this.sequenciaFruta++}`,
        frutaIdReal: frutaReal.id,
        nomeReal: frutaReal.nome,
        categoriaReal: frutaReal.categoria,
        raridadeReal: frutaReal.raridade,
        valorEstimado: Math.max(Math.round(precoFinal * 1.45), frutaReal.valorComercio || 9000),
        avaliada: false,
        tentativasAvaliacao: 0,
        apelidoVisual: `Fruta Espiralada Misteriosa #${this.sequenciaFruta - 1}`
      };
      this.garantirFrutasMisteriosas(jogador).push(misteriosa);
      this.bus?.emit('submundo:fruta_comprada', { uid: misteriosa.uid, precoFinal });
      return {
        ok: true,
        frutaMisteriosa: structuredClone(misteriosa),
        precoFinal,
        mensagem: `🍎 Você adquiriu uma ${misteriosa.apelidoVisual} por ฿ ${precoFinal.toLocaleString('pt-BR')}! Avalie-a no Submundo ou consuma por sua conta e risco.`
      };
    }

    if (oferta.tipo === 'item_catalogo' && oferta.itemId) {
      if (this.inventorySystem) {
        this.inventorySystem.adicionarItem(jogador, oferta.itemId, 1);
      }
      this.bus?.emit('submundo:compra', { oferta: oferta.nome, precoFinal });
      return {
        ok: true,
        itemId: oferta.itemId,
        precoFinal,
        mensagem: `🕶️ Contrabando entregue: ${oferta.nome} adicionado ao inventário!`
      };
    }

    return { ok: false, motivo: 'Tipo de oferta inválido.' };
  }

  /**
   * Avalia uma Akuma no Mi misteriosa (Devil Fruit Appraisal):
   * - Enciclopédia das Akuma no Mi: 100% de acerto e gratuito
   * - Avaliador do Submundo: taxa por raridade, 50% chance base (+25% se houver Arqueólogo na tripulação)
   */
  avaliarFrutaMisteriosa(jogador, uid, opcoes = {}) {
    const lista = this.garantirFrutasMisteriosas(jogador);
    const fruta = lista.find((f) => f.uid === uid);
    if (!fruta) return { ok: false, motivo: 'Fruta misteriosa não encontrada.' };
    if (fruta.avaliada) {
      return {
        ok: true,
        jaAvaliada: true,
        fruta: structuredClone(fruta),
        mensagem: `🍎 Já identificada: ${fruta.nomeReal} (${fruta.categoriaReal} • ${fruta.raridadeReal}).`
      };
    }

    if (jogador.possuiEnciclopediaAkuma) {
      fruta.avaliada = true;
      fruta.tentativasAvaliacao += 1;
      return {
        ok: true,
        sucessoAvaliacao: true,
        custoPago: 0,
        fruta: structuredClone(fruta),
        mensagem: `📖 Enciclopédia consultada! Fruta identificada com 100% de certeza: ${fruta.nomeReal} [${fruta.categoriaReal}] (Valor de revenda: ฿ ${fruta.valorEstimado.toLocaleString('pt-BR')})!`
      };
    }

    const taxa = this.taxaPorRaridade[fruta.raridadeReal] || 1500;
    if ((jogador.berries || 0) < taxa) {
      return { ok: false, motivo: `Berries insuficientes para a taxa de avaliação (requer ฿ ${taxa.toLocaleString('pt-BR')}).` };
    }

    jogador.berries -= taxa;
    fruta.tentativasAvaliacao += 1;
    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const temArqueologo = Boolean(opcoes.temArqueologo);
    const chance = Math.min(0.95, this.chanceBaseAvaliador + (temArqueologo ? this.bonusChanceArqueologo : 0));

    if (rng() <= chance) {
      fruta.avaliada = true;
      return {
        ok: true,
        sucessoAvaliacao: true,
        custoPago: taxa,
        chanceUsada: chance,
        fruta: structuredClone(fruta),
        mensagem: `🔍 Avaliação bem-sucedida (฿ ${taxa.toLocaleString('pt-BR')})! Trata-se da ${fruta.nomeReal} [${fruta.categoriaReal}]!`
      };
    }

    return {
      ok: true,
      sucessoAvaliacao: false,
      custoPago: taxa,
      chanceUsada: chance,
      fruta: structuredClone(fruta),
      mensagem: `❓ O avaliador examinou as espirais (฿ ${taxa.toLocaleString('pt-BR')}), mas não conseguiu confirmar os poderes exatos (${Math.round(chance * 100)}% chance).`
    };
  }

  /**
   * Vende uma Akuma no Mi misteriosa no Submundo (frutas avaliadas rendem 100% do valor estimado;
   * não-avaliadas rendem apenas 60%).
   */
  venderFrutaMisteriosa(jogador, uid) {
    const lista = this.garantirFrutasMisteriosas(jogador);
    const idx = lista.findIndex((f) => f.uid === uid);
    if (idx === -1) return { ok: false, motivo: 'Fruta misteriosa não encontrada.' };

    const fruta = lista.splice(idx, 1)[0];
    const valorVenda = fruta.avaliada ? fruta.valorEstimado : Math.round(fruta.valorEstimado * 0.6);
    jogador.berries = (jogador.berries || 0) + valorVenda;

    return {
      ok: true,
      valorVenda,
      fruta,
      mensagem: `💰 ${fruta.avaliada ? fruta.nomeReal : fruta.apelidoVisual} vendida no Mercado Negro por ฿ ${valorVenda.toLocaleString('pt-BR')}!`
    };
  }

  /**
   * Converte uma fruta misteriosa diretamente em item de Akuma no Mi no inventário (ou consome às cegas).
   */
  consumirFrutaMisteriosa(jogador, uid) {
    const lista = this.garantirFrutasMisteriosas(jogador);
    const idx = lista.findIndex((f) => f.uid === uid);
    if (idx === -1) return { ok: false, motivo: 'Fruta misteriosa não encontrada.' };
    if (jogador.akumaNoMi) {
      return { ok: false, motivo: 'Você já possui uma Akuma no Mi! Comer uma segunda seria fatal.' };
    }

    const fruta = lista[idx];
    if (this.devilFruitManager?.consumptionService) {
      const res = this.devilFruitManager.consumptionService.consumir(jogador, fruta.frutaIdReal, {
        ignorarInventario: true
      });
      if (!res.ok) return res;
      lista.splice(idx, 1);
      return {
        ok: true,
        frutaConsumida: fruta.nomeReal,
        mensagem: `🍎 Você mordeu a fruta misteriosa e despertou a ${fruta.nomeReal} [${fruta.categoriaReal}]!`
      };
    }

    lista.splice(idx, 1);
    return { ok: true, frutaConsumida: fruta.nomeReal, mensagem: `🍎 Você consumiu ${fruta.nomeReal}!` };
  }
}
