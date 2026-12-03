import devConfigData from '../../data/config/dev_mode.json';
import { CHAVES_CENAS } from '../../core/SceneManager.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { SpawnValidator } from '../../world/maps/SpawnValidator.js';

/**
 * Gerenciador central do Modo Desenvolvedor.
 * Controla ativação/desativação por configuração, backup isolado do estado do jogador
 * (para não corromper saves normais), manipulação de Haki/Akuma no Mi/Progressão,
 * teletransporte direto para mapas/interiores/POIs/coordenadas e debug visual.
 */
export class DevModeManager {
  constructor(app, bus = null, configCustom = null) {
    this.app = app;
    this.bus = bus;
    this.config = structuredClone(configCustom || devConfigData);

    this.ativo = false;
    this.snapshotOriginalJogador = null;
    this.posicaoAnterior = null;
    this.spawnValidator = new SpawnValidator();
    this.overlaysDebug = {
      coordenadas: false,
      colisoes: false,
      interacoes: false,
      identificadores: false
    };
  }

  estaPermitido() {
    if (this.config.modoProducaoBloqueado) return false;
    return Boolean(this.config.habilitado);
  }

  alternarModo(forcarEstado = null) {
    if (!this.estaPermitido()) {
      this.ativo = false;
      return false;
    }

    const proximo = forcarEstado !== null ? Boolean(forcarEstado) : !this.ativo;
    if (proximo === this.ativo) return this.ativo;

    this.ativo = proximo;
    if (this.ativo) {
      this.capturarSnapshotSeguranca();
    }

    this.bus?.emit('dev:modo_alterado', {
      ativo: this.ativo,
      overlaysDebug: { ...this.overlaysDebug }
    });
    return this.ativo;
  }

  capturarSnapshotSeguranca() {
    const jogador = this.app?.playerService?.obterEstado?.();
    if (jogador && !this.snapshotOriginalJogador) {
      this.snapshotOriginalJogador = structuredClone(jogador);
    }
  }

  restaurarEstadoAnteriorJogador() {
    if (!this.snapshotOriginalJogador || !this.app?.playerService) {
      return { ok: false, motivo: 'Nenhum snapshot de segurança capturado.' };
    }
    const restaurado = structuredClone(this.snapshotOriginalJogador);
    this.app.playerService.definirEstado(restaurado);
    this.snapshotOriginalJogador = null;
    this.bus?.emit('dev:estado_restaurado', { jogador: restaurado });
    return { ok: true };
  }

  // --------------------------------------------------------------------------
  // Ferramentas de Haki (usa HakiManager oficial, sem tipos fictícios)
  // --------------------------------------------------------------------------
  listarTiposHaki() {
    return this.app?.hakiManager?.listarTipos?.() || [];
  }

  definirHaki(hakiId, habilitado = true, nivelDominio = 1) {
    const jogador = this.app?.playerService?.obterEstado?.();
    const hakiMgr = this.app?.hakiManager;
    if (!jogador || !hakiMgr) return { ok: false, motivo: 'HakiManager indisponível.' };

    this.capturarSnapshotSeguranca();
    if (!Array.isArray(jogador.haki)) jogador.haki = [];

    if (!habilitado) {
      jogador.haki = jogador.haki.filter((h) => h.id !== hakiId);
      jogador.habilidades = (jogador.habilidades || []).filter(
        (hab) => !(hab.origem === 'haki' && hakiMgr.registry.obterHabilidade(hab.id)?.requisitos?.hakiId === hakiId)
      );
      this.app.playerService.notificarAtualizacao();
      return { ok: true, habilitado: false };
    }

    if (!hakiMgr.possuiHaki(jogador, hakiId)) {
      if (hakiId === 'haki_rei') {
        hakiMgr.unlockResolver.desbloquear(jogador, 'haki_rei', {
          viaDespertarRei: true,
          ignorarRequisitosNivel: true,
          origem: 'dev_mode'
        });
      } else {
        hakiMgr.despertarPorTreinamento(jogador, hakiId, 'dev_mode', { ignorarRequisitosNivel: true });
      }
    }

    const instancia = hakiMgr.obterHakiJogador(jogador, hakiId);
    const nivelDesejado = Math.max(1, Math.min(5, Number(nivelDominio) || 1));
    if (instancia) {
      const cfg = hakiMgr.registry.obterConfiguracaoNivel(hakiId, nivelDesejado);
      instancia.nivelDominio = nivelDesejado;
      instancia.estagioTitulo = cfg.titulo || instancia.estagioTitulo;
      instancia.atributosAtivos = structuredClone(cfg);
      hakiMgr.abilityResolver.desbloquearHabilidadesDisponiveis(jogador);
    }

    this.app.playerService.notificarAtualizacao();
    return { ok: true, habilitado: true, haki: instancia };
  }

  // --------------------------------------------------------------------------
  // Ferramentas de Akuma no Mi (usa DevilFruitManager oficial)
  // --------------------------------------------------------------------------
  listarAkumaNoMi() {
    return this.app?.devilFruitManager?.registry?.listarTodas?.() || [];
  }

  concederOuTrocarAkumaNoMi(frutaId, nivelDominio = 1) {
    const jogador = this.app?.playerService?.obterEstado?.();
    const dfMgr = this.app?.devilFruitManager;
    if (!jogador || !dfMgr) return { ok: false, motivo: 'DevilFruitManager indisponível.' };

    this.capturarSnapshotSeguranca();

    if (!frutaId) {
      return this.removerAkumaNoMi();
    }

    const mesmaFruta = jogador.akumaNoMi?.id === frutaId;
    if (!mesmaFruta) {
      if (jogador.akumaNoMi) {
        this.removerAkumaNoMi();
      }
      const res = dfMgr.consumirFruta(jogador, frutaId, { ignorarConfirmacao: true });
      if (!res.ok) return res;
    }

    if (jogador.akumaNoMi?.dominio) {
      const maxNv = jogador.akumaNoMi.dominio.nivelMaximo || 5;
      const nv = Math.max(1, Math.min(maxNv, Number(nivelDominio) || 1));
      jogador.akumaNoMi.dominio.nivelAtual = nv;
      dfMgr.abilityResolver.sincronizarTecnicasPorDominio(jogador, jogador.akumaNoMi);
    }

    this.app.playerService.notificarAtualizacao();
    return { ok: true, fruta: jogador.akumaNoMi };
  }

  removerAkumaNoMi() {
    const jogador = this.app?.playerService?.obterEstado?.();
    if (!jogador) return { ok: false };

    this.capturarSnapshotSeguranca();
    jogador.akumaNoMi = null;
    jogador.podeNadar = true;
    jogador.estadoTransformacao = null;
    jogador.efeitosPermanentesAkuma = [];
    jogador.habilidades = (jogador.habilidades || []).filter((h) => h.origem !== 'akuma_no_mi');
    if (jogador.poderes?.akumaNoMi) {
      jogador.poderes.akumaNoMi = { adquirida: false, frutaId: null };
    }
    this.app.playerService.notificarAtualizacao();
    return { ok: true };
  }

  // --------------------------------------------------------------------------
  // Ferramentas de Progressão e Recursos
  // --------------------------------------------------------------------------
  aplicarProgressaoDev({
    nivel,
    xpDelta,
    hpAtual,
    energiaAtual,
    berriesDelta,
    itemId,
    recuperarTudo,
    desbloquearTodasHabilidades
  }) {
    const ps = this.app?.playerService;
    const jogador = ps?.obterEstado?.();
    if (!jogador) return { ok: false };

    this.capturarSnapshotSeguranca();

    if (typeof nivel === 'number' && nivel >= 1) {
      jogador.nivel = Math.min(80, Math.round(nivel));
      this.app.abilityManager?.desbloquearPorNivel?.(jogador, jogador.rotaId);
    }
    if (typeof xpDelta === 'number' && xpDelta !== 0) {
      if (xpDelta > 0) ps.concederXp(xpDelta);
      else jogador.xp = Math.max(0, (jogador.xp || 0) + xpDelta);
    }
    if (typeof hpAtual === 'number') {
      jogador.hpAtual = Math.max(1, Math.min(jogador.hpMax, Math.round(hpAtual)));
    }
    if (typeof energiaAtual === 'number') {
      jogador.energiaAtual = Math.max(0, Math.min(jogador.energiaMax, Math.round(energiaAtual)));
    }
    if (typeof berriesDelta === 'number' && berriesDelta !== 0) {
      jogador.berries = Math.max(0, (jogador.berries || 0) + Math.round(berriesDelta));
    }
    if (itemId && this.app?.inventorySystem) {
      this.app.inventorySystem.adicionarItem(jogador, itemId, 1);
    }
    if (recuperarTudo) {
      jogador.hpAtual = jogador.hpMax;
      jogador.energiaAtual = jogador.energiaMax;
      jogador.suprimentos = 100;
    }
    if (desbloquearTodasHabilidades && this.app?.abilityManager?.registry) {
      for (const hab of this.app.abilityManager.registry.listarTodas()) {
        if (!jogador.habilidades.some((h) => h.id === hab.id)) {
          jogador.habilidades.push(structuredClone(hab));
        }
      }
    }

    ps.notificarAtualizacao();
    return { ok: true, jogador };
  }

  // --------------------------------------------------------------------------
  // Navegação Direta & Teletransporte (Mapas, Regiões, Construções, Interiores, Coordenadas)
  // --------------------------------------------------------------------------
  listarDestinosTeletransporte() {
    const ilhas = this.app?.islandRegistry?.listarTodas?.() || [];
    const destinos = [];

    for (const ilha of ilhas) {
      destinos.push({
        categoria: 'mapa',
        id: `mapa:${ilha.id}`,
        rotulo: `🏝️ Ilha: ${ilha.nome}`,
        payload: {
          destinoTipo: 'ilha',
          ilhaConfig: { id: ilha.id }
        }
      });

      for (const reg of ilha.regioes || []) {
        const cx = Math.floor(((reg.areaTiles?.xMin || 10) + (reg.areaTiles?.xMax || 20)) / 2);
        const cy = Math.floor(((reg.areaTiles?.yMin || 10) + (reg.areaTiles?.yMax || 20)) / 2);
        destinos.push({
          categoria: 'regiao',
          id: `regiao:${ilha.id}:${reg.id}`,
          rotulo: `📍 Região (${ilha.nome.split('(')[0].trim()}): ${reg.nome}`,
          payload: {
            destinoTipo: 'ilha',
            ilhaConfig: { id: ilha.id },
            destinoCoord: { x: cx, y: cy }
          }
        });
      }
    }

    // Interiores disponíveis
    const tiposInteriores = [
      { tipo: 'taverna', nome: 'Taverna (Partys Bar)', coord: { x: 9, y: 10 } },
      { tipo: 'loja', nome: 'Armazém Geral', coord: { x: 8, y: 9 } },
      { tipo: 'dojo', nome: 'Salão do Dojo', coord: { x: 9, y: 10 } },
      { tipo: 'hospedaria', nome: 'Hospedaria Brisa do Mar', coord: { x: 7, y: 9 } },
      { tipo: 'casa', nome: 'Residência de Madeira', coord: { x: 6, y: 8 } },
      { tipo: 'caverna', nome: 'Caverna Costeira', coord: { x: 9, y: 11 } }
    ];

    for (const intInfo of tiposInteriores) {
      destinos.push({
        categoria: 'interior',
        id: `interior:${intInfo.tipo}`,
        rotulo: `🚪 Interior: ${intInfo.nome}`,
        payload: {
          destinoTipo: 'interior',
          mapaDestinoId: `dev_int_${intInfo.tipo}`,
          tipoInterior: intInfo.tipo,
          nomeDestino: `Interior: ${intInfo.nome}`,
          destinoCoord: intInfo.coord
        }
      });
    }

    // Pontos de Interesse e Construções do mapa ativo
    const mapaAtivo = this.app?.mapManager?.mapaAtivo;
    if (mapaAtivo) {
      for (const poi of mapaAtivo.pontosInteresse || []) {
        destinos.push({
          categoria: 'poi',
          id: `poi:${mapaAtivo.id}:${poi.id}`,
          rotulo: `⭐ POI (${mapaAtivo.nome.split('(')[0].trim()}): ${poi.nome} (${poi.x}, ${poi.y})`,
          payload: {
            destinoTipo: mapaAtivo.ehInterior ? 'interior' : 'ilha',
            ilhaConfig: { id: mapaAtivo.id },
            mapaDestinoId: mapaAtivo.id,
            tipoInterior: mapaAtivo.tipoInterior || null,
            destinoCoord: { x: poi.x, y: poi.y }
          }
        });
      }
    }

    return destinos;
  }

  teletransportar(payload) {
    if (!payload || !payload.destinoTipo) {
      return { ok: false, motivo: 'Destino de teletransporte inválido.' };
    }

    const jogador = this.app?.playerService?.obterEstado?.();
    const mapaAtivo = this.app?.mapManager?.mapaAtivo;

    // 1. Teletransporte por coordenadas (X, Y) no mapa atual: validação rigorosa de terreno
    if (payload.destinoTipo === 'coordenadas') {
      const exp = this.app?.obterCenaAtiva?.(CHAVES_CENAS.EXPLORATION);
      const mapaAlvo = exp?.mapaAtual || mapaAtivo;
      if (!mapaAlvo) {
        return { ok: false, motivo: 'Nenhum mapa terrestre carregado para teletransporte por coordenadas.' };
      }

      const rx = Math.round(Number(payload.x));
      const ry = Math.round(Number(payload.y));
      const validacao = this.spawnValidator.validarDestinoTeletransporte(mapaAlvo, rx, ry, {
        modo: payload.modo || 'terrestre',
        collisionManager: exp?.collisionManager || null
      });

      if (!validacao.valido) {
        this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, {
          mensagem: `⚠️ Teletransporte bloqueado: ${validacao.motivo}`
        });
        return { ok: false, motivo: validacao.motivo, infoTerreno: validacao.infoTerreno };
      }

      if (jogador) {
        this.posicaoAnterior = {
          cenaAtual: this.app?.sceneManager?.cenaAtual || CHAVES_CENAS.EXPLORATION,
          ilhaAtualId: jogador.ilhaAtualId,
          posicaoIlha: { ...(jogador.posicaoIlha || { x: 60, y: 60 }) }
        };
      }

      if (exp?.playerController) {
        const tam = mapaAlvo.tamanhoTile || 32;
        exp.playerController.tileX = validacao.x;
        exp.playerController.tileY = validacao.y;
        exp.playerController.sprite?.setPosition?.(validacao.x * tam + tam / 2, validacao.y * tam + tam / 2);
        exp.playerController.atualizarProfundidade?.();
        if (exp.usaStreamingChunks && exp.regionLoader) {
          exp.regionLoader.sincronizarRegiao(mapaAlvo, validacao.x, validacao.y, 2);
        }
        exp.cameraController?.centralizarImediatamente?.(exp.playerController.sprite);
        exp.playerController.sincronizarEstadoEAlvo();
      } else if (this.app?.playerService) {
        this.app.playerService.atualizarPosicaoIlha(mapaAlvo.id, validacao.x, validacao.y);
      }

      return { ok: true, x: validacao.x, y: validacao.y, infoTerreno: validacao.infoTerreno };
    }

    // 2. Teletransporte para ilha, região, interior ou POI: valida mapa e coordenada de destino
    const payloadFinal = structuredClone(payload);
    if (this.app?.mapManager) {
      const mapaDestino =
        payloadFinal.destinoTipo === 'interior'
          ? this.app.mapManager.carregarMapa(payloadFinal.mapaDestinoId, {
              tipoInterior: payloadFinal.tipoInterior,
              nome: payloadFinal.nomeDestino
            })
          : payloadFinal.destinoTipo === 'ilha'
          ? this.app.mapManager.carregarMapa(payloadFinal.ilhaConfig || { id: payloadFinal.mapaDestinoId })
          : null;

      if (!mapaDestino) {
        return { ok: false, motivo: 'Mapa de destino não encontrado.' };
      }

      if (payloadFinal.destinoCoord) {
        const seguro = this.spawnValidator.resolverSpawnSeguro(mapaDestino, payloadFinal.destinoCoord);
        payloadFinal.destinoCoord = { x: seguro.x, y: seguro.y };
      } else {
        const seguro = this.spawnValidator.resolverSpawnSeguro(
          mapaDestino,
          mapaDestino.pontosEntrada?.padrao || null
        );
        payloadFinal.destinoCoord = { x: seguro.x, y: seguro.y };
      }
    }

    if (jogador) {
      this.posicaoAnterior = {
        cenaAtual: this.app?.sceneManager?.cenaAtual || CHAVES_CENAS.EXPLORATION,
        ilhaAtualId: jogador.ilhaAtualId,
        posicaoIlha: { ...(jogador.posicaoIlha || { x: 60, y: 60 }) }
      };
    }

    this.bus?.emit(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, payloadFinal);
    return { ok: true, payload: payloadFinal };
  }

  retornarPosicaoAnterior() {
    if (!this.posicaoAnterior) {
      return { ok: false, motivo: 'Nenhuma posição anterior registrada.' };
    }
    const prev = this.posicaoAnterior;
    this.bus?.emit(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, {
      destinoTipo: 'ilha',
      ilhaConfig: { id: prev.ilhaAtualId || 'foosha_village' },
      destinoCoord: prev.posicaoIlha
    });
    return { ok: true, destino: prev };
  }

  // --------------------------------------------------------------------------
  // Ferramentas de Combate, Emboscadas e Overlays Visuais
  // --------------------------------------------------------------------------
  alternarEncontrosAleatorios(habilitado) {
    if (this.app?.worldEventManager) {
      this.app.worldEventManager.encontrosDesabilitadosDev = !habilitado;
    }
    return !this.app?.worldEventManager?.encontrosDesabilitadosDev;
  }

  forcarEmboscada() {
    const jogador = this.app?.playerService?.obterEstado?.();
    const mapa = this.app?.mapManager?.mapaAtivo;
    if (!this.app?.worldEventManager || !jogador) return null;

    return this.app.worldEventManager.dispararEncontro({
      ilhaId: jogador.ilhaAtualId || 'foosha_village',
      ehInterior: false,
      mapaDados: mapa,
      jogadorX: jogador.posicaoIlha?.x ?? 60,
      jogadorY: jogador.posicaoIlha?.y ?? 60,
      faccaoJogador: jogador.faccao || 'pirata'
    });
  }

  iniciarCombateTeste(tipoInimigo = 'patrulha_marinha') {
    this.bus?.emit(EVENTOS_JOGO.COMBATE_SOLICITADO, {
      tipoEncontro: tipoInimigo,
      origem: 'dev_mode'
    });
  }

  encerrarCombateAtual(vitoria = true) {
    const cenaCombate = this.app?.obterCenaAtiva?.(CHAVES_CENAS.COMBAT);
    if (!cenaCombate?.engine) return false;
    const alvoLado = vitoria ? 'inimigo' : 'jogador';
    for (const u of cenaCombate.engine.unidades) {
      if (u.lado === alvoLado) u.hpAtual = 0;
    }
    cenaCombate.verificarEncerramento();
    return true;
  }

  alternarOverlayDebug(chave) {
    if (chave in this.overlaysDebug) {
      this.overlaysDebug[chave] = !this.overlaysDebug[chave];
      this.bus?.emit('dev:overlays_atualizados', { ...this.overlaysDebug });
    }
    return { ...this.overlaysDebug };
  }
}
