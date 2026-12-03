import { RouteManager, ROTA_INICIAL_PADRAO } from '../progression/RouteManager.js';
import { AbilityManager } from '../abilities/AbilityManager.js';
import { derivarEstadoPoderes } from '../abilities/powerState.js';
import { AppearanceManager } from '../../entities/character/appearance/AppearanceManager.js';
import { BackgroundAndDreamService } from './BackgroundAndDreamService.js';

export const NOMES_ATRIBUTOS = Object.freeze({
  forca: 'Força',
  destreza: 'Destreza',
  constituicao: 'Constituição',
  inteligencia: 'Inteligência',
  sabedoria: 'Sabedoria',
  carisma: 'Carisma'
});

/**
 * Isola regras de validação, cálculo de modificadores, pontos de atributos,
 * Antecedentes (Backgrounds), Sonhos (Dreams), Sub-raças e construção da ficha inicial.
 */
export class CharacterCreationService {
  constructor(
    catalogos,
    routeManager = null,
    abilityManager = null,
    appearanceManager = null,
    identityService = null
  ) {
    this.catalogos = catalogos;
    this.routeManager = routeManager || new RouteManager();
    this.abilityManager = abilityManager || new AbilityManager(catalogos);
    this.appearanceManager = appearanceManager || new AppearanceManager();
    this.identityService = identityService || new BackgroundAndDreamService();
    this.pontosIniciais = 8;
    this.minAtributo = 8;
    this.maxAtributo = 16;
  }

  criarAtributosBase() {
    return {
      forca: 10,
      destreza: 10,
      constituicao: 10,
      inteligencia: 10,
      sabedoria: 10,
      carisma: 10
    };
  }

  validarDistribuicao(atributosBase, pontosRestantes) {
    if (pontosRestantes < 0) {
      return { valido: false, erro: 'Pontos de atributos excedidos.' };
    }
    for (const [chave, val] of Object.entries(atributosBase)) {
      if (!(chave in NOMES_ATRIBUTOS)) {
        return { valido: false, erro: `Atributo desconhecido: ${chave}` };
      }
      if (val < this.minAtributo || val > this.maxAtributo) {
        return { valido: false, erro: `${NOMES_ATRIBUTOS[chave]} deve estar entre ${this.minAtributo} e ${this.maxAtributo}.` };
      }
    }
    return { valido: true, erro: null };
  }

  calcularAtributosFinais(atributosBase, raca, classe) {
    const finais = {};
    Object.keys(NOMES_ATRIBUTOS).forEach((chave) => {
      const bRaca = raca?.bonus_atributos?.[chave] || 0;
      const bClasse = classe?.bonus_atributos?.[chave] || 0;
      finais[chave] = (atributosBase[chave] || 10) + bRaca + bClasse;
    });
    return finais;
  }

  calcularStatusDerivados(atributosFinais, raca, classe, hakiInicial = null, akumaNoMi = null) {
    const modCon = Math.floor((atributosFinais.constituicao - 10) / 2);
    const modDes = Math.floor((atributosFinais.destreza - 10) / 2);
    const modSab = Math.floor((atributosFinais.sabedoria - 10) / 2);

    const hpMax = Math.max(8, (raca?.hp_base || 10) + (classe?.hp_base || 10) + modCon * 2);
    const energiaMax = 40 + Math.max(0, modSab * 5) + (hakiInicial ? 15 : 0);
    const defesa = 10 + modDes + (raca?.id === 'ciborgue' ? 1 : 0);

    return {
      hpMax,
      hpAtual: hpMax,
      energiaMax,
      energiaAtual: energiaMax,
      defesa,
      movimento: raca?.movimento || 6,
      podeNadar: !akumaNoMi
    };
  }

  validarSemPoderesIniciais(selecao) {
    const hakiId = selecao.hakiId || 'nenhum';
    const akumaId = selecao.akumaId || 'nenhuma';
    if (hakiId !== 'nenhum' || akumaId !== 'nenhuma') {
      throw new Error('Akuma no Mi e Haki não estão disponíveis na criação: são conquistados durante a aventura.');
    }
  }

  resolverRotaId(selecao) {
    if (selecao.rotaId) return selecao.rotaId;
    if (selecao.faccao) return this.routeManager.rotaIdDeFaccaoLegada(selecao.faccao);
    return ROTA_INICIAL_PADRAO;
  }

  construirFichaPersonagem(selecao) {
    const {
      nome,
      marId = 'east_blue',
      racaId = 'humano',
      classeId = 'brigao',
      subracaId = null,
      backgroundId = null,
      dreamId = null,
      atributosBase = this.criarAtributosBase(),
      pontosRestantes = 0,
      aparencia = {}
    } = selecao;

    this.validarSemPoderesIniciais(selecao);

    const validacao = this.validarDistribuicao(atributosBase, pontosRestantes);
    if (!validacao.valido) {
      throw new Error(validacao.erro);
    }

    const rotaId = this.resolverRotaId(selecao);
    const escolhaRota = this.routeManager.validarEscolhaInicial(rotaId);
    if (!escolhaRota.ok) {
      throw new Error(escolhaRota.motivo);
    }

    const mar = this.catalogos.mundo.mares[marId] || this.catalogos.mundo.mares.east_blue;
    const raca = this.catalogos.racasClasses.racas.find((r) => r.id === racaId) || this.catalogos.racasClasses.racas[0];
    const classe = this.catalogos.racasClasses.classes.find((c) => c.id === classeId) || this.catalogos.racasClasses.classes[0];

    const atributos = this.calcularAtributosFinais(atributosBase, raca, classe);
    const derivados = this.calcularStatusDerivados(atributos, raca, classe);

    const ficha = {
      nome: (nome || '').trim() || 'Monkey D. Rael',
      marOrigem: mar.id,
      ilhaAtualId: mar.ilha_inicial,
      posicaoIlha: mar.ilha_inicial === 'foosha_village' ? { x: 60, y: 60 } : null,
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
      pontosSonho: 1,
      pontosSonhoMax: 1,
      surtoCuraDisponivel: true,
      reacoesEspeciaisUsos: {},
      posturaReacao: 'nenhuma',
      berries: 5000,
      suprimentos: 100,
      raca: structuredClone(raca),
      classe: structuredClone(classe),
      atributos,
      ...derivados,
      haki: [],
      akumaNoMi: null,
      habilidades: this.abilityManager.habilidadesIniciais(raca, classe),
      equipamentos: { arma: null, armadura: null, acessorio: null },
      inventario: [],
      atividadesConcluidas: {}
    };

    // Aplica Antecedente, Sonho e Sub-raça quando selecionados (mantém retrocompatibilidade quando omitidos)
    this.identityService.aplicarIdentidadeNaFicha(ficha, {
      backgroundId,
      dreamId,
      subracaId
    });

    this.routeManager.definirRotaInicial(ficha, rotaId);
    ficha.poderes = derivarEstadoPoderes(ficha);

    const entradaAparencia = {
      ...aparencia,
      acessorio:
        aparencia.vestuario?.accessory
          ? undefined
          : aparencia.acessorio ?? this.routeManager.rules.obterAcessorioPadrao(rotaId)
    };
    const aparenciaValidada = this.appearanceManager.construirAparencia(
      raca.id,
      entradaAparencia,
      true
    );
    ficha.aparencia = this.appearanceManager.serializar(aparenciaValidada);
    return ficha;
  }
}
