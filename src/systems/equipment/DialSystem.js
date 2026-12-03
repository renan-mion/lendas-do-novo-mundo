import dialsData from '../../data/items/dials_catalog.json';

/**
 * Sistema de Dials de Skypiea (D&DF Expanded Handbook Cap. 7):
 * - Gerencia cargas e dano absorvido (Impact Dial / Reject Dial)
 * - Permite postura de absorção contra ataques recebidos
 * - Executa disparo em combate: Breath, Flash, Flame, Jet, Impact, Reject e Storm Dial
 * - Recarrega cargas em descansos curtos/longos.
 */
export class DialSystem {
  constructor(dadosCustom = null) {
    const fonte = dadosCustom || dialsData;
    this.catalogo = structuredClone(fonte.dials || []);
  }

  listarCatalogo() {
    return structuredClone(this.catalogo);
  }

  obterDefinicao(dialId) {
    const d = this.catalogo.find((item) => item.id === dialId);
    return d ? structuredClone(d) : null;
  }

  garantirEstadoDials(entidade) {
    if (!entidade) return {};
    if (!entidade.cargasDials || typeof entidade.cargasDials !== 'object') {
      entidade.cargasDials = {};
    }
    for (const item of entidade.inventario || []) {
      const def = this.obterDefinicao(item.id);
      if (def && !entidade.cargasDials[def.id]) {
        entidade.cargasDials[def.id] = {
          cargasAtuais: def.cargasMax,
          cargasMax: def.cargasMax,
          danoArmazenado: 0
        };
      }
    }
    return entidade.cargasDials;
  }

  listarDialsDisponiveis(entidade) {
    if (!entidade) return [];
    const estado = this.garantirEstadoDials(entidade);
    const idsNoInv = new Set(
      (entidade.inventario || [])
        .filter((i) => (i.quantidade ?? 1) > 0 && this.obterDefinicao(i.id))
        .map((i) => i.id)
    );
    return [...idsNoInv].map((id) => {
      const def = this.obterDefinicao(id);
      const st = estado[id] || { cargasAtuais: def.cargasMax, cargasMax: def.cargasMax, danoArmazenado: 0 };
      return {
        ...def,
        cargasAtuais: st.cargasAtuais,
        danoArmazenado: st.danoArmazenado || 0
      };
    });
  }

  /**
   * Arma um Impact Dial ou Reject Dial para absorver o próximo ataque recebido.
   */
  prepararAbsorcao(unidade, dialId) {
    const def = this.obterDefinicao(dialId);
    if (!def || def.tipoEfeito !== 'absorver_e_descarregar') {
      return { ok: false, motivo: 'Este Dial não possui capacidade de absorção.' };
    }
    const estado = this.garantirEstadoDials(unidade);
    const st = estado[dialId];
    if (!st || st.cargasAtuais <= 0) {
      return { ok: false, motivo: `${def.nome} está sem cargas (descanse para recarregar).` };
    }

    unidade.dialAbsorcaoAtivo = dialId;
    return {
      ok: true,
      dialId,
      mensagem: `${def.icone} ${unidade.nome} ergueu o ${def.nome} pronto para absorver o próximo impacto!`
    };
  }

  /**
   * Chamado quando uma unidade sofre dano em combate com Impact/Reject Dial preparado.
   */
  absorverImpactoRecebido(unidade, danoRecebido) {
    const dialId = unidade?.dialAbsorcaoAtivo;
    if (!dialId || danoRecebido <= 0) {
      return { absorvido: false, danoFinal: danoRecebido, danoGuardado: 0, log: null };
    }

    const def = this.obterDefinicao(dialId);
    const estado = this.garantirEstadoDials(unidade);
    const st = estado[dialId];
    unidade.dialAbsorcaoAtivo = null;

    if (!def || !st || st.cargasAtuais <= 0) {
      return { absorvido: false, danoFinal: danoRecebido, danoGuardado: 0, log: null };
    }

    const espacoRestante = Math.max(0, (def.capacidadeAbsorcao || 30) - (st.danoArmazenado || 0));
    const absorvidoValor = Math.min(danoRecebido, espacoRestante);
    if (absorvidoValor <= 0) {
      return { absorvido: false, danoFinal: danoRecebido, danoGuardado: 0, log: null };
    }

    st.cargasAtuais = Math.max(0, st.cargasAtuais - 1);
    st.danoArmazenado = (st.danoArmazenado || 0) + absorvidoValor;
    const danoFinal = Math.max(0, danoRecebido - absorvidoValor);

    return {
      absorvido: true,
      danoFinal,
      danoGuardado: absorvidoValor,
      danoTotalArmazenado: st.danoArmazenado,
      log: `${def.icone} ${def.nome} absorveu ${absorvidoValor} de dano (Total armazenado: ${st.danoArmazenado}/${def.capacidadeAbsorcao})!`
    };
  }

  /**
   * Dispara um Dial de Skypiea em combate.
   */
  executarDial(usuario, dialId, alvo, unidades = [], knockbackSystem = null) {
    const def = this.obterDefinicao(dialId);
    if (!def) return { sucesso: false, logs: [`Dial desconhecido: ${dialId}`] };

    const estado = this.garantirEstadoDials(usuario);
    const st = estado[dialId];
    if (!st || st.cargasAtuais <= 0) {
      return { sucesso: false, logs: [`${def.nome} está sem cargas! Descanse para recarregar.`] };
    }

    // Jet Dial: buff de movimento (não exige alvo e não gasta ação principal)
    if (def.tipoEfeito === 'impulso_movimento') {
      st.cargasAtuais -= 1;
      const bonusMov = def.bonusMovimento || 3;
      usuario.movimentoRestante = (usuario.movimentoRestante || 0) + bonusMov;
      return {
        sucesso: true,
        dial: def,
        danoTotal: 0,
        alvosImpactados: [],
        logs: [`${def.icone} ${usuario.nome} ativou ${def.nome}! (+${bonusMov} Movimento neste turno • Cargas: ${st.cargasAtuais}/${st.cargasMax})`]
      };
    }

    if (!alvo || alvo.hpAtual <= 0) {
      return { sucesso: false, logs: [`Selecione um inimigo válido dentro do alcance (${def.alcance}) para ${def.nome}.`] };
    }

    const dist = Math.abs(usuario.x - alvo.x) + Math.abs(usuario.y - alvo.y);
    if (dist > (def.alcance || 1)) {
      return { sucesso: false, logs: [`${alvo.nome} está fora do alcance do ${def.nome} (Alcance: ${def.alcance}).`] };
    }

    st.cargasAtuais -= 1;
    usuario.acaoDisponivel = false;
    const logs = [];
    const alvosImpactados = [];

    // Impact / Reject Dial: descarrega energia acumulada + base
    if (def.tipoEfeito === 'absorver_e_descarregar') {
      const armazenado = st.danoArmazenado || 0;
      const mult = def.multiplicadorDescarga || 1;
      const dano = Math.round((def.danoBase + armazenado) * mult);
      st.danoArmazenado = 0;

      alvo.hpAtual = Math.max(0, alvo.hpAtual - dano);
      alvosImpactados.push({ alvo, dano });
      logs.push(
        `${def.icone} ${def.nome.toUpperCase()}! ${usuario.nome} descarregou ${dano} de dano de impacto em ${alvo.nome}${
          armazenado > 0 ? ` (incluindo ${armazenado} absorvido)` : ''
        }!`
      );

      if (def.empurrao && knockbackSystem && alvo.hpAtual > 0) {
        const obterUnidadeEm = (ux, uy) =>
          (unidades || []).find((u) => u.hpAtual > 0 && u.x === ux && u.y === uy) || null;
        const resEmp = knockbackSystem.aplicarEmpurrao(usuario, alvo, def.empurrao, obterUnidadeEm);
        if (Array.isArray(resEmp)) { for (const ev of resEmp) { if (ev?.mensagem) logs.push(ev.mensagem); } } else if (resEmp?.log) { logs.push(resEmp.log); }
      }

      if (def.recuoUsuario && def.recuoUsuario > 0) {
        usuario.hpAtual = Math.max(1, usuario.hpAtual - def.recuoUsuario);
        logs.push(`🩸 Recuo brutal do ${def.nome}: ${usuario.nome} sofreu ${def.recuoUsuario} de dano!`);
      }

      if (alvo.hpAtual === 0) logs.push(`☠️ ${alvo.nome} foi derrotado!`);
      return { sucesso: true, dial: def, danoTotal: dano, alvosImpactados, logs };
    }

    // Storm Dial: dano em área (alvo + inimigos adjacentes)
    if (def.tipoEfeito === 'area_tempestade') {
      const atingidos = unidades.filter(
        (u) =>
          u.lado !== usuario.lado &&
          u.hpAtual > 0 &&
          Math.abs(u.x - alvo.x) + Math.abs(u.y - alvo.y) <= 1
      );
      let soma = 0;
      for (const ini of atingidos) {
        ini.hpAtual = Math.max(0, ini.hpAtual - def.danoBase);
        soma += def.danoBase;
        alvosImpactados.push({ alvo: ini, dano: def.danoBase });
        logs.push(`${def.icone} ${def.nome} atingiu ${ini.nome} causando ${def.danoBase} de dano!`);
        if (ini.hpAtual === 0) logs.push(`☠️ ${ini.nome} foi derrotado!`);
      }
      return { sucesso: true, dial: def, danoTotal: soma, alvosImpactados, logs };
    }

    // Breath / Flash / Flame Dial (alvo único)
    const dano = def.danoBase || 10;
    alvo.hpAtual = Math.max(0, alvo.hpAtual - dano);
    alvosImpactados.push({ alvo, dano });
    logs.push(`${def.icone} ${usuario.nome} disparou ${def.nome} em ${alvo.nome} (${dano} de dano)!`);

    if (def.atordoa && alvo.hpAtual > 0) {
      if (!alvo.status) alvo.status = {};
      alvo.status.atordoado = true;
      logs.push(`✨ ${alvo.nome} ficou cego/atordoado pelo clarão do ${def.nome}!`);
    }
    if (def.empurrao && knockbackSystem && alvo.hpAtual > 0) {
      const obterUnidadeEm = (ux, uy) =>
          (unidades || []).find((u) => u.hpAtual > 0 && u.x === ux && u.y === uy) || null;
        const resEmp = knockbackSystem.aplicarEmpurrao(usuario, alvo, def.empurrao, obterUnidadeEm);
      if (Array.isArray(resEmp)) { for (const ev of resEmp) { if (ev?.mensagem) logs.push(ev.mensagem); } } else if (resEmp?.log) { logs.push(resEmp.log); }
    }
    if (alvo.hpAtual === 0) logs.push(`☠️ ${alvo.nome} foi derrotado!`);

    return { sucesso: true, dial: def, danoTotal: dano, alvosImpactados, logs };
  }

  recarregarDialsDescanso(jogador, tipo = 'curto') {
    const estado = this.garantirEstadoDials(jogador);
    for (const [id, st] of Object.entries(estado)) {
      const def = this.obterDefinicao(id);
      if (!def) continue;
      if (tipo === 'longo') {
        st.cargasAtuais = def.cargasMax;
      } else {
        st.cargasAtuais = Math.min(def.cargasMax, st.cargasAtuais + Math.ceil(def.cargasMax / 2));
      }
    }
  }
}
