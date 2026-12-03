import { NOMES_ATRIBUTOS } from '../../systems/character/CharacterCreationService.js';
import { BountyBoardView } from '../bounty/BountyBoardView.js';

/**
 * Gerencia as abas da gaveta de campanha (Ficha/Progressão, Mochila/Equipamentos,
 * Tripulação, Missões e Reputação) separando apresentação HTML das regras.
 */
export class CampaignDrawerController {
  constructor(app) {
    this.app = app;
    this.abaAtiva = 'ficha';
    this.bountyBoardView = new BountyBoardView();
  }

  iniciar() {
    document.querySelectorAll('.btn-aba-campanha').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.abaAtiva = btn.dataset.aba;
        this.renderizar();
      });
    });

    document.getElementById('btn-toggle-painel-campanha')?.addEventListener('click', () => {
      const box = document.getElementById('gaveta-campanha');
      box?.classList.toggle('oculto');
      this.renderizar();
    });
  }

  renderizar() {
    const container = document.getElementById('conteudo-aba-campanha');
    if (!container) return;

    document.querySelectorAll('.btn-aba-campanha').forEach((b) => {
      b.classList.toggle('ativa', b.dataset.aba === this.abaAtiva);
    });

    if (this.abaAtiva === 'ficha') this.renderizarFicha(container);
    if (this.abaAtiva === 'mochila') this.renderizarMochila(container);
    if (this.abaAtiva === 'tripulacao') this.renderizarTripulacao(container);
    if (this.abaAtiva === 'missoes') this.renderizarMissoes(container);
    if (this.abaAtiva === 'reputacao') this.renderizarReputacao(container);
    if (this.abaAtiva === 'provisoes') this.renderizarProvisoes(container);
    if (this.abaAtiva === 'navegacao') this.renderizarNavegacao(container);
  }

  renderizarFicha(container) {
    const j = this.app.playerService.obterEstado();
    const attrsHtml = Object.entries(j.atributos)
      .map(([k, v]) => {
        const btnPlus = j.pontosAtributoLivres > 0
          ? `<button type="button" class="btn-mini" data-up-attr="${k}">+1</button>`
          : '';
        return `<div><strong>${NOMES_ATRIBUTOS[k]}:</strong> ${v} ${btnPlus}</div>`;
      })
      .join('');

    const raridadeFruta = j.akumaNoMi && this.app.devilFruitManager
      ? this.app.devilFruitManager.registry.obterRaridade(j.akumaNoMi.raridade)?.nome || j.akumaNoMi.categoria
      : j.akumaNoMi?.categoria || '';

    const habilidadesFruta = (j.habilidades || [])
      .filter((h) => h.origem === 'akuma_no_mi')
      .map((h) => h.nome)
      .join(', ');

    const passivosFruta = (j.efeitosPermanentesAkuma || [])
      .map((e) => e.descricao)
      .join('; ');

    const btnZoanHtml = j.akumaNoMi?.transformacao
      ? `<button type="button" class="btn-mini" id="btn-alternar-transformacao-zoan">${j.estadoTransformacao?.ativa ? '🔄 Voltar à Forma Humana' : '🦁 Ativar Forma Zoan'}</button>`
      : '';

    const frutaBlocoHtml = j.akumaNoMi
      ? `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#f59e0b;">
           <strong>🍎 ${j.akumaNoMi.nome}</strong> [${j.akumaNoMi.categoria} • ${raridadeFruta}]<br/>
           <small>Domínio Nv.${j.akumaNoMi.dominio?.nivelAtual || 1}${j.akumaNoMi.despertar?.desbloqueado ? ' • DESPERTADA' : ''} | Natação: Bloqueada</small><br/>
           ${habilidadesFruta ? `<small><strong>Técnicas:</strong> ${habilidadesFruta}</small><br/>` : ''}
           ${passivosFruta ? `<small><strong>Passivos:</strong> ${passivosFruta}</small><br/>` : ''}
           ${btnZoanHtml}
         </div>`
      : `<p style="margin-top:0.4rem"><strong>Akuma no Mi:</strong> Nenhuma (Pode nadar livremente)</p>`;

    const hakiHabs = (j.habilidades || [])
      .filter((h) => h.origem === 'haki')
      .map((h) => h.nome)
      .join(', ');

    const hakiBlocoHtml = (j.haki || []).length > 0
      ? `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#38bdf8;">
           <strong>⚡ Domínio de Haki</strong><br/>
           ${j.haki
             .map(
               (h) =>
                 `<small>• <strong>${h.nome}</strong> — Nv.${h.nivelDominio || 1} (${h.estagioTitulo || 'Iniciado'}) | XP: ${h.xpDominio || 0}</small>`
             )
             .join('<br/>')}
           ${hakiHabs ? `<br/><small><strong>Técnicas de Haki:</strong> ${hakiHabs}</small>` : ''}
         </div>`
      : `<p style="margin-top:0.35rem;"><strong>Haki:</strong> Nenhum (Treine em Dojos ou desperte nos mares)</p>`;

    const subclasseMgr = this.app.subclassManager || this.app.playerService?.subclassManager;
    const featMgr = this.app.featManager || this.app.playerService?.featManager;

    const subracaTag = j.subraca ? ` (${j.subraca.nome})` : '';
    const subclasseTag = j.subclasse ? ` — ${j.subclasse.nome}` : '';

    const identidadeBlocoHtml = (j.background || j.sonho)
      ? `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#f59e0b;">
           ${j.background ? `<strong>📜 Antecedente:</strong> ${j.background.nome} <small>(${j.background.traco?.nome}: ${j.background.traco?.descricao})</small><br/>` : ''}
           ${j.sonho ? `<strong>🌟 Sonho:</strong> ${j.sonho.nome} <small>(${j.sonho.efeitoPassivo})</small>` : ''}
         </div>`
      : '';

    let subclasseBlocoHtml = '';
    if (j.subclasse) {
      subclasseBlocoHtml = `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#a855f7;">
        <strong>⚔️ Subclasse: ${j.subclasse.nome}</strong><br/>
        <small>${j.subclasse.descricao}</small>
      </div>`;
    } else if (subclasseMgr && (j.nivel || 1) >= subclasseMgr.nivelMinimo) {
      const opcoesSub = subclasseMgr.listarPorClasse(j.classe?.id);
      if (opcoesSub.length > 0) {
        subclasseBlocoHtml = `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#a855f7;">
          <strong>⚔️ Escolha sua Subclasse (Nível ${subclasseMgr.nivelMinimo}+):</strong>
          ${opcoesSub
            .map(
              (s) => `<div class="linha-item-lista">
                <div><strong>${s.nome}</strong><br/><small>${s.descricao}</small></div>
                <button type="button" class="btn-mini" data-pick-subclass="${s.id}">Escolher</button>
              </div>`
            )
            .join('')}
        </div>`;
      }
    }

    const talentosAtuais = j.talentos || [];
    const ptsTalento = j.pontosTalentoLivres || 0;
    let talentosBlocoHtml = '';
    if (talentosAtuais.length > 0 || ptsTalento > 0) {
      const listaAtual = talentosAtuais.length
        ? talentosAtuais.map((t) => `<small>• <strong>${t.nome}</strong> — ${t.descricao}</small>`).join('<br/>')
        : '<small>Nenhum talento aprendido ainda.</small>';
      let selecaoTalentosHtml = '';
      if (ptsTalento > 0 && featMgr) {
        const disponiveis = featMgr.listarComElegibilidade(j).filter((f) => f.elegivel);
        selecaoTalentosHtml = `<div style="margin-top:0.35rem; border-top:1px solid #334155; padding-top:0.3rem;">
          <strong>⭐ Pontos de Talento Livres: ${ptsTalento}</strong>
          ${disponiveis
            .slice(0, 6)
            .map(
              (f) => `<div class="linha-item-lista">
                <div><strong>${f.nome}</strong><br/><small>${f.descricao}</small></div>
                <button type="button" class="btn-mini" data-pick-feat="${f.id}">Aprender</button>
              </div>`
            )
            .join('')}
        </div>`;
      }
      talentosBlocoHtml = `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#22c55e;">
        <strong>🎖️ Talentos (Feats)</strong><br/>
        ${listaAtual}
        ${selecaoTalentosHtml}
      </div>`;
    }

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; flex-wrap:wrap;">
        <p style="margin:0;"><strong>${j.nome}</strong> • ${j.raca.nome}${subracaTag} / ${j.classe.nome}${subclasseTag} (Nível ${j.nivel})</p>
        <button type="button" class="btn-mini" id="btn-abrir-editor-aparencia" style="border-color:#f59e0b; color:#fde68a;">🪞 Personalizar Aparência</button>
      </div>
      <p>Pontos Livres: <strong>${j.pontosAtributoLivres || 0}</strong></p>
      <div class="grid-2-compacto">${attrsHtml}</div>
      ${identidadeBlocoHtml}
      ${subclasseBlocoHtml}
      ${talentosBlocoHtml}
      ${frutaBlocoHtml}
      ${hakiBlocoHtml}
    `;

    document.getElementById('btn-abrir-editor-aparencia')?.addEventListener('click', () => {
      this.app.bus?.emit?.('ui:abrir_editor_aparencia', {});
    });

    document.getElementById('btn-alternar-transformacao-zoan')?.addEventListener('click', () => {
      this.app.devilFruitManager?.alternarTransformacao(j);
      this.app.playerService.notificarAtualizacao();
      this.renderizar();
    });

    container.querySelectorAll('[data-up-attr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.playerService.progression.investirPontoAtributo(j, btn.dataset.upAttr);
        this.app.playerService.notificarAtualizacao();
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-pick-subclass]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.playerService.escolherSubclasse(btn.dataset.pickSubclass);
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-pick-feat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.playerService.adquirirTalento(btn.dataset.pickFeat);
        this.renderizar();
      });
    });
  }

  renderizarMochila(container) {
    const j = this.app.playerService.obterEstado();
    const eq = j.equipamentos || {};

    const forgingSys = this.app.forgingSystem;
    const dialSys = this.app.dialSystem || this.app.playerService?.dialSystem;

    const slotsHtml = ['arma', 'armadura', 'acessorio']
      .map((slot) => {
        const item = eq[slot];
        if (!item) return `<div><strong>${slot.toUpperCase()}:</strong> Vazio</div>`;
        const tags = [];
        if (item.grau && item.grau !== 'comum' && forgingSys) {
          const g = forgingSys.obterGrauInfo(item.grau);
          tags.push(`<span style="color:${g.cor}">[${g.nome}]</span>`);
        }
        if (item.kairoseki) tags.push('<span style="color:#38bdf8">[Kairoseki]</span>');
        if (item.laminaNegra) tags.push('<span style="color:#c084fc">[Lâmina Negra]</span>');
        return `<div><strong>${slot.toUpperCase()}:</strong> ${item.nome} ${tags.join(' ')} <button type="button" class="btn-mini" data-unequip="${slot}">Remover</button></div>`;
      })
      .join('');

    const dialsList = dialSys ? dialSys.listarDialsDisponiveis(j) : [];
    const dialsBlocoHtml = dialsList.length
      ? `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#38bdf8;">
           <strong>🐚 Dials de Skypiea</strong><br/>
           ${dialsList
             .map(
               (d) =>
                 `<small>${d.icone} <strong>${d.nome}</strong> — Cargas: ${d.cargasAtuais}/${d.cargasMax}${
                   d.danoArmazenado ? ` • Armazenado: ${d.danoArmazenado}` : ''
                 }</small>`
             )
             .join('<br/>')}
         </div>`
      : '';

    let forjaBlocoHtml = '';
    if (forgingSys) {
      const btnUpArma = eq.arma
        ? `<button type="button" class="btn-mini" data-forge-upgrade="arma">⚒️ Reforjar Arma (+${(eq.arma.nivelForja || 0) + 1})</button>`
        : '';
      const btnUpArmadura = eq.armadura
        ? `<button type="button" class="btn-mini" data-forge-upgrade="armadura">🛡️ Reforjar Armadura (+${(eq.armadura.nivelForja || 0) + 1})</button>`
        : '';
      const btnKairoseki =
        eq.arma && !eq.arma.kairoseki
          ? `<button type="button" class="btn-mini" id="btn-forja-kairoseki">⛓️ Revestir Kairoseki (฿ 1.800)</button>`
          : '';
      const btnLaminaNegra =
        eq.arma && !eq.arma.laminaNegra
          ? `<button type="button" class="btn-mini" id="btn-forja-lamina-negra">🖤 Despertar Lâmina Negra (฿ 5.000)</button>`
          : '';
      const receitasBtns = forgingSys
        .listarReceitas()
        .map(
          (r) =>
            `<div class="linha-item-lista">
               <div><strong>${r.nome}</strong><br/><small>${r.descricao} • ฿ ${r.custoBerries.toLocaleString('pt-BR')}</small></div>
               <button type="button" class="btn-mini" data-forge-recipe="${r.id}">Forjar</button>
             </div>`
        )
        .join('');

      forjaBlocoHtml = `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#f59e0b;">
        <strong>⚒️ Forja & Melhorias do Novo Mundo</strong>
        <div style="display:flex; flex-wrap:wrap; gap:0.25rem; margin:0.3rem 0;">
          ${btnUpArma} ${btnUpArmadura} ${btnKairoseki} ${btnLaminaNegra}
        </div>
        ${receitasBtns}
      </div>`;
    }

    const itensHtml = (j.inventario || []).length === 0
      ? '<p>Mochila vazia. Visite o Armazém na ilha.</p>'
      : j.inventario
          .map((item) => {
            if (item.categoria === 'akuma_no_mi') {
              const confirmando = this.frutaAguardandoConfirmacao === item.frutaId;
              const botoesFruta = confirmando
                ? `<button type="button" class="btn-mini" style="border-color:#ef4444; color:#ef4444;" data-confirm-fruit="${item.frutaId}">Confirmar Consumo</button>
                   <button type="button" class="btn-mini" data-cancel-fruit="${item.frutaId}">Cancelar</button>`
                : `<button type="button" class="btn-mini" data-consume-fruit="${item.frutaId}">🍎 Consumir</button>`;

              return `
                <div class="bloco-sub" style="border-color:#a855f7; margin:0.25rem 0;">
                  <div class="linha-item-lista" style="border:none;">
                    <span>🍎 <strong>${item.nome}</strong></span>
                    <div>${botoesFruta}</div>
                  </div>
                  <small style="color:#c084fc;">Categoria: ${item.categoriaFruta || 'Akuma no Mi'} • Raridade: ${item.raridadeNome || item.raridade}</small><br/>
                  <small>${item.descricao || ''}</small>
                  ${confirmando ? '<br/><small style="color:#f87171;">⚠️ Atenção: O poder é permanente e você perderá a capacidade de nadar!</small>' : ''}
                </div>`;
            }

            const acao = item.slot
              ? `<button type="button" class="btn-mini" data-equip="${item.id}">Equipar</button>`
              : item.categoria === 'consumivel'
              ? `<button type="button" class="btn-mini" data-use="${item.id}">Usar</button>`
              : '';
            return `<div class="linha-item-lista"><span>${item.nome} (x${item.quantidade})</span> ${acao}</div>`;
          })
          .join('');

    container.innerHTML = `
      <div class="bloco-sub">${slotsHtml}</div>
      ${dialsBlocoHtml}
      ${forjaBlocoHtml}
      <div class="bloco-sub" style="margin-top:0.4rem">${itensHtml}</div>
    `;

    container.querySelectorAll('[data-consume-fruit]').forEach((b) => {
      b.addEventListener('click', () => {
        this.frutaAguardandoConfirmacao = b.dataset.consumeFruit;
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-cancel-fruit]').forEach((b) => {
      b.addEventListener('click', () => {
        this.frutaAguardandoConfirmacao = null;
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-confirm-fruit]').forEach((b) => {
      b.addEventListener('click', () => {
        const frutaId = b.dataset.confirmFruit;
        this.frutaAguardandoConfirmacao = null;
        const res = this.app.devilFruitManager?.consumirFruta(j, frutaId);
        if (res?.ok) {
          this.app.playerService.notificarAtualizacao();
          this.app.storage?.salvar({
            cenaAtual: this.app.sceneManager?.cenaAtual || 'ExplorationScene',
            jogador: this.app.playerService.obterEstado(),
            devilFruits: this.app.devilFruitManager.serializar()
          });
        }
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-equip]').forEach((b) => {
      b.addEventListener('click', () => {
        this.app.equipmentSystem?.equipar(j, b.dataset.equip);
        this.app.playerService.notificarAtualizacao();
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-unequip]').forEach((b) => {
      b.addEventListener('click', () => {
        this.app.equipmentSystem?.desequipar(j, b.dataset.unequip);
        this.app.playerService.notificarAtualizacao();
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-use]').forEach((b) => {
      b.addEventListener('click', () => {
        this.app.inventorySystem?.usarConsumivel(j, b.dataset.use);
        this.app.playerService.notificarAtualizacao();
        this.renderizar();
      });
    });
    container.querySelectorAll('[data-forge-upgrade]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = this.app.forgingSystem?.aprimorarEquipamento(j, b.dataset.forgeUpgrade);
        this.app.playerService.notificarAtualizacao();
        if (res?.mensagem || res?.motivo) {
          this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
        }
        this.renderizar();
      });
    });

    document.getElementById('btn-forja-kairoseki')?.addEventListener('click', () => {
      const res = this.app.forgingSystem?.revestirArmaComKairoseki(j);
      this.app.playerService.notificarAtualizacao();
      if (res?.mensagem || res?.motivo) {
        this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
      }
      this.renderizar();
    });

    document.getElementById('btn-forja-lamina-negra')?.addEventListener('click', () => {
      const res = this.app.forgingSystem?.despertarLaminaNegra(j);
      this.app.playerService.notificarAtualizacao();
      if (res?.mensagem || res?.motivo) {
        this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
      }
      this.renderizar();
    });

    container.querySelectorAll('[data-forge-recipe]').forEach((b) => {
      b.addEventListener('click', () => {
        const res = this.app.forgingSystem?.executarReceita(
          j,
          b.dataset.forgeRecipe,
          this.app.shipService,
          this.app.shipManager
        );
        this.app.playerService.notificarAtualizacao();
        if (res?.mensagem || res?.motivo) {
          this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
        }
        this.renderizar();
      });
    });
  }

  renderizarTripulacao(container) {
    const crewSys = this.app.crewSystem;
    const estado = crewSys.obterEstado();
    const jogador = this.app.playerService?.obterEstado?.();
    const reputacao = this.app.reputationSystem?.obterEstado?.();
    const klabSys = this.app.klabautermannSystem;
    const fleetSys = this.app.fleetCommandSystem;
    const ilhasDesc = this.app.islandDiscoveryManager?.listarDescobertas?.()?.length || 0;

    const contextoPrestigio = {
      jogador,
      reputacao,
      ilhasDescobertas: ilhasDesc,
      bonusPrestigioFrota: fleetSys?.prestigioBonusFrota || 0
    };
    const prestigio = crewSys.calcularPrestigio
      ? crewSys.calcularPrestigio(contextoPrestigio)
      : { score: 1, tierAtual: 1, titulo: 'Bando Novato' };
    const modsPapeis = crewSys.obterModificadoresPapeis
      ? crewSys.obterModificadoresPapeis(contextoPrestigio)
      : { habilidadesDesbloqueadas: [], bonusCapacidadeFrota: 0, descontoSalarios: 0, descontoLojas: 0 };
    const folha = crewSys.calcularFolhaPagamento
      ? crewSys.calcularFolhaPagamento(contextoPrestigio)
      : { total: 0 };

    const papeisDisponiveis = crewSys.roleSystem?.listarPapeis?.().filter((r) => r.id !== 'captain') || [];

    const motimHtml = estado.motimAtivo
      ? `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#ef4444; background:rgba(127,29,29,0.25);">
           <strong>🏴‍☠️ MOTIM ATIVO A BORDO!</strong><br/>
           <small>${estado.motimAtivo.mensagem}</small>
           <div style="display:flex; flex-wrap:wrap; gap:0.25rem; margin-top:0.35rem;">
             <button type="button" class="btn-mini" data-mutiny-act="pagar_bonus">💰 Pacificar (฿ ${estado.motimAtivo.custoPacificacao})</button>
             <button type="button" class="btn-mini" data-mutiny-act="discurso_capitao">👑 Discurso do Capitão</button>
             <button type="button" class="btn-mini" data-mutiny-act="expulsar">⚔️ Expulsar Amotinados</button>
           </div>
         </div>`
      : '';

    const klabEstado = klabSys?.obterEstado?.();
    const klabHtml = klabEstado
      ? `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#38bdf8;">
           <strong>👻 Klabautermann: ${klabEstado.estagio.nome}</strong> (Vínculo: ${klabEstado.vinculo}/100)<br/>
           <small>${klabEstado.estagio.descricao}</small><br/>
           <button type="button" class="btn-mini" id="btn-cuidar-navio-klab" style="margin-top:0.25rem;">🔨 Cuidar & Reparar Navio</button>
         </div>`
      : '';

    let frotaHtml = '';
    if (fleetSys) {
      const limiteFrota = fleetSys.calcularLimiteDivisoes(prestigio.score, modsPapeis.bonusCapacidadeFrota || 0);
      const estFrota = fleetSys.obterEstado();
      const divisoesHtml = estFrota.divisoes.length
        ? estFrota.divisoes
            .map(
              (d) => `<div class="linha-item-lista">
                <div><strong>${d.nome}</strong> (${d.classe})<br/><small>Barragem: ${d.poderBarragem} • Missões: ${d.missoesConcluidas}</small></div>
                <button type="button" class="btn-mini" data-fleet-mission="${d.id}">Operação</button>
              </div>`
            )
            .join('')
        : '<small>Nenhuma divisão aliada recrutada.</small>';

      const modelosRecrut =
        limiteFrota > estFrota.divisoes.length
          ? fleetSys
              .listarModelos()
              .slice(0, 2)
              .map(
                (m) =>
                  `<button type="button" class="btn-mini" data-fleet-recruit="${m.id}">⚓ Recrutar ${m.nome} (฿ ${m.custoRecrutamento.toLocaleString('pt-BR')})</button>`
              )
              .join(' ')
          : '';

      frotaHtml = `<div class="bloco-sub" style="margin-top:0.4rem; border-color:#a855f7;">
        <strong>🏴‍☠️ Grande Frota (${estFrota.divisoes.length}/${limiteFrota} Divisões)</strong><br/>
        ${limiteFrota === 0 ? `<small>Desbloqueia no Prestígio Pirata ${fleetSys.prestigioMinimoFrota}+ (Atual: ${prestigio.score}).</small>` : `${divisoesHtml}<div style="margin-top:0.3rem; display:flex; flex-wrap:wrap; gap:0.25rem;">${modelosRecrut}</div>`}
      </div>`;
    }

    const habsResumo = (modsPapeis.habilidadesDesbloqueadas || [])
      .slice(0, 5)
      .map((h) => `<small>• ${h.icone} <strong>${h.nome}</strong> (T${h.tier}): ${h.descricao}</small>`)
      .join('<br/>');

    const listaHtml =
      estado.membros.length === 0
        ? '<p style="margin-top:0.35rem;">Nenhum tripulante recrutado ainda. Visite a Taverna para recrutar aliados.</p>'
        : estado.membros
            .map((m) => {
              const selectOpts = papeisDisponiveis
                .map(
                  (r) =>
                    `<option value="${r.id}" ${m.papelOficialId === r.id ? 'selected' : ''}>${r.icone} ${r.nome}</option>`
                )
                .join('');
              return `
              <div class="linha-item-lista">
                <div>
                  <strong>${m.nome}</strong> ${m.amotinado ? '<span style="color:#ef4444;">[AMOTINADO]</span>' : ''}<br/>
                  <small>Moral: ${m.moral}% • Lealdade: ${m.lealdade ?? m.relacionamento}% • Salário: ฿ ${m.salarioSemanal ?? 280}</small><br/>
                  <select class="select-papel-crew" data-crew-role="${m.id}" style="margin-top:0.2rem; font-size:0.72rem;">
                    ${selectOpts}
                  </select>
                </div>
                ${!m.eventoConcluido ? `<button type="button" class="btn-mini" data-crew-ev="${m.id}">Evento</button>` : '<span>✔</span>'}
              </div>`;
            })
            .join('');

    const acoesSalarioHtml =
      estado.membros.length > 0
        ? `<div style="display:flex; flex-wrap:wrap; gap:0.3rem; margin:0.35rem 0;">
             <button type="button" class="btn-mini" id="btn-pagar-salarios-crew">💰 Pagar Salários (฿ ${folha.total.toLocaleString('pt-BR')})</button>
             <button type="button" class="btn-mini" id="btn-distribuir-saque-crew">🍻 Partilhar Saque (฿ 500)</button>
           </div>`
        : '';

    container.innerHTML = `
      <p>Moral: <strong>${estado.moralGeral}%</strong> • Lealdade: <strong style="color:${estado.statusLealdade?.cor || '#38bdf8'}">${estado.lealdadeMedia ?? 80}% (${estado.statusLealdade?.rotulo || 'Leal'})</strong></p>
      <div class="bloco-sub" style="border-color:#f59e0b;">
        <strong>👑 Prestígio Pirata: ${prestigio.score}/10 — ${prestigio.titulo} (Tier ${prestigio.tierAtual})</strong><br/>
        ${habsResumo || '<small>Recrute tripulantes para ativar habilidades de papel.</small>'}
      </div>
      ${motimHtml}
      ${acoesSalarioHtml}
      ${listaHtml}
      ${klabHtml}
      ${frotaHtml}
    `;

    container.querySelectorAll('[data-crew-ev]').forEach((b) => {
      b.addEventListener('click', () => {
        crewSys.realizarEventoPessoal(b.dataset.crewEv);
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-crew-role]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const res = crewSys.atribuirPapel(sel.dataset.crewRole, sel.value);
        if (res?.mensagem) this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem });
        this.renderizar();
      });
    });

    document.getElementById('btn-pagar-salarios-crew')?.addEventListener('click', () => {
      if (!jogador) return;
      const res = crewSys.pagarSalarios(jogador, contextoPrestigio);
      this.app.playerService?.notificarAtualizacao?.();
      if (res?.mensagem) this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem });
      this.renderizar();
    });

    document.getElementById('btn-distribuir-saque-crew')?.addEventListener('click', () => {
      if (!jogador) return;
      const res = crewSys.distribuirSaque(jogador, 500);
      this.app.playerService?.notificarAtualizacao?.();
      if (res?.mensagem) this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem });
      this.renderizar();
    });

    container.querySelectorAll('[data-mutiny-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!jogador) return;
        const res = crewSys.resolverMotim(btn.dataset.mutinyAct, jogador);
        this.app.playerService?.notificarAtualizacao?.();
        if (res?.mensagem) this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem });
        this.renderizar();
      });
    });

    document.getElementById('btn-cuidar-navio-klab')?.addEventListener('click', () => {
      const navio = this.app.shipManager?.obterNavioJogador?.() || this.app.shipService?.obterEstado?.();
      const bonusCarp = modsPapeis.bonusVinculoKlabautermann || 0;
      const res = klabSys?.cuidarDoNavio(navio, bonusCarp);
      if (this.app.shipManager && this.app.shipService) {
        this.app.shipManager.stateManager?.aplicarNoShipService?.(this.app.shipService);
      }
      if (res?.mensagem) this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem });
      this.renderizar();
    });

    container.querySelectorAll('[data-fleet-recruit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!jogador || !fleetSys) return;
        const res = fleetSys.recrutarDivisao(jogador, btn.dataset.fleetRecruit, {
          prestigioScore: prestigio.score,
          bonusCapacidade: modsPapeis.bonusCapacidadeFrota || 0,
          descontoLojas: modsPapeis.descontoLojas || 0
        });
        this.app.playerService?.notificarAtualizacao?.();
        if (res?.mensagem || res?.motivo) {
          this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
        }
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-fleet-mission]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!fleetSys) return;
        const res = fleetSys.executarMissaoDivisao(
          btn.dataset.fleetMission,
          'patrulha_comercial',
          jogador,
          this.app.shipService
        );
        this.app.playerService?.notificarAtualizacao?.();
        if (res?.mensagem) this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem });
        this.renderizar();
      });
    });
  }

  renderizarMissoes(container) {
    const diario = this.app.questManager.obterDiarioEstruturado();
    const renderGrupo = (tituloSecao, lista, corBorda) => {
      if (!lista.length) return '';
      const cards = lista
        .map((m) => {
          const objs = m.objetivos
            .map((o) => `<li>${o.concluido ? '✅' : '⬜'} ${o.descricao}</li>`)
            .join('');
          const recPartes = [];
          if (m.recompensas?.xp) recPartes.push(`+${m.recompensas.xp} XP`);
          if (m.recompensas?.berries) recPartes.push(`+฿ ${m.recompensas.berries.toLocaleString('pt-BR')}`);
          if (m.recompensas?.fama) recPartes.push(`+${m.recompensas.fama} Fama`);
          const progressoTag =
            m.progressoTotal > 1 ? ` <span class="badge-progresso-quest">(${m.progressoFeito}/${m.progressoTotal})</span>` : '';
          return `
            <div class="bloco-sub" style="border-color:${corBorda};">
              <div><strong>[${m.tipo.toUpperCase()}] ${m.titulo}</strong>${progressoTag}</div>
              ${m.descricao ? `<small style="color:#94a3b8; display:block; margin:0.2rem 0;">${m.descricao}</small>` : ''}
              <ul>${objs}</ul>
              ${recPartes.length ? `<small style="color:#facc15;">Recompensa: ${recPartes.join(' • ')}</small>` : ''}
            </div>`;
        })
        .join('');
      return `<div style="margin-bottom:0.5rem;"><strong style="color:#fde68a;">${tituloSecao}</strong>${cards}</div>`;
    };

    const htmlPrincipais = renderGrupo('⭐ Missões Principais', diario.principais, '#f59e0b');
    const htmlSecundarias = renderGrupo('📜 Missões Secundárias', diario.secundarias, '#475569');
    const htmlConcluidas = renderGrupo(`🏆 Concluídas (${diario.concluidas.length})`, diario.concluidas, '#16a34a');

    if (!htmlPrincipais && !htmlSecundarias && !htmlConcluidas) {
      container.innerHTML = '<p>Nenhuma missão registrada no diário.</p>';
      return;
    }

    container.innerHTML = `${htmlPrincipais}${htmlSecundarias}${htmlConcluidas}`;
  }



  renderizarNavegacao(container) {
    const discMgr = this.app.islandDiscoveryManager;
    const instSys = this.app.navigationInstrumentSystem;
    const tracker = this.app.uniqueEventTracker;
    const ship = this.app.shipService?.obterEstado?.();

    const descobertas = discMgr?.listarDescobertas?.() || [];
    const rotas = discMgr?.diarioRotas || [];
    const eternalPoses = instSys?.listarEternalPoses?.() || [];
    const eventosUnicos = tracker?.listarConcluidos?.() || [];

    const ilhasHtml = descobertas.length
      ? descobertas
          .map(
            (i) =>
              `<li>${i.estado === 'visitada' ? '⚓' : '🗺️'} <strong>${i.nome}</strong> (${i.x}, ${i.y}) — <small>${i.estado.toUpperCase()}</small></li>`
          )
          .join('')
      : '<li>Explore os mares para descobrir novas ilhas.</li>';

    const epHtml = eternalPoses.length
      ? eternalPoses
          .map(
            (ep) => `
            <div class="linha-item-lista">
              <span>🧭 Eternal Pose: <strong>${ep.nomeIlha}</strong></span>
              <button type="button" class="btn-mini" data-equip-ep="${ep.id}">Equipar</button>
            </div>`
          )
          .join('')
      : '<p style="font-size:0.78rem; color:#94a3b8;">Nenhum Eternal Pose adquirido ainda.</p>';

    const rotasHtml = rotas.length
      ? rotas.map((r) => `<li>• ${r.origem} → ${r.destino} (${r.regiao})</li>`).join('')
      : '<li>Nenhuma travessia registrada ainda.</li>';

    const evHtml = eventosUnicos.length
      ? eventosUnicos.slice(-8).reverse().map((e) => `<li>✅ ${e.resumo || `${e.localId}:${e.eventoId}`}</li>`).join('')
      : '<li>Nenhum evento marítimo único concluído ainda.</li>';

    container.innerHTML = `
      <div class="bloco-sub">
        <strong>⛵ Diário de Navegação</strong>
        <p style="font-size:0.78rem; margin:0.2rem 0;">
          Embarcação: <strong>${ship?.nome || 'Nenhuma'}</strong> • Milhas: <strong>${ship?.milhasNavegadas || 0}</strong> • Viagem: <strong>${ship?.horasViagem || 0}h</strong>
        </p>
        <small style="color:#94a3b8;">Instrumentos: Bússola Náutica ✔ • Log Pose: ${instSys?.possuiLogPose ? 'Adquirido ✔' : 'Não adquirido'}</small>
      </div>
      <div class="bloco-sub">
        <strong>🧭 Eternal Poses (${eternalPoses.length})</strong>
        ${epHtml}
      </div>
      <div class="bloco-sub">
        <strong>🏝️ Ilhas Descobertas & Visitadas (${descobertas.length})</strong>
        <ul>${ilhasHtml}</ul>
      </div>
      <div class="bloco-sub">
        <strong>🗺️ Rotas Percorridas (${rotas.length})</strong>
        <ul>${rotasHtml}</ul>
      </div>
      <div class="bloco-sub">
        <strong>📦 Eventos Únicos Concluídos (${eventosUnicos.length})</strong>
        <ul>${evHtml}</ul>
      </div>
    `;

    container.querySelectorAll('[data-equip-ep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        instSys?.selecionarEternalPose(btn.dataset.equipEp);
        this.app.hudController?.navigationHud?.atualizarExibicao?.();
        this.renderizar();
      });
    });
  }

  renderizarProvisoes(container) {
    const j = this.app.playerService.obterEstado();
    const supplyMgr = this.app.supplyManager;
    const fishingMgr = this.app.fishingManager;
    const huntingMgr = this.app.huntingManager;

    if (!supplyMgr) {
      container.innerHTML = '<p>Sistema de provisões indisponível.</p>';
      return;
    }

    const estoque = supplyMgr.obterResumoEstoque(j);
    const localAtual = this.app.sceneManager?.cenaAtual === 'NavigationScene' ? 'navio' : 'cozinha';
    const receitas = supplyMgr.listarReceitasComStatus(j, { localPreparo: localAtual });

    const ingredientesHtml = estoque.ingredientes.length
      ? estoque.ingredientes.map((i) => `<li>• ${i.nome} (x${i.quantidade})</li>`).join('')
      : '<li>Nenhum ingrediente bruto no estoque.</li>';

    const preparadosHtml = estoque.preparados.length
      ? estoque.preparados
          .map(
            (p) => `
            <div class="linha-item-lista">
              <span>🍽️ ${p.nome} (x${p.quantidade})</span>
              <button type="button" class="btn-mini" data-feed-crew="${p.id}">Servir ao Bando</button>
            </div>`
          )
          .join('')
      : '<p>Nenhuma refeição preparada armazenada.</p>';

    const receitasHtml = receitas
      .filter((r) => r.desbloqueada)
      .map(
        (r) => `
        <div class="linha-item-lista">
          <span>🍳 ${r.receita.nome}</span>
          <button type="button" class="btn-mini" data-cook-recipe="${r.receita.id}" ${r.podePreparar ? '' : 'disabled'}>Preparar</button>
        </div>`
      )
      .join('');

    const ilhaId = j.ilhaAtualId || 'foosha_village';
    const pontosPesca = fishingMgr?.listarPontosDisponiveis(ilhaId) || [];
    const pescaHtml = pontosPesca
      .map(
        (pt) =>
          `<button type="button" class="btn-mini" data-fish-spot="${pt.id}">🎣 ${pt.nome}</button>`
      )
      .join(' ');

    const animais = huntingMgr?.listarAnimaisDisponiveis(ilhaId) || [];
    const cacaHtml = animais
      .map(
        (ani) =>
          `<button type="button" class="btn-mini" data-hunt-animal="${ani.animalId}">🏹 Caçar ${ani.nome}</button>`
      )
      .join(' ');

    const medSys = this.app.medicalLogSystem || this.app.playerService?.medicalLogSystem;
    const doencasAtivas = j.doencasAtivas || [];
    const temMedicoBordo = (this.app.crewSystem?.obterEstado?.().membros || []).some(
      (m) => m.papelOficialId === 'doctor' || m.funcao === 'medico'
    );
    const medsNoInv = (j.inventario || []).filter(
      (i) => (i.quantidade ?? 0) > 0 && (i.subcategoria === 'medicamento' || i.curaTodasDoencas || (i.curaDoencas && i.curaDoencas.length))
    );

    const doencasHtml = doencasAtivas.length
      ? doencasAtivas
          .map(
            (d) =>
              `<div class="linha-item-lista">
                 <div><strong style="color:#f87171;">🤒 ${d.nome}</strong> <small>[${d.severidade}]</small><br/><small>${d.descricao}</small></div>
               </div>`
          )
          .join('') +
        `<button type="button" class="btn-mini" id="btn-tratamento-medico-log" style="margin-top:0.25rem;">${
          temMedicoBordo ? '🩺 Tratamento do Médico de Bordo (Grátis)' : '🏥 Tratar na Clínica (฿ 600)'
        }</button>`
      : '<small style="color:#4ade80;">✔ Nenhuma doença ativa. Saúde da tripulação estável.</small>';

    const medsHtml = medsNoInv.length
      ? `<div style="margin-top:0.3rem; border-top:1px solid #334155; padding-top:0.25rem;">
           ${medsNoInv
             .map(
               (m) =>
                 `<button type="button" class="btn-mini" data-use-med="${m.id}">💊 Usar ${m.nome} (x${m.quantidade})</button>`
             )
             .join(' ')}
         </div>`
      : '';

    const blocoMedicoHtml = medSys
      ? `<div class="bloco-sub" style="margin-bottom:0.4rem; border-color:${doencasAtivas.length ? '#ef4444' : '#22c55e'};">
           <strong>🩺 Log Médico & Doenças (${doencasAtivas.length})</strong><br/>
           ${doencasHtml}
           ${medsHtml}
         </div>`
      : '';

    container.innerHTML = `
      ${blocoMedicoHtml}
      <div class="bloco-sub">
        <strong>🍲 Estoque de Comida (${estoque.totalPorcoes} refeição(ões) | ${estoque.totalIngredientes} ingrediente(s))</strong>
        ${preparadosHtml}
      </div>
      <div class="bloco-sub">
        <strong>🍳 Receitas Culinárias (${localAtual === 'navio' ? 'Cozinha do Navio' : 'Cozinha Local'})</strong>
        ${receitasHtml}
      </div>
      <div class="bloco-sub">
        <strong>🧺 Ingredientes Coletados</strong>
        <ul>${ingredientesHtml}</ul>
      </div>
      <div class="bloco-sub">
        <strong>🎣 Pesca & 🏹 Caça na Região</strong><br/>
        <div style="display:flex; flex-wrap:wrap; gap:0.25rem; margin-top:0.25rem;">${pescaHtml} ${cacaHtml}</div>
      </div>
    `;

    container.querySelectorAll('[data-feed-crew]').forEach((btn) => {
      btn.addEventListener('click', () => {
        supplyMgr.alimentarBando(j, btn.dataset.feedCrew);
        this.app.playerService.notificarAtualizacao();
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-cook-recipe]').forEach((btn) => {
      btn.addEventListener('click', () => {
        supplyMgr.prepararAlimento(j, btn.dataset.cookRecipe, { localPreparo: localAtual });
        this.app.playerService.notificarAtualizacao();
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-fish-spot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = fishingMgr.pescar(j, btn.dataset.fishSpot);
        if (res?.mensagem) this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem });
        this.app.playerService.notificarAtualizacao();
        this.renderizar();
      });
    });

    container.querySelectorAll('[data-hunt-animal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = huntingMgr.cacarAnimal(j, btn.dataset.huntAnimal);
        if (res?.mensagem) this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem });
        this.app.playerService.notificarAtualizacao();
        this.renderizar();
      });
    });

    document.getElementById('btn-tratamento-medico-log')?.addEventListener('click', () => {
      const res = medSys?.realizarTratamentoMedico(j, { temMedicoBordo });
      if (res?.mensagem) this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem });
      this.app.playerService.notificarAtualizacao();
      this.renderizar();
    });

    container.querySelectorAll('[data-use-med]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.app.inventorySystem?.usarConsumivel(j, btn.dataset.useMed);
        if (res?.mensagem) this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem });
        this.app.playerService.notificarAtualizacao();
        this.renderizar();
      });
    });
  }

  renderizarReputacao(container) {
    const rep = this.app.reputationSystem.obterEstado();
    const j = this.app.playerService.obterEstado();
    const statusFaccao = j.faccao === 'pirata'
      ? `<p><strong>Recompensa (Bounty):</strong> ฿ ${rep.recompensaBerries.toLocaleString('pt-BR')}</p>`
      : `<p><strong>Patente na Marinha:</strong> ${rep.patenteMarinha}</p>`;

    const ilhaId = j.ilhaAtualId || 'foosha_village';
    const ilhaDef = this.app.islandRegistry?.obter(ilhaId);
    const ilhaEst = this.app.islandStateManager?.obterEstado(ilhaId);
    const regioes = this.app.territoryManager?.listarRegioesDaIlha(ilhaId) || [];

    const blocoTerritorio = ilhaDef && ilhaEst
      ? `<div class="bloco-sub" style="margin-top:0.5rem">
           <strong>🏝️ Domínio: ${ilhaDef.nome}</strong><br/>
           <small>Controle: ${(ilhaEst.faccaoControladora || ilhaDef.faccaoDominante).toUpperCase()} ${ilhaEst.conquistada ? '• CONQUISTADA' : ''}</small><br/>
           <small>Mini Chefes Derrotados: ${ilhaEst.miniChefesDerrotados.length}/${ilhaDef.miniChefes.length} | Regiões: ${regioes.length}</small>
         </div>`
      : '';

    const quadroBountyHtml = this.app.bountyManager
      ? this.bountyBoardView.renderizarQuadro({
          cartazCapitao: this.app.bountyManager.cartazCapitao || this.app.bountyManager.construirDadosCartazCapitao(j),
          cartazesTripulacao: this.app.crewBountyManager?.listarCartazesTripulacao() || [],
          historico: this.app.bountyManager.history.listar(),
          reacaoMundo: this.app.bountyManager.consultarReacaoMundo(j)
        })
      : '';

    const underworldSys = this.app.underworldMarketSystem;
    let blocoSubmundoHtml = '';
    if (underworldSys) {
      const prestigioScore = this.app.crewSystem?.calcularPrestigio?.({
        jogador: j,
        reputacao: rep,
        bonusPrestigioFrota: this.app.fleetCommandSystem?.prestigioBonusFrota || 0
      })?.score || 1;
      const temArqueologo = (this.app.crewSystem?.obterEstado?.().membros || []).some(
        (m) => m.papelOficialId === 'archaeologist' || m.funcao === 'arqueologo'
      );
      const ofertasUw = underworldSys.listarOfertas(prestigioScore, j);
      const misteriosas = j.frutasMisteriosas || [];

      const mistHtml = misteriosas.length
        ? misteriosas
            .map(
              (f) => `<div class="linha-item-lista">
                <div>
                  <strong>🍎 ${f.avaliada ? `${f.nomeReal} [${f.categoriaReal}]` : f.apelidoVisual}</strong><br/>
                  <small>${f.avaliada ? `Avaliada • Valor Submundo: ฿ ${f.valorEstimado.toLocaleString('pt-BR')}` : 'Não avaliada — poderes desconhecidos'}</small>
                </div>
                <div style="display:flex; gap:0.2rem; flex-wrap:wrap;">
                  ${!f.avaliada ? `<button type="button" class="btn-mini" data-uw-appraise="${f.uid}">${j.possuiEnciclopediaAkuma ? '📖 Identificar (100%)' : '🔍 Avaliar'}</button>` : ''}
                  <button type="button" class="btn-mini" data-uw-eat="${f.uid}">🍽️ Comer</button>
                  <button type="button" class="btn-mini" data-uw-sell="${f.uid}">💰 Vender</button>
                </div>
              </div>`
            )
            .join('')
        : '<small>Nenhuma Akuma no Mi misteriosa para avaliar.</small>';

      const ofertasHtml = ofertasUw
        .slice(0, 5)
        .map(
          (o) => `<div class="linha-item-lista">
            <div><strong>${o.nome}</strong><br/><small>${o.descricao}</small></div>
            <button type="button" class="btn-mini" data-uw-buy="${o.id}">฿ ${o.preco.toLocaleString('pt-BR')}</button>
          </div>`
        )
        .join('');

      blocoSubmundoHtml = `<div class="bloco-sub" style="margin-top:0.5rem; border-color:#a855f7;">
        <strong>🕶️ Mercado Negro & Avaliação de Akuma no Mi</strong>
        <small style="display:block; color:#cbd5e1; margin-bottom:0.25rem;">
          Prestígio: ${prestigioScore}/10 • Enciclopédia: ${j.possuiEnciclopediaAkuma ? 'Sim (100%)' : 'Não'} ${temArqueologo ? '• Arqueólogo (+25%)' : ''}
        </small>
        <div style="margin-bottom:0.35rem;">${mistHtml}</div>
        <div style="border-top:1px solid #334155; padding-top:0.3rem;">${ofertasHtml}</div>
      </div>`;
    }

    container.innerHTML = `
      ${statusFaccao}
      <p><strong>Fama Mundial:</strong> ${rep.fama} pts</p>
      <p><strong>Relação com a Marinha:</strong> ${rep.relacaoMarinha}</p>
      <p><strong>Ameaça de Caçadores:</strong> Nível ${rep.nivelAmeacaCacadores}/5</p>
      ${blocoTerritorio}
      ${blocoSubmundoHtml}
      ${quadroBountyHtml}
    `;

    if (underworldSys) {
      const prestigioScore = this.app.crewSystem?.calcularPrestigio?.({
        jogador: j,
        reputacao: rep,
        bonusPrestigioFrota: this.app.fleetCommandSystem?.prestigioBonusFrota || 0
      })?.score || 1;
      const temArqueologo = (this.app.crewSystem?.obterEstado?.().membros || []).some(
        (m) => m.papelOficialId === 'archaeologist' || m.funcao === 'arqueologo'
      );

      container.querySelectorAll('[data-uw-buy]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = underworldSys.comprarOferta(j, btn.dataset.uwBuy, { prestigioScore });
          this.app.playerService.notificarAtualizacao();
          if (res?.mensagem || res?.motivo) {
            this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
          }
          this.renderizar();
        });
      });

      container.querySelectorAll('[data-uw-appraise]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = underworldSys.avaliarFrutaMisteriosa(j, btn.dataset.uwAppraise, { temArqueologo });
          this.app.playerService.notificarAtualizacao();
          if (res?.mensagem || res?.motivo) {
            this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
          }
          this.renderizar();
        });
      });

      container.querySelectorAll('[data-uw-sell]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = underworldSys.venderFrutaMisteriosa(j, btn.dataset.uwSell);
          this.app.playerService.notificarAtualizacao();
          if (res?.mensagem || res?.motivo) {
            this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
          }
          this.renderizar();
        });
      });

      container.querySelectorAll('[data-uw-eat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = underworldSys.consumirFrutaMisteriosa(j, btn.dataset.uwEat);
          this.app.playerService.notificarAtualizacao();
          if (res?.mensagem || res?.motivo) {
            this.app.bus?.emit('ui:log_registrado', { mensagem: res.mensagem || `⚠️ ${res.motivo}` });
          }
          this.renderizar();
        });
      });
    }
  }
}
