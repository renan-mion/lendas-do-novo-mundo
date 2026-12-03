import { EVENTOS_JOGO } from '../../core/EventBus.js';

/**
 * Resolve interações dirigidas por dados de edifícios, interiores,
 * entradas configuradas, baús persistentes e pontos de interesse.
 */
export class BuildingInteractionHandler {
  constructor(playerService, bus, servicosExtras = {}) {
    this.playerService = playerService;
    this.bus = bus;
    this.crewSystem = servicosExtras.crewSystem || null;
    this.inventorySystem = servicosExtras.inventorySystem || null;
    this.hakiSystem = servicosExtras.hakiSystem || null;
    this.transitionManager = servicosExtras.transitionManager || null;
    this.worldState = servicosExtras.worldState || null;
    this.bossManager = servicosExtras.bossManager || null;
    this.territoryManager = servicosExtras.territoryManager || null;
    this.islandStateManager = servicosExtras.islandStateManager || null;
    this.devilFruitManager = servicosExtras.devilFruitManager || null;
    this.hakiManager = servicosExtras.hakiManager || null;
    this.fishingManager = servicosExtras.fishingManager || null;
    this.huntingManager = servicosExtras.huntingManager || null;
    this.supplyManager = servicosExtras.supplyManager || null;
    this.shipManager = servicosExtras.shipManager || null;
    this.shipShopService = servicosExtras.shipShopService || null;
    this.dataLoader = servicosExtras.dataLoader || null;
  }

  criarDialogoPoi(poi, mapaDados, entradaAssociada = null) {
    const dados = poi.interacao || {};
    const jogador = this.playerService.obterEstado();
    const ilhaId = mapaDados.id;

    let dialogo;
    switch (dados.subtipo || poi.tipo) {
      case 'taverna':
        dialogo = this.montarTaverna(poi, dados, ilhaId);
        break;
      case 'dojo':
        dialogo = this.montarDojo(poi, dados, ilhaId);
        break;
      case 'base_marinha':
        dialogo = this.montarBaseMarinha(poi, dados, jogador);
        break;
      case 'porto':
        dialogo = this.montarPorto(poi, dados, mapaDados);
        break;
      case 'estaleiro':
        dialogo = this.montarEstaleiro(poi);
        break;
      case 'loja':
        dialogo = this.montarLoja(poi, dados);
        break;
      case 'bau_tesouro':
        dialogo = this.montarBauTesouro(poi, dados, mapaDados);
        break;
      case 'documento':
        dialogo = this.montarDocumento(poi, dados, mapaDados);
        break;
      case 'passagem_secreta':
        dialogo = this.montarPassagemSecreta(poi, dados, mapaDados);
        break;
      default:
        dialogo = { titulo: poi.nome, texto: 'Local de interesse.', opcoes: [] };
        break;
    }

    this.anexarOpcoesTerritoriais(dialogo, poi, mapaDados);

    if (entradaAssociada && this.transitionManager) {
      dialogo.opcoes.unshift({
        rotulo: `🚪 ${entradaAssociada.rotulo}`,
        executar: () => {
          const res = this.transitionManager.executarEntrada(entradaAssociada, mapaDados);
          return res.ok ? `Entrando em ${entradaAssociada.nomeDestino || 'interior'}...` : res.motivo;
        }
      });
    }

    return dialogo;
  }


  anexarOpcoesTerritoriais(dialogo, poi, mapaDados) {
    if (!this.bossManager || !this.territoryManager || mapaDados.ehInterior) return;
    const ilhaId = mapaDados.id;
    const regiaoInfo = this.territoryManager.obterRegiaoPorPoi(ilhaId, poi.id);
    const ilhaDef = this.bossManager.islandRegistry.obter(ilhaId);
    const ilhaEstado = this.islandStateManager?.obterEstado(ilhaId);

    if (regiaoInfo?.definicao?.miniChefeId) {
      const mcId = regiaoInfo.definicao.miniChefeId;
      const encontroMc = this.bossManager.prepararEncontroMiniChefe(ilhaId, mcId);
      if (encontroMc) {
        dialogo.opcoes.push({
          rotulo: `⚔️ Desafiar Líder Regional: ${encontroMc.unidadesInimigas[0].nome} (Nv.${encontroMc.unidadesInimigas[0].nivel})`,
          iniciaCombate: true,
          executar: () => {
            this.bus?.emit(EVENTOS_JOGO.COMBATE_SOLICITADO, {
              tipoEncontro: 'mini_chefe',
              encontroDados: encontroMc,
              origem: poi.id
            });
            return `Confronto regional iniciado em ${regiaoInfo.definicao.nome}!`;
          }
        });
      }
    }

    if (
      ilhaDef?.areaConfrontoFinal?.poiId === poi.id &&
      !ilhaEstado?.chefePrincipalDerrotado
    ) {
      const encontroChefe = this.bossManager.prepararEncontroChefePrincipal(ilhaId);
      if (encontroChefe) {
        const qtdSuportes = encontroChefe.suportesAtivos.miniChefesAtivos.length;
        dialogo.opcoes.push({
          rotulo: `👑 Confronto Final: ${ilhaDef.chefePrincipal.nome} (Nv.${ilhaDef.nivelChefe} • ${qtdSuportes} suporte(s) ativo(s))`,
          iniciaCombate: true,
          executar: () => {
            this.bus?.emit(EVENTOS_JOGO.COMBATE_SOLICITADO, {
              tipoEncontro: 'chefe_principal',
              encontroDados: encontroChefe,
              origem: poi.id
            });
            return `Confronto decisivo pelo domínio de ${ilhaDef.nome}!`;
          }
        });
      }
    }
  }

  montarDocumento(poi, dados, mapaDados) {
    const jaLido = poi.coletado || Boolean(this.worldState?.foiObjetoColetado(mapaDados.id, poi.id));
    return {
      titulo: `📜 ${poi.nome}`,
      texto: dados.textoDocumento || 'Documento antigo encontrado nesta área.',
      opcoes: jaLido
        ? []
        : [
            {
              rotulo: `Registrar anotações (+${dados.xpLeitura || 20} XP)`,
              unica: true,
              executar: () => {
                poi.coletado = true;
                this.worldState?.marcarObjetoColetado(mapaDados.id, poi.id);
                this.playerService.concederXp(dados.xpLeitura || 20);
                this.bus?.emit(EVENTOS_JOGO.INTERACAO_EXECUTADA, {
                  tipo: 'poi_coletado',
                  poiColetadoId: poi.id
                });
                return `Anotações registradas no diário! (+${dados.xpLeitura || 20} XP)`;
              }
            }
          ]
    };
  }

  montarPassagemSecreta(poi, dados, mapaDados) {
    const jaExplorada = poi.coletado || Boolean(this.worldState?.foiObjetoColetado(mapaDados.id, poi.id));
    if (jaExplorada) {
      return {
        titulo: `🕳️ ${poi.nome}`,
        texto: 'Você já vasculhou este atalho escondido.',
        opcoes: []
      };
    }
    return {
      titulo: `🕳️ ${poi.nome}`,
      texto: 'Uma passagem estreita oculta entre as rochas revela suprimentos escondidos.',
      opcoes: [
        {
          rotulo: 'Vasculhar passagem secreta',
          unica: true,
          executar: () => {
            poi.coletado = true;
            this.worldState?.marcarObjetoColetado(mapaDados.id, poi.id);
            const berries = dados.recompensaBerries || 300;
            this.playerService.obterEstado().berries += berries;
            this.playerService.notificarAtualizacao();
            this.bus?.emit(EVENTOS_JOGO.INTERACAO_EXECUTADA, {
              tipo: 'poi_coletado',
              poiColetadoId: poi.id
            });
            return `Você encontrou uma reserva secreta com +฿ ${berries}!`;
          }
        }
      ]
    };
  }

  montarBauTesouro(poi, dados, mapaDados) {
    const jaColetado =
      poi.coletado || Boolean(this.worldState?.foiObjetoColetado(mapaDados.id, poi.id));

    if (jaColetado) {
      return {
        titulo: `📦 ${poi.nome}`,
        texto: 'Este baú já foi aberto e coletado anteriormente.',
        opcoes: []
      };
    }

    return {
      titulo: `🎁 ${poi.nome}`,
      texto: 'Um baú lacrado aguarda no interior deste local.',
      opcoes: [
        {
          rotulo: 'Abrir baú e coletar conteúdo',
          unica: true,
          executar: () => {
            poi.coletado = true;
            this.worldState?.marcarObjetoColetado(mapaDados.id, poi.id);
            this.bus?.emit(EVENTOS_JOGO.INTERACAO_EXECUTADA, {
              tipo: 'poi_coletado',
              poiColetadoId: poi.id,
              atividade: `${mapaDados.id}:${poi.id}`
            });
            const jogador = this.playerService.obterEstado();
            const berries = dados.recompensaBerries || 250;
            jogador.berries += berries;
            if (dados.recompensaItemId && this.inventorySystem) {
              this.inventorySystem.adicionarItem(jogador, dados.recompensaItemId, 1);
            }
            let extraFrutaMsg = '';
            if (dados.contemAkumaNoMi && this.devilFruitManager) {
              const resFruta = this.devilFruitManager.acquisitionManager.obterDeBauOuSegredo(
                jogador,
                {
                  ilhaId: mapaDados.id,
                  marId: mapaDados.mar || 'east_blue',
                  nivelIlha: mapaDados.nivelRecomendado || 1,
                  frutaIdForcada: dados.frutaIdForcada || null,
                  metodo: 'bau_especial',
                  origem: poi.id
                }
              );
              if (resFruta) {
                extraFrutaMsg = ` Você encontrou uma misteriosa ${resFruta.fruta.nome}!`;
              }
            }
            this.playerService.notificarAtualizacao();
            return `Você coletou +฿ ${berries}${dados.recompensaItemId ? ' e um item especial!' : '!'}${extraFrutaMsg}`;
          }
        }
      ]
    };
  }

  montarTaverna(poi, dados, ilhaId) {
    const jaOuviu = this.playerService.jaConcluiuAtividade(ilhaId, dados.atividadeUnicaId);
    const opcoes = [
      {
        rotulo: `Descansar e comer carne (Recupera HP e Energia - ฿ ${dados.custoDescanso || 500})`,
        executar: () => {
          const custo = dados.custoDescanso || 500;
          if (!this.playerService.gastarBerries(custo)) {
            return 'Berries insuficientes para o banquete.';
          }
          const est = this.playerService.obterEstado();
          this.playerService.recuperarRecursos({ hp: est.hpMax, energia: est.energiaMax });
          return 'Banquete completo! HP e Energia totalmente restaurados.';
        }
      }
    ];

    if (!jaOuviu && dados.atividadeUnicaId) {
      opcoes.push({
        rotulo: `Ouvir rumores dos navegadores (+${dados.xpUnico || 30} XP • Único)`,
        unica: true,
        executar: () => {
          this.playerService.marcarAtividadeConcluida(ilhaId, dados.atividadeUnicaId);
          this.playerService.concederXp(dados.xpUnico || 30);
          this.bus?.emit(EVENTOS_JOGO.INTERACAO_EXECUTADA, { atividade: `${ilhaId}:${dados.atividadeUnicaId}` });
          return dados.textoRumor || 'Você ouviu rumores valiosos!';
        }
      });
    }

    const candidatos = this.crewSystem?.listarDisponiveisNaIlha(ilhaId) || [];
    candidatos.forEach((cand) => {
      opcoes.push({
        rotulo: `🤝 Recrutar ${cand.nome} [${cand.funcao.toUpperCase()}] (฿ ${cand.custoRecrutamento})`,
        unica: true,
        executar: () => {
          const res = this.crewSystem.recrutar(this.playerService.obterEstado(), cand.id);
          this.playerService.notificarAtualizacao();
          return res.mensagem;
        }
      });
    });

    if (this.supplyManager) {
      const receitas = this.supplyManager.listarReceitasComStatus(this.playerService.obterEstado(), {
        localPreparo: 'cozinha'
      });
      for (const item of receitas.filter((r) => r.desbloqueada)) {
        opcoes.push({
          rotulo: `🍳 Cozinhar na Taverna: ${item.receita.nome}`,
          executar: () => {
            const res = this.supplyManager.prepararAlimento(
              this.playerService.obterEstado(),
              item.receita.id,
              { localPreparo: 'cozinha' }
            );
            this.playerService.notificarAtualizacao();
            return res.ok ? res.mensagem : res.motivo;
          }
        });
      }
    }

    return {
      titulo: `🍺 ${poi.nome}`,
      texto: dados.textoAmbiente || 'Um lugar movimentado para descansar e recrutar aliados.',
      opcoes
    };
  }

  montarDojo(poi, dados, ilhaId) {
    const jaTreinou = this.playerService.jaConcluiuAtividade(ilhaId, dados.atividadeUnicaId);
    const opcoes = [];

    if (!jaTreinou && dados.atividadeUnicaId) {
      opcoes.push({
        rotulo: `Treinar intensivamente (+${dados.xpUnico} XP, -${dados.custoEnergiaTreino} Energia • Único)`,
        unica: true,
        executar: () => {
          if (!this.playerService.gastarEnergia(dados.custoEnergiaTreino)) {
            return 'Energia insuficiente para treinar agora.';
          }
          this.playerService.marcarAtividadeConcluida(ilhaId, dados.atividadeUnicaId);
          this.playerService.concederXp(dados.xpUnico);
          this.bus?.emit(EVENTOS_JOGO.INTERACAO_EXECUTADA, { atividade: `${ilhaId}:${dados.atividadeUnicaId}` });
          return `Treinamento concluído no dojo! (+${dados.xpUnico} XP)`;
        }
      });
    }

    opcoes.push({
      rotulo: `Meditar no tatame (+${dados.recuperacaoMeditacao || 20} Energia)`,
      executar: () => {
        this.playerService.recuperarRecursos({ energia: dados.recuperacaoMeditacao || 20 });
        return `Sua energia foi restaurada em +${dados.recuperacaoMeditacao || 20}.`;
      }
    });

    return {
      titulo: `🥋 ${poi.nome}`,
      texto: dados.textoAmbiente || 'Área dedicada ao aperfeiçoamento marcial e espiritual.',
      opcoes
    };
  }

  montarBaseMarinha(poi, dados, jogador) {
    const ehPirata = jogador.faccao === 'pirata';
    return {
      titulo: `🏛️ ${poi.nome}`,
      texto: ehPirata
        ? 'Sentinelas da Marinha vigiam o perímetro com cartazes de procurado!'
        : 'Oficiais da Marinha oferecem suporte e suprimentos oficiais.',
      opcoes: ehPirata
        ? [
            {
              rotulo: '⚔️ Desafiar a guarnição da Marinha',
              iniciaCombate: true,
              executar: () => {
                this.bus?.emit(EVENTOS_JOGO.COMBATE_SOLICITADO, {
                  tipoEncontro: dados.encontroPirata || 'patrulha_marinha',
                  origem: poi.id
                });
                return 'Combate tático solicitado contra a patrulha da Marinha!';
              }
            }
          ]
        : [
            {
              rotulo: `Reabastecer suprimentos oficiais (+${dados.suprimentosOficiais}% Suprimentos)`,
              executar: () => {
                this.playerService.recuperarRecursos({ suprimentos: dados.suprimentosOficiais });
                return `Suprimentos oficiais carregados (+${dados.suprimentosOficiais}%).`;
              }
            }
          ]
    };
  }

  montarPorto(poi, dados, mapaDados) {
    return {
      titulo: `⛵ ${poi.nome}`,
      texto: this.shipManager && !this.shipManager.possuiNavioAdquirido()
        ? 'O píer está movimentado. Visite o Estaleiro abaixo para adquirir sua primeira embarcação antes de zarpar!'
        : 'Sua embarcação está atracada no píer, pronta para navegar pelos mares.',
      opcoes: [
        {
          rotulo: '⚓ Abrir Estaleiro (Comprar / Trocar Embarcação)',
          executar: () => {
            this.bus?.emit('ui:abrir_estaleiro', { origem: poi.id });
            return 'Abrindo o Estaleiro Naval...';
          }
        },
        {
          rotulo: `Comprar provisões navais (+${dados.qtdSuprimentos}% Suprimentos - ฿ ${dados.custoSuprimentos})`,
          executar: () => {
            if (!this.playerService.gastarBerries(dados.custoSuprimentos)) {
              return 'Berries insuficientes para comprar provisões.';
            }
            this.playerService.recuperarRecursos({ suprimentos: dados.qtdSuprimentos });
            return `Porão reabastecido com +${dados.qtdSuprimentos}% de suprimentos!`;
          }
        },
        ...(this.fishingManager
          ? this.fishingManager.listarPontosDisponiveis(mapaDados.id).map((spot) => ({
              rotulo: `🎣 Pescar em ${spot.nome} (-${spot.custoEnergia} Energia)`,
              executar: () => {
                const res = this.fishingManager.pescar(this.playerService.obterEstado(), spot.id);
                this.playerService.notificarAtualizacao();
                return res.ok ? res.mensagem : res.motivo;
              }
            }))
          : []),
        ...(this.huntingManager
          ? this.huntingManager.listarAnimaisDisponiveis(mapaDados.id, mapaDados.bioma).map((ani) => ({
              rotulo: `🏹 Rastrear e Caçar: ${ani.nome} (Nv.${ani.nivel})`,
              executar: () => {
                const res = this.huntingManager.cacarAnimal(this.playerService.obterEstado(), ani.animalId);
                this.playerService.notificarAtualizacao();
                return res.ok ? res.mensagem : res.motivo;
              }
            }))
          : []),
        ...(this.supplyManager
          ? [
              {
                rotulo: '📦 Entregar 1 Espetinho de Sardinha Grelhada ao Porto',
                executar: () => {
                  const res = this.supplyManager.entregarSuprimentos(
                    this.playerService.obterEstado(),
                    poi.id,
                    'prato_peixe_grelhado',
                    1
                  );
                  this.playerService.notificarAtualizacao();
                  return res.ok ? res.mensagem : res.motivo;
                }
              }
            ]
          : []),
        {
          rotulo: '🧭 Zarpar para o Mapa-Múndi Oceânico',
          executar: () => {
            const est = this.playerService.obterEstado();
            if (this.shipManager && !this.shipManager.possuiNavioAdquirido() && !est.possuiNavio) {
              return 'Você ainda não possui um barco! Compre sua primeira embarcação no Estaleiro do Porto.';
            }
            if (est.suprimentos <= 0) {
              return 'Sem suprimentos para zarpar! Compre provisões primeiro.';
            }
            const mundo = this.dataLoader?.cache?.mundo;
            const ilhaRef = (mundo?.ilhas || []).find((i) => i.id === mapaDados.id);
            const marRef = mundo?.mares?.[est.marOrigem || 'east_blue'];
            const coordSaida =
              dados.destinoOceano ||
              (ilhaRef && typeof ilhaRef.x === 'number' && typeof ilhaRef.y === 'number'
                ? { x: ilhaRef.x, y: ilhaRef.y }
                : null) ||
              marRef?.porto_saida || { x: 185, y: 22 };
            this.bus?.emit(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, {
              origemIlhaId: mapaDados.id,
              destinoTipo: 'oceano',
              destinoCoord: coordSaida
            });
            return 'Velas içadas! Partindo para o oceano...';
          }
        }
      ]
    };
  }


  montarEstaleiro(poi) {
    return {
      titulo: `⚓ ${poi.nome}`,
      texto: 'Carpinteiros navais negociam embarcações prontas para enfrentar o East Blue e a Grand Line.',
      opcoes: [
        {
          rotulo: '⛵ Ver Catálogo de Embarcações à Venda',
          executar: () => {
            this.bus?.emit('ui:abrir_estaleiro', { origem: poi.id });
            return 'Catálogo do Estaleiro Naval aberto!';
          }
        }
      ]
    };
  }

  montarLoja(poi, dados) {
    const itensLoja = [
      ...(dados.itens || []),
      { id: 'espada_cutelo', nome: 'Cutelo de Ferro Pirata', preco: 900, descricao: 'Arma (+4 Dano, +1 Força)' },
      { id: 'sobretudo_capitao', nome: 'Sobretudo Reforçado', preco: 1200, descricao: 'Armadura (+2 Defesa, +6 HP)' },
      { id: 'aco_wano', nome: 'Lingote de Aço Wano', preco: 900, descricao: 'Material de Forja (+1 a +5)' },
      { id: 'minerio_kairoseki', nome: 'Minério de Kairoseki', preco: 1600, descricao: 'Material de Pedra do Mar (Revestimento/Forja)' },
      { id: 'dial_impact', nome: 'Impact Dial', preco: 3200, descricao: 'Dial de Skypiea (Absorve até 30 dano e descarrega)' },
      { id: 'dial_flame', nome: 'Flame Dial', preco: 2400, descricao: 'Dial de Skypiea (Rajada flamejante alcance 4)' },
      { id: 'tonico_citrico', nome: 'Tônico Cítrico Antiescorbuto', preco: 350, descricao: 'Cura Escorbuto/Enjoo + 10 HP' },
      { id: 'soro_antibiotico', nome: 'Soro Antibiótico da Grand Line', preco: 850, descricao: 'Cura Doença Azul, Calafrios e Febre da Árvore' },
      { id: 'antidoto_kestia', nome: 'Antídoto Kestia Especial', preco: 1600, descricao: 'Cura Doença dos Cinco Dias e Febre do Imperador' }
    ];

    const opcoesItens = itensLoja.map((item) => ({
      rotulo: `Comprar ${item.nome} (฿ ${item.preco}) — ${item.descricao}`,
      executar: () => {
        if (!this.playerService.gastarBerries(item.preco)) {
          return `Berries insuficientes para comprar ${item.nome}.`;
        }
        const jogador = this.playerService.obterEstado();
        if (this.inventorySystem && this.inventorySystem.obterDefinicaoItem(item.id)) {
          this.inventorySystem.adicionarItem(jogador, item.id, 1);
          this.playerService.notificarAtualizacao();
          return `${item.nome} adicionado ao inventário!`;
        }
        this.playerService.adicionarItem(item);
        return `Você comprou ${item.nome}!`;
      }
    }));

    if (dados.mercadorEspecializadoAkuma && this.devilFruitManager) {
      const ofertasFrutas = this.devilFruitManager.acquisitionManager.purchaseService.listarOfertasVendedor(
        dados,
        this.devilFruitManager.acquisitionManager.obterIdsJaObtidos()
      );
      for (const ofr of ofertasFrutas) {
        opcoesItens.push({
          rotulo: `🍎 Comprar ${ofr.fruta.nome} [${ofr.fruta.categoria}] (฿ ${ofr.precoFinal.toLocaleString('pt-BR')})`,
          unica: true,
          executar: () => {
            const res = this.devilFruitManager.acquisitionManager.comprarDeVendedor(
              this.playerService.obterEstado(),
              ofr.fruta.id,
              dados
            );
            this.playerService.notificarAtualizacao();
            return res.ok ? res.mensagem : res.motivo;
          }
        });
      }
    }

    return {
      titulo: `🏪 ${poi.nome}`,
      texto: 'Mercadorias locais disponíveis:',
      opcoes: opcoesItens
    };
  }
}
