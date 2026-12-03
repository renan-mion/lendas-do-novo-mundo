import { TILES_OCEANO } from '../../world/tiles/OceanTileCatalog.js';
import { obterPaletaBioma } from '../../world/biomes/BiomePalettes.js';
import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { ESTADOS_ENCONTRO_NAVAL } from '../naval/encounters/NavalEncounterState.js';
import { ESTADOS_DESCOBERTA_ILHA } from './IslandDiscoveryManager.js';
import { UniqueEventTracker } from '../events/UniqueEventTracker.js';

/**
 * Resolve encontros e eventos narrativos em alto-mar de forma independente da cena Phaser:
 * - Todos os eventos de decisão são obrigatórios no modo normal (obrigatorio: true, permiteFechar: false)
 * - Eventos de recompensa/exploração são limitados a 1 conclusão por local via UniqueEventTracker
 * - Integrado com IslandDiscoveryManager e NavigationInstrumentSystem (Log Pose / Eternal Pose).
 */
export class MaritimeEventManager {
  constructor(playerService, shipService, routeSystem, bus, servicosNavais = {}) {
    this.playerService = playerService;
    this.shipService = shipService;
    this.routeSystem = routeSystem;
    this.bus = bus;
    this.shipManager = servicosNavais.shipManager || null;
    this.patrolManager = servicosNavais.patrolManager || null;
    this.detectionManager = servicosNavais.detectionManager || null;
    this.encounterManager = servicosNavais.encounterManager || null;
    this.navalCombatManager = servicosNavais.navalCombatManager || null;
    this.bountyManager = servicosNavais.bountyManager || null;
    this.discoveryManager = servicosNavais.discoveryManager || null;
    this.instrumentSystem = servicosNavais.instrumentSystem || null;
    this.uniqueEventTracker = servicosNavais.uniqueEventTracker || new UniqueEventTracker(bus);
  }

  sincronizarSuprimentosJogador() {
    const navio = this.shipService.obterEstado();
    const jogador = this.playerService.obterEstado();
    jogador.suprimentos = navio.suprimentos;
    this.playerService.notificarAtualizacao();
  }

  criarLocalIdOceano(x, y) {
    return `oceano_${x}_${y}`;
  }

  gerarEventoSemSuprimentos() {
    const jogador = this.playerService.obterEstado();
    const podePescar = (jogador.energiaAtual ?? 0) >= 10;

    return {
      id: 'evt_mar_deriva',
      tipoDialogo: 'evento_obrigatorio',
      obrigatorio: true,
      permiteFechar: false,
      titulo: '🚨 Navio à Deriva — Suprimentos Esgotados!',
      texto: 'A despensa está vazia! Sem provisões, a tripulação não consegue manobrar as velas. Escolha como reagir:',
      opcoes: [
        {
          rotulo: podePescar
            ? '🎣 Pescar em alto-mar (+15 Suprimentos, Custo: 10 Energia)'
            : '🎣 Pescar em alto-mar — Indisponível (Requer 10 Energia)',
          desabilitada: !podePescar,
          motivoDesabilitada: podePescar ? null : 'Energia insuficiente (requer 10 EN)',
          resolverEvento: true,
          executar: () => {
            if (!this.playerService.gastarEnergia(10)) {
              return 'Energia insuficiente até para pescar! Acione o sinalizador de reboque.';
            }
            this.shipService.adicionarSuprimentos(15);
            this.sincronizarSuprimentosJogador();
            return 'Você fisgou um Rei dos Mares jovem! (+15 Suprimentos).';
          }
        },
        {
          rotulo: '🆘 Sinalizador de Socorro: Reboque ao porto seguro (-50% HP e -฿ 1.000)',
          resolverEvento: true,
          executar: () => {
            jogador.hpAtual = Math.max(1, Math.floor(jogador.hpAtual * 0.5));
            jogador.berries = Math.max(0, jogador.berries - 1000);
            this.shipService.adicionarSuprimentos(25);
            this.sincronizarSuprimentosJogador();
            this.bus?.emit(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, {
              destinoTipo: 'ilha',
              ilhaConfig: { id: 'foosha_village' }
            });
            return 'Um navio mercante rebocou sua embarcação até Vila Foosha!';
          }
        }
      ]
    };
  }

  avaliarPatrulhasMarinha(x, y, regiao, rng = Math.random) {
    if (!this.patrolManager || !this.detectionManager || !this.encounterManager || !this.shipManager) {
      return null;
    }

    const jogador = this.playerService.obterEstado();
    if (jogador.faccao === 'marinheiro') return null;

    const recompensaCapitao = this.bountyManager?.obterRecompensaCapitao?.() ?? 0;
    if (recompensaCapitao <= 0) return null;

    if (this.encounterManager.obterEncontroAtivo() || this.navalCombatManager?.obterBatalhaAtiva()) {
      return null;
    }

    this.shipManager.stateManager.sincronizarComShipService(this.shipService);
    const navioJogador = this.shipManager.obterNavioJogador();
    const clima = this.shipService.obterEstado().climaAtual;

    this.patrolManager.garantirPatrulhaNaRegiao(regiao, { x, y }, { rng });

    const deteccao = this.detectionManager.avaliarDeteccaoNaPosicao({
      posicaoJogador: { x, y },
      regiao,
      clima,
      navioJogador,
      recompensaCapitao,
      faccaoJogador: jogador.faccao,
      rng
    });

    if (!deteccao.detectado) {
      return null;
    }

    const encontro = this.encounterManager.iniciarEncontroComPatrulha(
      deteccao.patrulha,
      Math.max(1, Math.round(deteccao.distancia || 3)),
      {
        faccaoJogador: jogador.faccao,
        recompensaCapitao,
        nivelJogador: jogador.nivel,
        rng
      }
    );

    if (!encontro) return null;

    if (encontro.estadoAtual === ESTADOS_ENCONTRO_NAVAL.COMBATE_INICIADO && this.navalCombatManager) {
      this.navalCombatManager.iniciarCombate({
        navioJogador,
        naviosInimigos: deteccao.patrulha.embarcacoes,
        patrulha: deteccao.patrulha,
        distanciaInicial: encontro.distancia,
        clima,
        regiao
      });
    }

    return encontro;
  }

  avaliarTile(tipoTile, x, y, mapaOceano, limparTileCallback) {
    const jogador = this.playerService.obterEstado();
    const localId = this.criarLocalIdOceano(x, y);

    // 1. ILHA NO OCEANO — registra descoberta/visita, carrega Log Pose na Grand Line e permite desembarcar ou seguir viagem
    if (tipoTile === TILES_OCEANO.ILHA_OCEANO) {
      const ilha = this.routeSystem.obterIlhaPorCoordenada(mapaOceano, x, y);
      const nomeIlha = ilha ? ilha.nome : 'Ilha Desconhecida';
      const bioma = obterPaletaBioma(ilha?.bioma || 'tropical').nome;
      const ehGrandLine = ilha && ['paradise', 'novo_mundo'].includes(ilha.mar);

      if (ilha && this.discoveryManager) {
        this.discoveryManager.marcarEstado(ilha, ESTADOS_DESCOBERTA_ILHA.DESCOBERTA);
      }

      const opcoes = [
        {
          rotulo: `⚓ Ancorar e desembarcar em ${nomeIlha}`,
          resolverEvento: true,
          executar: () => {
            this.shipService.atualizarPosicao(x, y);
            if (ilha && this.discoveryManager) {
              const ilhaAnterior = this.routeSystem.obterIlhaPorId(jogador.ilhaAtualId);
              this.discoveryManager.marcarEstado(ilha, ESTADOS_DESCOBERTA_ILHA.VISITADA);
              if (ilhaAnterior) {
                this.discoveryManager.registrarRotaPercorrida(
                  ilhaAnterior.nome,
                  ilha.nome,
                  this.routeSystem.identificarRegiao(x, y)
                );
              }
            }
            if (ehGrandLine && this.instrumentSystem) {
              this.instrumentSystem.registrarChegadaIlhaGrandLine(ilha.id);
            }
            this.bus?.emit(EVENTOS_JOGO.TRANSICAO_MAPA_SOLICITADA, {
              destinoTipo: 'ilha',
              ilhaConfig: ilha || { id: 'foosha_village' }
            });
            return `Desembarcando em ${nomeIlha}...`;
          }
        }
      ];

      if (ehGrandLine && this.instrumentSystem) {
        opcoes.push({
          rotulo: '🧭 Carregar agulha do Log Pose no campo magnético desta ilha',
          resolverEvento: true,
          executar: () => {
            this.instrumentSystem.registrarChegadaIlhaGrandLine(ilha.id);
            this.instrumentSystem.avancarEstabilizacaoLogPose(2);
            return `Log Pose calibrado no campo magnético de ${nomeIlha}!`;
          }
        });
      }

      opcoes.push({
        rotulo: '⛵ Contornar a costa e seguir viagem pelo oceano',
        resolverEvento: true,
        executar: () => `Você manteve as velas içadas e contornou a costa de ${nomeIlha}.`
      });

      return {
        id: `${localId}:ilha`,
        tipoDialogo: 'evento_obrigatorio',
        obrigatorio: true,
        permiteFechar: false,
        titulo: `🏝️ Terra à Vista: ${nomeIlha}`,
        texto: `Bioma: ${bioma} | Nível Recomendado: ${ilha?.nivel_recomendado || 1}. Escolha sua manobra:`,
        opcoes
      };
    }

    // 2. REVERSE MOUNTAIN — acesso controlado à Grand Line + entrega do Log Pose
    if (tipoTile === TILES_OCEANO.REVERSE_MOUNTAIN) {
      const podeSubir = jogador.nivel >= 2 || (jogador.berries || 0) >= 2000;
      const saida = mapaOceano?.limitesGeograficos?.reverseMountain?.saidaGrandLine || { x: 115, y: 64 };

      return {
        id: `${localId}:reverse_mountain`,
        tipoDialogo: 'evento_obrigatorio',
        obrigatorio: true,
        permiteFechar: false,
        titulo: '⛰️ Reverse Mountain — Correnteza Ascendente!',
        texto: 'As águas dos quatro mares convergem rumo à lendária Grand Line, onde bússolas comuns deixam de funcionar!',
        opcoes: [
          {
            rotulo: podeSubir
              ? '🌊 Escalar Reverse Mountain para a Grand Line (Requer Nível 2 ou ฿ 2.000)'
              : '🌊 Escalar Reverse Mountain — Indisponível (Requer Nível 2 ou ฿ 2.000)',
            desabilitada: !podeSubir,
            motivoDesabilitada: podeSubir ? null : 'Alcance o Nível 2 ou junte ฿ 2.000 para reforçar o casco.',
            resolverEvento: true,
            executar: () => {
              if (jogador.nivel < 2 && jogador.berries < 2000) {
                return 'Alcance o Nível 2 ou junte ฿ 2.000 para reforçar o casco antes de subir!';
              }
              if (jogador.nivel < 2) {
                this.playerService.gastarBerries(2000);
              }
              if (this.instrumentSystem) {
                this.instrumentSystem.concederLogPose('Farol dos Cabos Gêmeos');
                this.instrumentSystem.registrarChegadaIlhaGrandLine('twin_cape');
                this.instrumentSystem.selecionarInstrumento('log_pose', 'Grand Line (Paraíso)');
              }
              const twinCape = this.routeSystem.obterIlhaPorId('twin_cape');
              if (twinCape && this.discoveryManager) {
                this.discoveryManager.marcarEstado(twinCape, ESTADOS_DESCOBERTA_ILHA.DESCOBERTA);
              }
              this.bus?.emit(EVENTOS_JOGO.TELEPORTE_NAVIO_SOLICITADO, { x: saida.x, y: saida.y });
              return '🎉 Você cruzou a Reverse Mountain, recebeu um Log Pose e chegou aos Cabos Gêmeos (Grand Line)!';
            }
          },
          {
            rotulo: '↩️ Recuar para as águas dos Blues',
            resolverEvento: true,
            executar: () => 'Você virou o leme e recuou das correntezas da Reverse Mountain.'
          }
        ]
      };
    }

    // 3. CALM BELT — decisão obrigatória
    if (tipoTile === TILES_OCEANO.CALM_BELT) {
      const podeRemar = (this.shipService.obterEstado().suprimentos || 0) >= 20;
      return {
        id: `${localId}:calm_belt`,
        tipoDialogo: 'evento_obrigatorio',
        obrigatorio: true,
        permiteFechar: false,
        titulo: '🐉 Calm Belt — Ninho de Reis dos Mares!',
        texto: 'Sem vento algum nas velas e sombras gigantes surgem sob o casco! Escolha como escapar:',
        opcoes: [
          {
            rotulo: '⚔️ Enfrentar emboscada marítima!',
            resolverEvento: true,
            iniciaCombate: true,
            executar: () => {
              this.bus?.emit(EVENTOS_JOGO.COMBATE_SOLICITADO, {
                tipoEncontro: 'abordagem_naval',
                origemCena: 'NavigationScene'
              });
              return 'Emboscada no Calm Belt! Preparar para combate!';
            }
          },
          {
            rotulo: podeRemar
              ? '🚣 Remar para fora com toda a tripulação (-20 Suprimentos)'
              : '🚣 Remar para fora — Indisponível (Requer 20 Suprimentos)',
            desabilitada: !podeRemar,
            motivoDesabilitada: podeRemar ? null : 'Suprimentos insuficientes (requer 20).',
            resolverEvento: true,
            executar: () => {
              this.shipService.consumirSuprimentos(20);
              this.sincronizarSuprimentosJogador();
              return 'Você escapou do Calm Belt exausto (-20 Suprimentos).';
            }
          }
        ]
      };
    }

    // 4. DESTROÇOS FLUTUANTES — eventos ÚNICOS por local (impossível repetir infinitamente!)
    if (tipoTile === TILES_OCEANO.NAUFRAGIO) {
      const podeRecuperar = this.uniqueEventTracker.podeExecutar(localId, 'recuperar_suprimentos').permitido;
      const podeInvestigar = this.uniqueEventTracker.podeExecutar(localId, 'investigar_destrocos').permitido;

      if (!podeRecuperar && !podeInvestigar) {
        limparTileCallback?.(x, y);
        return null;
      }

      const opcoes = [];
      if (podeRecuperar) {
        opcoes.push({
          rotulo: '📦 Recuperar suprimentos flutuantes (+20 Suprimentos e +฿ 900)',
          resolverEvento: true,
          executar: () => {
            const check = this.uniqueEventTracker.registrarConclusao({
              localId,
              eventoId: 'recuperar_suprimentos',
              tipoInteracao: 'naufragio',
              resumo: `Suprimentos recuperados em destroços (${x}, ${y})`
            });
            if (!check.ok) {
              return 'Estes destroços já foram saqueados anteriormente.';
            }
            this.shipService.adicionarSuprimentos(20);
            jogador.berries += 900;
            this.sincronizarSuprimentosJogador();
            if (this.uniqueEventTracker.estaConcluido(localId, 'investigar_destrocos')) {
              limparTileCallback?.(x, y);
            }
            return 'Carga resgatada (+20 Suprimentos e +฿ 900)! Os barris restantes afundaram.';
          }
        });
      }

      if (podeInvestigar) {
        opcoes.push({
          rotulo: '🔍 Investigar cabine submersa em busca de cartas náuticas (+40 XP)',
          resolverEvento: true,
          executar: () => {
            const check = this.uniqueEventTracker.registrarConclusao({
              localId,
              eventoId: 'investigar_destrocos',
              tipoInteracao: 'naufragio',
              resumo: `Cabine de naufrágio investigada em (${x}, ${y})`
            });
            if (!check.ok) {
              return 'A cabine destes destroços já foi investigada.';
            }
            this.playerService.concederXp(40);
            if (this.uniqueEventTracker.estaConcluido(localId, 'recuperar_suprimentos')) {
              limparTileCallback?.(x, y);
            }
            return 'Você encontrou registros antigos de correntes marítimas (+40 XP)!';
          }
        });
      }

      opcoes.push({
        rotulo: '⛵ Abandonar os destroços e seguir viagem',
        resolverEvento: true,
        executar: () => {
          this.uniqueEventTracker.registrarConclusao({
            localId,
            eventoId: 'recuperar_suprimentos',
            tipoInteracao: 'naufragio',
            decisao: 'abandonado',
            resumo: `Destroços abandonados em (${x}, ${y})`
          });
          this.uniqueEventTracker.registrarConclusao({
            localId,
            eventoId: 'investigar_destrocos',
            tipoInteracao: 'naufragio',
            decisao: 'abandonado',
            resumo: `Destroços abandonados em (${x}, ${y})`
          });
          limparTileCallback?.(x, y);
          return 'Você decidiu não arriscar o casco nos destroços e seguiu viagem.';
        }
      });

      return {
        id: `${localId}:naufragio`,
        tipoDialogo: 'evento_obrigatorio',
        obrigatorio: true,
        permiteFechar: false,
        titulo: '📦 Destroços Flutuantes',
        texto: 'Barris lacrados e restos de um navio mercante boiam nas ondas. O que deseja fazer?',
        opcoes
      };
    }

    // 5. REDEMOINHO — único por coordenada + decisão obrigatória
    if (tipoTile === TILES_OCEANO.REDEMOINHO) {
      if (!this.uniqueEventTracker.podeExecutar(localId, 'superar_redemoinho').permitido) {
        limparTileCallback?.(x, y);
        return null;
      }

      return {
        id: `${localId}:redemoinho`,
        tipoDialogo: 'evento_obrigatorio',
        obrigatorio: true,
        permiteFechar: false,
        titulo: '🌀 Redemoinho Súbito!',
        texto: 'Correntes violentas giram o casco do navio! Decida como conduzir a embarcação:',
        opcoes: [
          {
            rotulo: '⚓ Forçar o leme contra a corrente (-15 Suprimentos, +35 XP)',
            resolverEvento: true,
            executar: () => {
              this.uniqueEventTracker.registrarConclusao({
                localId,
                eventoId: 'superar_redemoinho',
                tipoInteracao: 'clima_mar',
                resumo: `Redemoinho superado em (${x}, ${y})`
              });
              this.shipService.consumirSuprimentos(15);
              this.playerService.concederXp(35);
              this.sincronizarSuprimentosJogador();
              limparTileCallback?.(x, y);
              return 'Correnteza superada com habilidade! (-15 Suprimentos, +35 XP)';
            }
          },
          {
            rotulo: '🌊 Deixar a corrente desviar o casco (-10 Casco, preserva suprimentos)',
            resolverEvento: true,
            executar: () => {
              this.uniqueEventTracker.registrarConclusao({
                localId,
                eventoId: 'superar_redemoinho',
                tipoInteracao: 'clima_mar',
                decisao: 'desvio',
                resumo: `Casco desviou de redemoinho em (${x}, ${y})`
              });
              const navio = this.shipService.obterEstado();
              navio.cascoAtual = Math.max(10, (navio.cascoAtual ?? 100) - 10);
              this.shipService.notificarAtualizacao();
              limparTileCallback?.(x, y);
              return 'O casco rangeu contra as ondas (-10 Casco), mas você preservou suas provisões.';
            }
          }
        ]
      };
    }

    // 6. NAVIO MERCANTE — compra única de suprimentos ou Eternal Pose
    if (tipoTile === TILES_OCEANO.NAVIO_MERCANTE) {
      if (!this.uniqueEventTracker.podeExecutar(localId, 'comercio_mercante').permitido) {
        limparTileCallback?.(x, y);
        return null;
      }

      const precoSup = 450;
      const podeComprarSup = (jogador.berries || 0) >= precoSup;
      const precoEp = 2200;
      const descobertas = this.discoveryManager?.listarDescobertas?.() || [];
      const ilhaEp =
        descobertas.find((i) => !this.instrumentSystem?.listarEternalPoses?.().some((ep) => ep.ilhaId === i.id)) ||
        this.routeSystem.obterIlhaPorId('shells_town');
      const podeComprarEp = Boolean(ilhaEp && this.instrumentSystem && (jogador.berries || 0) >= precoEp);

      const opcoes = [
        {
          rotulo: podeComprarSup
            ? `🛢️ Comprar provisões frescas (+25 Suprimentos — ฿ ${precoSup})`
            : `🛢️ Comprar provisões frescas — Indisponível (Requer ฿ ${precoSup})`,
          desabilitada: !podeComprarSup,
          motivoDesabilitada: podeComprarSup ? null : `Berries insuficientes (requer ฿ ${precoSup}).`,
          resolverEvento: true,
          executar: () => {
            this.uniqueEventTracker.registrarConclusao({
              localId,
              eventoId: 'comercio_mercante',
              tipoInteracao: 'mercante',
              resumo: `Comércio com navio mercante em (${x}, ${y})`
            });
            this.playerService.gastarBerries(precoSup);
            this.shipService.adicionarSuprimentos(25);
            this.sincronizarSuprimentosJogador();
            limparTileCallback?.(x, y);
            return 'Você negociou barris de água e carne salgada (+25 Suprimentos)!';
          }
        }
      ];

      if (ilhaEp && this.instrumentSystem) {
        const nomeCurto = ilhaEp.nome.split('(')[0].trim();
        opcoes.push({
          rotulo: podeComprarEp
            ? `🧭 Adquirir Eternal Pose para ${nomeCurto} (฿ ${precoEp.toLocaleString('pt-BR')})`
            : `🧭 Eternal Pose (${nomeCurto}) — Indisponível (Requer ฿ ${precoEp.toLocaleString('pt-BR')})`,
          desabilitada: !podeComprarEp,
          motivoDesabilitada: podeComprarEp ? null : `Berries insuficientes (requer ฿ ${precoEp.toLocaleString('pt-BR')}).`,
          resolverEvento: true,
          executar: () => {
            this.uniqueEventTracker.registrarConclusao({
              localId,
              eventoId: 'comercio_mercante',
              tipoInteracao: 'mercante',
              resumo: `Adquiriu Eternal Pose (${nomeCurto}) em (${x}, ${y})`
            });
            this.playerService.gastarBerries(precoEp);
            this.instrumentSystem.adquirirEternalPose(ilhaEp.id, 'Navio Mercante em Alto-Mar');
            limparTileCallback?.(x, y);
            return `🧭 Você adquiriu um Eternal Pose calibrado permanentemente para ${nomeCurto}!`;
          }
        });
      }

      opcoes.push({
        rotulo: '⛵ Acenar ao capitão mercante e seguir viagem',
        resolverEvento: true,
        executar: () => {
          this.uniqueEventTracker.registrarConclusao({
            localId,
            eventoId: 'comercio_mercante',
            tipoInteracao: 'mercante',
            decisao: 'ignorado',
            resumo: `Seguiu viagem após cruzar mercante em (${x}, ${y})`
          });
          limparTileCallback?.(x, y);
          return 'As embarcações trocaram saudações e seguiram rumos opostos.';
        }
      });

      return {
        id: `${localId}:mercante`,
        tipoDialogo: 'evento_obrigatorio',
        obrigatorio: true,
        permiteFechar: false,
        titulo: '⛵ Navio Mercante à Vista!',
        texto: 'Um cargueiro comercial acena bandeiras brancas oferecendo provisões e instrumentos de navegação.',
        opcoes
      };
    }

    // 7. CRIATURA MARÍTIMA — decisão obrigatória única
    if (tipoTile === TILES_OCEANO.CRIATURA_MARITIMA) {
      if (!this.uniqueEventTracker.podeExecutar(localId, 'encontro_criatura').permitido) {
        limparTileCallback?.(x, y);
        return null;
      }

      const podeIscar = (this.shipService.obterEstado().suprimentos || 0) >= 10;
      return {
        id: `${localId}:criatura`,
        tipoDialogo: 'evento_obrigatorio',
        obrigatorio: true,
        permiteFechar: false,
        titulo: '🦑 Criatura Marítima das Profundezas!',
        texto: 'Uma fera colossal emerge ao lado do casco agitando o mar! Como reagir?',
        opcoes: [
          {
            rotulo: '⚔️ Enfrentar a criatura no convés (+60 XP se vencer)',
            resolverEvento: true,
            iniciaCombate: true,
            executar: () => {
              this.uniqueEventTracker.registrarConclusao({
                localId,
                eventoId: 'encontro_criatura',
                tipoInteracao: 'criatura_maritima',
                resumo: `Enfrentou criatura marítima em (${x}, ${y})`
              });
              limparTileCallback?.(x, y);
              this.bus?.emit(EVENTOS_JOGO.COMBATE_SOLICITADO, {
                tipoEncontro: 'fera_marinha',
                origemCena: 'NavigationScene'
              });
              return 'A tripulação se posiciona no convés para afugentar a fera marinha!';
            }
          },
          {
            rotulo: podeIscar
              ? '🍖 Lançar iscas ao mar para distraí-la (-10 Suprimentos)'
              : '🍖 Lançar iscas — Indisponível (Requer 10 Suprimentos)',
            desabilitada: !podeIscar,
            motivoDesabilitada: podeIscar ? null : 'Suprimentos insuficientes.',
            resolverEvento: true,
            executar: () => {
              this.uniqueEventTracker.registrarConclusao({
                localId,
                eventoId: 'encontro_criatura',
                tipoInteracao: 'criatura_maritima',
                decisao: 'distraida',
                resumo: `Criatura distraída em (${x}, ${y})`
              });
              this.shipService.consumirSuprimentos(10);
              this.sincronizarSuprimentosJogador();
              limparTileCallback?.(x, y);
              return 'A criatura mergulhou atrás das iscas, liberando a rota (-10 Suprimentos)!';
            }
          }
        ]
      };
    }

    // 8. NAVIO HOSTIL — decisão obrigatória única (respeitando regra da Marinha para não-procurados)
    if (tipoTile === TILES_OCEANO.NAVIO_INIMIGO) {
      if (!this.uniqueEventTracker.podeExecutar(localId, 'abordagem_hostil').permitido) {
        limparTileCallback?.(x, y);
        return null;
      }

      const estaProcurado = Boolean(this.bountyManager?.estaProcurado?.());
      const inimigo =
        jogador.faccao === 'pirata' && estaProcurado
          ? 'Fragata da Marinha'
          : 'Galeão Pirata Rival';
      const podeEvadir = (this.shipService.obterEstado().suprimentos || 0) >= 10;

      return {
        id: `${localId}:navio_inimigo`,
        tipoDialogo: 'evento_obrigatorio',
        obrigatorio: true,
        permiteFechar: false,
        titulo: `🏴‍☠️ Abordagem Naval: ${inimigo}!`,
        texto: `Um ${inimigo} aproxima-se disparando tiros de advertência e lançando ganchos de abordagem!`,
        opcoes: [
          {
            rotulo: '⚔️ Defender o convés em combate tático!',
            resolverEvento: true,
            iniciaCombate: true,
            executar: () => {
              this.uniqueEventTracker.registrarConclusao({
                localId,
                eventoId: 'abordagem_hostil',
                tipoInteracao: 'abordagem_naval',
                resumo: `Combate naval contra ${inimigo} em (${x}, ${y})`
              });
              limparTileCallback?.(x, y);
              this.bus?.emit(EVENTOS_JOGO.COMBATE_SOLICITADO, {
                tipoEncontro: 'abordagem_naval',
                origemCena: 'NavigationScene'
              });
              return 'Combate naval no convés iniciado!';
            }
          },
          {
            rotulo: podeEvadir
              ? '💨 Manobra evasiva a favor do vento (-10 Suprimentos)'
              : '💨 Manobra evasiva — Indisponível (Requer 10 Suprimentos)',
            desabilitada: !podeEvadir,
            motivoDesabilitada: podeEvadir ? null : 'Suprimentos insuficientes para manobra.',
            resolverEvento: true,
            executar: () => {
              this.uniqueEventTracker.registrarConclusao({
                localId,
                eventoId: 'abordagem_hostil',
                tipoInteracao: 'abordagem_naval',
                decisao: 'evasao',
                resumo: `Evadiu ${inimigo} em (${x}, ${y})`
              });
              this.shipService.consumirSuprimentos(10);
              this.sincronizarSuprimentosJogador();
              limparTileCallback?.(x, y);
              return 'Você escapou aproveitando os ventos! (-10 Suprimentos)';
            }
          }
        ]
      };
    }

    return null;
  }
}
