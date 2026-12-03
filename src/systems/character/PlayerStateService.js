import { EVENTOS_JOGO } from '../../core/EventBus.js';
import { ProgressionSystem } from '../progression/ProgressionSystem.js';
import { FeatManager } from '../progression/FeatManager.js';
import { SubclassManager } from '../progression/SubclassManager.js';
import { AppearanceManager } from '../../entities/character/appearance/AppearanceManager.js';
import { UniversalFeaturesService } from '../combat/UniversalFeaturesService.js';
import { POSTURAS_REACAO } from '../combat/SpecialReactionsManager.js';
import { DialSystem } from '../equipment/DialSystem.js';
import { MedicalLogSystem } from '../medical/MedicalLogSystem.js';

/**
 * Gerencia o estado de domínio do jogador (atributos, HP, Energia, Berries,
 * Suprimentos, inventário, equipamentos, frutas, Haki, Universal Features,
 * Reações Especiais, Backgrounds, Sonhos, Sub-raças, Subclasses e Talentos).
 */
export class PlayerStateService {
  constructor(bus = null) {
    this.bus = bus;
    this.progression = new ProgressionSystem(bus);
    this.featManager = new FeatManager(bus);
    this.subclassManager = new SubclassManager(bus);
    this.appearanceManager = new AppearanceManager();
    this.universalFeatures = new UniversalFeaturesService();
    this.dialSystem = new DialSystem();
    this.medicalLogSystem = new MedicalLogSystem(bus);
    this.abilityManager = null;
    this.hakiManager = null;
    this.estado = this.criarEstadoPadrao();
  }

  criarEstadoPadrao() {
    return {
      nome: 'Monkey D. Rael',
      rotaId: 'pirate',
      faccao: 'pirata',
      marOrigem: 'east_blue',
      ilhaAtualId: 'foosha_village',
      posicaoIlha: { x: 60, y: 60 },
      direcao: 'baixo',
      nivel: 1,
      xp: 0,
      pontosAtributoLivres: 0,
      pontosTalentoLivres: 0,
      especializacao: null,
      subclasse: null,
      subraca: null,
      background: null,
      sonho: null,
      talentos: [],
      pericias: [],
      berries: 5000,
      suprimentos: 100,
      possuiNavio: false,
      hpAtual: 24,
      hpMax: 24,
      energiaAtual: 50,
      energiaMax: 50,
      defesa: 12,
      movimento: 6,
      pontosSonho: 1,
      pontosSonhoMax: 1,
      surtoCuraDisponivel: true,
      reacoesEspeciaisUsos: {},
      posturaReacao: POSTURAS_REACAO.NENHUMA,
      raca: { id: 'humano', nome: 'Humano' },
      classe: { id: 'brigao', nome: 'Brigão' },
      atributos: {
        forca: 13,
        destreza: 12,
        constituicao: 12,
        inteligencia: 10,
        sabedoria: 11,
        carisma: 12
      },
      akumaNoMi: null,
      haki: [],
      poderes: { akumaNoMi: { adquirida: false, frutaId: null }, haki: { tipos: [] } },
      habilidades: [],
      equipamentos: { arma: null, armadura: null, acessorio: null },
      inventario: [],
      cargasDials: {},
      doencasAtivas: [],
      possuiEnciclopediaAkuma: false,
      frutasMisteriosas: [],
      atividadesConcluidas: {},
      aparencia: {
        corPeleId: 'pele_clara_pessego',
        corPele: '#f1c27d',
        corCabelo: '#0f172a',
        corRoupa: '#dc2626',
        corCalca: '#1d4ed8',
        acessorio: 'chapeu_pirata'
      }
    };
  }

  definirAbilityManager(abilityManager) {
    this.abilityManager = abilityManager;
  }

  definirHakiManager(hakiManager) {
    this.hakiManager = hakiManager;
  }

  obterEstado() {
    return this.estado;
  }

  definirEstado(novoEstado) {
    const base = this.criarEstadoPadrao();
    const combinado = {
      ...base,
      ...novoEstado
    };
    const nivel = Math.max(1, combinado.nivel || 1);
    const bonusSonhoExtra = this.universalFeatures.calcularBonusPontosSonhoMax(combinado);
    combinado.pontosSonhoMax = Math.max(
      this.universalFeatures.obterPontosSonhoMax(nivel) + bonusSonhoExtra,
      typeof novoEstado?.pontosSonhoMax === 'number' ? novoEstado.pontosSonhoMax : 1
    );
    combinado.pontosSonho =
      typeof novoEstado?.pontosSonho === 'number'
        ? Math.max(0, Math.min(combinado.pontosSonhoMax, novoEstado.pontosSonho))
        : combinado.pontosSonhoMax;
    combinado.surtoCuraDisponivel = novoEstado?.surtoCuraDisponivel !== false;
    combinado.reacoesEspeciaisUsos = structuredClone(novoEstado?.reacoesEspeciaisUsos || {});
    combinado.posturaReacao = novoEstado?.posturaReacao || POSTURAS_REACAO.NENHUMA;
    combinado.talentos = Array.isArray(novoEstado?.talentos) ? structuredClone(novoEstado.talentos) : [];
    combinado.pericias = Array.isArray(novoEstado?.pericias) ? [...novoEstado.pericias] : [];
    combinado.pontosTalentoLivres = typeof novoEstado?.pontosTalentoLivres === 'number' ? novoEstado.pontosTalentoLivres : 0;
    combinado.cargasDials = structuredClone(novoEstado?.cargasDials || {});
    combinado.doencasAtivas = Array.isArray(novoEstado?.doencasAtivas) ? structuredClone(novoEstado.doencasAtivas) : [];
    combinado.possuiEnciclopediaAkuma = Boolean(novoEstado?.possuiEnciclopediaAkuma);
    combinado.frutasMisteriosas = Array.isArray(novoEstado?.frutasMisteriosas) ? structuredClone(novoEstado.frutasMisteriosas) : [];

    const racaId = combinado.raca?.id || combinado.aparencia?.racaId || 'humano';
    const aparenciaRestaurada = this.appearanceManager.restaurar(combinado.aparencia, racaId);
    combinado.aparencia = this.appearanceManager.serializar(aparenciaRestaurada);
    this.estado = combinado;
    this.notificarAtualizacao();
  }

  adquirirTalento(featId, opcoes = {}) {
    const res = this.featManager.adquirirTalento(this.estado, featId, opcoes);
    if (res.ok) {
      this.notificarAtualizacao();
    }
    return res;
  }

  escolherSubclasse(subclasseId) {
    const res = this.subclassManager.escolherSubclasse(this.estado, subclasseId);
    if (res.ok) {
      this.notificarAtualizacao();
    }
    return res;
  }

  atualizarPosicaoIlha(ilhaId, x, y, direcao = null) {
    this.estado.ilhaAtualId = ilhaId;
    this.estado.posicaoIlha = { x, y };
    if (direcao) {
      this.estado.direcao = direcao;
    }
  }

  jaConcluiuAtividade(ilhaId, chave) {
    return Boolean(this.estado.atividadesConcluidas?.[`${ilhaId}:${chave}`]);
  }

  marcarAtividadeConcluida(ilhaId, chave) {
    if (!this.estado.atividadesConcluidas) {
      this.estado.atividadesConcluidas = {};
    }
    this.estado.atividadesConcluidas[`${ilhaId}:${chave}`] = true;
    this.notificarAtualizacao();
  }

  descansar(tipo = 'curto', opcoes = {}) {
    this.estado.surtoCuraDisponivel = true;
    this.estado.reacoesEspeciaisUsos = {};
    this.dialSystem.recarregarDialsDescanso(this.estado, tipo);
    if (tipo === 'longo') {
      this.medicalLogSystem.processarRecuperacaoDescanso(this.estado, opcoes);
    }
    if (tipo === 'longo') {
      this.estado.hpAtual = this.estado.hpMax;
      this.estado.energiaAtual = this.estado.energiaMax;
    } else {
      this.estado.hpAtual = Math.min(this.estado.hpMax, this.estado.hpAtual + Math.ceil(this.estado.hpMax * 0.5));
      this.estado.energiaAtual = Math.min(
        this.estado.energiaMax,
        this.estado.energiaAtual + Math.ceil(this.estado.energiaMax * 0.5)
      );
    }
    this.notificarAtualizacao();
  }

  recuperarRecursos({ hp = 0, energia = 0, suprimentos = 0, descansoCurto = false, descansoLongo = false }) {
    this.estado.hpAtual = Math.min(this.estado.hpMax, this.estado.hpAtual + hp);
    this.estado.energiaAtual = Math.min(this.estado.energiaMax, this.estado.energiaAtual + energia);
    this.estado.suprimentos = Math.min(100, this.estado.suprimentos + suprimentos);

    if (descansoCurto || descansoLongo || hp >= Math.ceil(this.estado.hpMax * 0.5)) {
      this.estado.surtoCuraDisponivel = true;
      this.estado.reacoesEspeciaisUsos = {};
      this.dialSystem.recarregarDialsDescanso(this.estado, descansoLongo ? 'longo' : 'curto');
    }
    this.notificarAtualizacao();
  }

  gastarBerries(valor) {
    if (this.estado.berries < valor) return false;
    this.estado.berries -= valor;
    this.notificarAtualizacao();
    return true;
  }

  gastarEnergia(valor) {
    if (this.estado.energiaAtual < valor) return false;
    this.estado.energiaAtual -= valor;
    this.notificarAtualizacao();
    return true;
  }

  adicionarItem(item) {
    const existente = this.estado.inventario.find((i) => i.id === item.id);
    if (existente) {
      existente.quantidade += 1;
    } else {
      this.estado.inventario.push({ categoria: 'consumivel', ...item, quantidade: 1 });
    }
    this.notificarAtualizacao();
  }

  concederXp(qtd, opcoes = {}) {
    const { niveisGanhos } = this.progression.adicionarExperiencia(this.estado, qtd);
    if (niveisGanhos.length > 0) {
      this.universalFeatures.sincronizarSubidaNivel(this.estado);
      this.abilityManager?.desbloquearPorNivel(this.estado, this.estado.rotaId);
      if (this.hakiManager) {
        this.hakiManager.avaliarDespertarHakiDoRei(this.estado, {
          gatilho: 'subida_nivel',
          rng: opcoes.rng
        });
      }
    }
    this.notificarAtualizacao();
    return niveisGanhos.length > 0;
  }

  /**
   * Atualiza a aparência cosmética do jogador com validação estrita via AppearanceManager,
   * sem alterar atributos, raça ou progressão de gameplay.
   */
  atualizarAparencia(novaAparencia, opcoes = {}) {
    const racaId = this.estado?.raca?.id || this.estado?.aparencia?.racaId || 'humano';
    const racaSolicitada = novaAparencia?.anatomia?.racaId || novaAparencia?.racaId;
    if (racaSolicitada && racaSolicitada !== racaId && !opcoes.permitirTrocaRaca) {
      return {
        ok: false,
        erro: 'Não é permitido alterar a raça do personagem após a criação.'
      };
    }

    const modoEstrito = opcoes.modoEstrito !== false;
    try {
      const validada = this.appearanceManager.construirAparencia(
        racaId,
        {
          ...(novaAparencia || {}),
          racaId
        },
        modoEstrito
      );
      this.estado.aparencia = this.appearanceManager.serializar(validada);
      this.bus?.emit(EVENTOS_JOGO.APARENCIA_ATUALIZADA, {
        entidadeId: 'jogador',
        tipoEntidade: 'jogador',
        aparencia: structuredClone(this.estado.aparencia)
      });
      this.notificarAtualizacao();
      return { ok: true, aparencia: structuredClone(this.estado.aparencia) };
    } catch (erro) {
      return { ok: false, erro: erro?.message || 'Aparência inválida.' };
    }
  }

  notificarAtualizacao() {
    this.bus?.emit(EVENTOS_JOGO.JOGADOR_ESTADO_ATUALIZADO, {
      jogador: structuredClone(this.estado)
    });
  }
}
