import meitoData from '../../data/items/meito_and_seastone.json';

/**
 * Sistema de Forja, Melhorias (+1 a +5), Graus Meito, Revestimento de Kairoseki
 * e Despertar de Lâmina Negra (Black Blade / Kokuto) — D&DF Expanded Handbook.
 */
export class WeaponForgingSystem {
  constructor(inventorySystem = null, equipmentSystem = null, bus = null, dadosCustom = null) {
    this.inventorySystem = inventorySystem;
    this.equipmentSystem = equipmentSystem;
    this.bus = bus;
    const fonte = dadosCustom || meitoData;
    this.graus = structuredClone(fonte.grausArmas || {});
    this.receitas = structuredClone(fonte.receitasForja || []);
    this.nivelMaximoMelhoria = 5;
  }

  obterGrauInfo(grauId = 'comum') {
    return this.graus[grauId] || this.graus.comum || { id: 'comum', nome: 'Comum', bonusDanoGrau: 0, cor: '#94a3b8' };
  }

  listarReceitas() {
    return structuredClone(this.receitas);
  }

  contarMaterial(jogador, itemId) {
    const item = (jogador?.inventario || []).find((i) => i.id === itemId);
    return item ? item.quantidade || 0 : 0;
  }

  consumirMateriais(jogador, requisitos = []) {
    for (const req of requisitos) {
      if (this.contarMaterial(jogador, req.id) < req.quantidade) {
        return { ok: false, motivo: `Material insuficiente: requer ${req.quantidade}x ${req.id}.` };
      }
    }
    for (const req of requisitos) {
      if (this.inventorySystem) {
        this.inventorySystem.removerItem(jogador, req.id, req.quantidade);
      } else {
        const idx = (jogador.inventario || []).findIndex((i) => i.id === req.id);
        if (idx !== -1) {
          jogador.inventario[idx].quantidade -= req.quantidade;
          if (jogador.inventario[idx].quantidade <= 0) jogador.inventario.splice(idx, 1);
        }
      }
    }
    return { ok: true };
  }

  calcularCustoAprimoramento(item) {
    const nivelAtual = item?.nivelForja || 0;
    const proximo = nivelAtual + 1;
    return {
      proximoNivel: proximo,
      custoBerries: proximo * 750,
      materiais: [{ id: 'aco_wano', quantidade: proximo >= 4 ? 2 : 1 }]
    };
  }

  /**
   * Aprimora uma arma ou armadura equipada (+1 até +5), atualizando bônus ativos imediatamente.
   */
  aprimorarEquipamento(jogador, slot = 'arma') {
    const item = jogador?.equipamentos?.[slot];
    if (!item) {
      return { ok: false, motivo: `Nenhum equipamento equipado no slot "${slot}".` };
    }
    if (!['arma', 'armadura'].includes(slot)) {
      return { ok: false, motivo: 'Apenas armas e armaduras podem ser reforjadas (+1 a +5).' };
    }

    const nivelAtual = item.nivelForja || 0;
    if (nivelAtual >= this.nivelMaximoMelhoria) {
      return { ok: false, motivo: `${item.nome} já atingiu o aprimoramento máximo (+${this.nivelMaximoMelhoria}).` };
    }

    const plano = this.calcularCustoAprimoramento(item);
    if ((jogador.berries || 0) < plano.custoBerries) {
      return { ok: false, motivo: `Berries insuficientes (requer ฿ ${plano.custoBerries.toLocaleString('pt-BR')}).` };
    }

    const checkMat = this.consumirMateriais(jogador, plano.materiais);
    if (!checkMat.ok) return checkMat;

    jogador.berries -= plano.custoBerries;
    if (!item.bonus) item.bonus = {};

    item.nivelForja = plano.proximoNivel;
    if (slot === 'arma') {
      item.bonus.dano = (item.bonus.dano || 0) + 2;
    } else if (slot === 'armadura') {
      item.bonus.defesa = (item.bonus.defesa || 0) + 1;
      item.bonus.hpMax = (item.bonus.hpMax || 0) + 4;
      jogador.defesa = (jogador.defesa || 10) + 1;
      jogador.hpMax += 4;
      jogador.hpAtual = Math.min(jogador.hpMax, jogador.hpAtual + 4);
    }

    const nomeBase = item.nomeBase || item.nome.replace(/\s*\+\d+$/, '');
    item.nomeBase = nomeBase;
    item.nome = `${nomeBase} +${item.nivelForja}`;

    this.bus?.emit('forja:equipamento_aprimorado', { slot, item: structuredClone(item) });
    return {
      ok: true,
      item: structuredClone(item),
      mensagem: `⚒️ ${item.nome} reforjado com sucesso! (${slot === 'arma' ? '+2 Dano' : '+1 Defesa e +4 HP Máx'})`
    };
  }

  /**
   * Reveste a ponta/fio da arma equipada com Kairoseki (seguro até para usuários de Akuma no Mi).
   */
  revestirArmaComKairoseki(jogador) {
    const arma = jogador?.equipamentos?.arma;
    if (!arma) return { ok: false, motivo: 'Equipe uma arma antes de aplicar revestimento de Kairoseki.' };
    if (arma.kairoseki) return { ok: false, motivo: `${arma.nome} já possui propriedades de Kairoseki.` };

    const custo = 1800;
    if ((jogador.berries || 0) < custo) {
      return { ok: false, motivo: `Berries insuficientes (requer ฿ ${custo.toLocaleString('pt-BR')}).` };
    }
    const checkMat = this.consumirMateriais(jogador, [{ id: 'minerio_kairoseki', quantidade: 1 }]);
    if (!checkMat.ok) return checkMat;

    jogador.berries -= custo;
    arma.kairoseki = true;
    arma.pontaApenas = true;
    if (!arma.nome.includes('[Kairoseki]')) {
      arma.nome = `${arma.nome} [Kairoseki]`;
    }

    this.bus?.emit('forja:kairoseki_aplicado', { arma: structuredClone(arma) });
    return {
      ok: true,
      arma: structuredClone(arma),
      mensagem: `⛓️ ${arma.nome} foi revestida com Kairoseki! Agora anula Logias e suprime Akuma no Mi.`
    };
  }

  /**
   * Desperta uma arma equipada como Lâmina Negra Permanente (Kokuto / Black Blade).
   * Requer Haki do Armamento ou Nível 6+, arma +3 ou Meito, 1x Pedra de Amolar Lendária e ฿ 5.000.
   */
  despertarLaminaNegra(jogador) {
    const arma = jogador?.equipamentos?.arma;
    if (!arma) return { ok: false, motivo: 'Equipe uma arma para forjar uma Lâmina Negra.' };
    if (arma.laminaNegra) return { ok: false, motivo: `${arma.nome} já é uma Lâmina Negra permanente!` };

    const temArmamento = (jogador?.haki || []).some(
      (h) => h.id === 'haki_armamento' || h.id === 'busoshoku'
    );
    if (!temArmamento && (jogador.nivel || 1) < 6) {
      return { ok: false, motivo: 'Despertar Lâmina Negra requer Haki do Armamento ou Nível 6+.' };
    }
    if ((arma.nivelForja || 0) < 3 && !arma.meito) {
      return { ok: false, motivo: 'A arma precisa ser no mínimo +3 ou uma Lâmina Meito.' };
    }

    const custo = 5000;
    if ((jogador.berries || 0) < custo) {
      return { ok: false, motivo: `Berries insuficientes (requer ฿ ${custo.toLocaleString('pt-BR')}).` };
    }
    const checkMat = this.consumirMateriais(jogador, [{ id: 'pedra_amolar_lendaria', quantidade: 1 }]);
    if (!checkMat.ok) return checkMat;

    jogador.berries -= custo;
    arma.laminaNegra = true;
    arma.ignoraDefesa = (arma.ignoraDefesa || 0) + 3;
    if (!arma.bonus) arma.bonus = {};
    arma.bonus.dano = (arma.bonus.dano || 0) + 5;

    // Eleva 1 Grau Meito se ainda não for Grau Supremo
    const ordemGraus = ['comum', 'wazamono', 'ryo_wazamono', 'o_wazamono', 'saijo_o_wazamono'];
    const idx = ordemGraus.indexOf(arma.grau || 'comum');
    if (idx >= 0 && idx < ordemGraus.length - 1) {
      arma.grau = ordemGraus[idx + 1];
    }
    if (!arma.nome.includes('★')) {
      arma.nome = `★ ${arma.nome} (Lâmina Negra)`;
    }

    this.bus?.emit('forja:lamina_negra_despertada', { arma: structuredClone(arma) });
    return {
      ok: true,
      arma: structuredClone(arma),
      mensagem: `🖤 LÂMINA NEGRA DESPERTADA! ${arma.nome} subiu de grau (+5 Dano, ignora 3 Defesa)!`
    };
  }

  /**
   * Executa uma receita de forja (cria equipamento do Novo Mundo ou reveste casco do navio com Kairoseki).
   */
  executarReceita(jogador, receitaId, shipService = null, shipManager = null) {
    const rec = this.receitas.find((r) => r.id === receitaId);
    if (!rec) return { ok: false, motivo: `Receita desconhecida: ${receitaId}` };

    if ((jogador.berries || 0) < rec.custoBerries) {
      return { ok: false, motivo: `Berries insuficientes (requer ฿ ${rec.custoBerries.toLocaleString('pt-BR')}).` };
    }

    const checkMat = this.consumirMateriais(jogador, rec.materiais || []);
    if (!checkMat.ok) return checkMat;

    jogador.berries -= rec.custoBerries;

    if (rec.tipoEspecial === 'melhoria_navio_kairoseki') {
      const navioSvc = shipService?.obterEstado?.();
      if (navioSvc) {
        if (!navioSvc.melhorias) navioSvc.melhorias = {};
        navioSvc.melhorias.cascoKairoseki = true;
        navioSvc.cascoMax = (navioSvc.cascoMax || 100) + 25;
        navioSvc.cascoAtual = Math.min(navioSvc.cascoMax, (navioSvc.cascoAtual || 100) + 25);
        shipService.notificarAtualizacao?.();
      }
      const navioMgr = shipManager?.obterNavioJogador?.();
      if (navioMgr) {
        if (!navioMgr.melhorias) navioMgr.melhorias = {};
        navioMgr.melhorias.cascoKairoseki = true;
        navioMgr.cascoMax = (navioMgr.cascoMax || 100) + 25;
        navioMgr.cascoAtual = Math.min(navioMgr.cascoMax, (navioMgr.cascoAtual || 100) + 25);
      }
      return {
        ok: true,
        melhoriaNavio: 'cascoKairoseki',
        mensagem: `🚢 Casco revestido com Kairoseki! (+25 Casco Máximo e proteção contra Reis dos Mares)`
      };
    }

    if (this.inventorySystem) {
      this.inventorySystem.adicionarItem(jogador, rec.itemResultadoId, 1);
    }
    this.bus?.emit('forja:receita_concluida', { receita: rec });
    return {
      ok: true,
      itemId: rec.itemResultadoId,
      mensagem: `⚒️ Forja concluída: ${rec.nome}! Item adicionado ao inventário.`
    };
  }
}
