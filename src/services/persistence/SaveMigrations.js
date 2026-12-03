import { derivarEstadoPoderes } from '../../systems/abilities/powerState.js';
import { AppearanceManager } from '../../entities/character/appearance/AppearanceManager.js';
import {
  ehGeneroValido,
  ehFormatoCorpoValidoOuAlias,
  normalizarGeneroPersonagem,
  normalizarFormatoCorpoCompativel
} from '../../entities/character/appearance/CharacterAppearanceContract.js';
import {
  ehRacaSuportadaBibliotecaRacial,
  normalizarCaracteristicasRaciais
} from '../../entities/character/appearance/RacialLibraryCatalog.js';

export const VERSAO_SCHEMA_SAVE = 5;

const ROTA_POR_FACCAO = Object.freeze({
  pirata: 'pirate',
  marinheiro: 'marine',
  cacador_de_recompensas: 'bounty_hunter'
});

function migrarParaV4(dados) {
  const jogador = dados.jogador || {};
  if (!jogador.equipamentos) {
    jogador.equipamentos = { arma: null, armadura: null, acessorio: null };
  }
  if (!Array.isArray(jogador.inventario)) jogador.inventario = [];
  if (typeof jogador.pontosAtributoLivres !== 'number') jogador.pontosAtributoLivres = 0;
  dados.jogador = jogador;
  return dados;
}

function migrarParaV5(dados) {
  const jogador = dados.jogador || {};
  if (!jogador.rotaId) {
    jogador.rotaId = ROTA_POR_FACCAO[jogador.faccao] || 'pirate';
  }
  if (!Array.isArray(jogador.habilidades)) jogador.habilidades = [];
  if (!Array.isArray(jogador.haki)) jogador.haki = [];
  if (jogador.akumaNoMi === undefined) jogador.akumaNoMi = null;
  jogador.poderes = derivarEstadoPoderes(jogador);
  dados.jogador = jogador;
  return dados;
}

const appearanceManagerSave = new AppearanceManager();

export function migrarGeneroEFormatoAparencia(aparencia, racaIdFallback = 'humano') {
  if (!aparencia || typeof aparencia !== 'object') return aparencia;
  const copia = structuredClone(aparencia);
  const racaEfetiva =
    copia.anatomia?.racaId ||
    copia.racaId ||
    racaIdFallback ||
    'humano';

  const defRacial = appearanceManagerSave.raceResolver.obterDefinicaoRacial(racaEfetiva);
  const formatoPadraoRaca = defRacial?.formatoCorpo || 'padrao';
  const formatosPermitidosRaca = appearanceManagerSave.raceResolver.listarFormatosCorpoPermitidos(racaEfetiva);

  const temGeneroAnat =
    copia.anatomia?.genero !== undefined &&
    copia.anatomia?.genero !== null &&
    copia.anatomia?.genero !== '';
  const rawGenero = temGeneroAnat ? copia.anatomia.genero : copia.genero;
  const genero = ehGeneroValido(rawGenero)
    ? normalizarGeneroPersonagem(rawGenero, 'masculino')
    : 'masculino';

  const temFormatoAnat =
    copia.anatomia?.formatoCorpo !== undefined &&
    copia.anatomia?.formatoCorpo !== null &&
    copia.anatomia?.formatoCorpo !== '';
  const rawFormato = temFormatoAnat ? copia.anatomia.formatoCorpo : copia.formatoCorpo;

  let formato = formatoPadraoRaca;
  if (ehFormatoCorpoValidoOuAlias(rawFormato)) {
    const normalizado = normalizarFormatoCorpoCompativel(rawFormato, formatoPadraoRaca);
    formato = formatosPermitidosRaca.includes(normalizado) ? normalizado : formatoPadraoRaca;
  }

  copia.genero = genero;
  copia.formatoCorpo = formato;

  if (ehRacaSuportadaBibliotecaRacial(racaEfetiva)) {
    const rawCarac =
      copia.anatomia?.caracteristicasRaciaisAtivas !== undefined
        ? copia.anatomia.caracteristicasRaciaisAtivas
        : copia.caracteristicasRaciaisAtivas;
    const caracNorm = normalizarCaracteristicasRaciais(racaEfetiva, rawCarac);
    copia.caracteristicasRaciaisAtivas = caracNorm;
    if (copia.anatomia && typeof copia.anatomia === 'object') {
      copia.anatomia.caracteristicasRaciaisAtivas = structuredClone(caracNorm);
    }
  }

  if (copia.anatomia && typeof copia.anatomia === 'object') {
    copia.anatomia.genero = genero;
    copia.anatomia.formatoCorpo = formato;
  }
  return copia;
}

function normalizarAparenciaSave(dados) {
  const jogador = dados.jogador || {};
  if (jogador.aparencia && typeof jogador.aparencia === 'object') {
    const racaId =
      jogador.raca?.id ||
      jogador.aparencia?.anatomia?.racaId ||
      jogador.aparencia?.racaId ||
      'humano';
    const preMigrada = migrarGeneroEFormatoAparencia(jogador.aparencia, racaId);
    const restaurada = appearanceManagerSave.restaurar(preMigrada, racaId);
    jogador.aparencia = appearanceManagerSave.serializar(restaurada);
  }
  dados.jogador = jogador;
  return dados;
}

export function migrarDadosDoSave(dados, versaoOrigem) {
  const normalizado = migrarParaV4(dados);
  const v5 = versaoOrigem < 5 ? migrarParaV5(normalizado) : normalizado;
  const comAparencia = normalizarAparenciaSave(v5);
  // Preserva saves antigos que já possuíam embarcação ou não tinham o campo possuiNavio
  if (comAparencia.jogador && comAparencia.jogador.possuiNavio === undefined) {
    comAparencia.jogador.possuiNavio = Boolean(comAparencia.naval?.navioJogador || comAparencia.navio);
  }
  // Migra coordenadas marítimas legadas da grade 42x26 para o grande oceano 210x130
  if (comAparencia.navio?.posicao && comAparencia.navio.posicao.x <= 42 && comAparencia.navio.posicao.y <= 26) {
    comAparencia.navio.posicao = {
      x: Math.min(205, Math.max(5, Math.round(comAparencia.navio.posicao.x * 5))),
      y: Math.min(125, Math.max(5, Math.round(comAparencia.navio.posicao.y * 5)))
    };
  }
  if (comAparencia.jogador) {
    const nivel = Math.max(1, comAparencia.jogador.nivel || 1);
    if (typeof comAparencia.jogador.pontosSonhoMax !== 'number') {
      comAparencia.jogador.pontosSonhoMax = nivel;
    }
    if (typeof comAparencia.jogador.pontosSonho !== 'number') {
      comAparencia.jogador.pontosSonho = comAparencia.jogador.pontosSonhoMax;
    }
    if (comAparencia.jogador.surtoCuraDisponivel === undefined) {
      comAparencia.jogador.surtoCuraDisponivel = true;
    }
    if (!comAparencia.jogador.reacoesEspeciaisUsos || typeof comAparencia.jogador.reacoesEspeciaisUsos !== 'object') {
      comAparencia.jogador.reacoesEspeciaisUsos = {};
    }
    if (!comAparencia.jogador.posturaReacao) {
      comAparencia.jogador.posturaReacao = 'nenhuma';
    }
    if (!Array.isArray(comAparencia.jogador.talentos)) {
      comAparencia.jogador.talentos = [];
    }
    if (!Array.isArray(comAparencia.jogador.pericias)) {
      comAparencia.jogador.pericias = [];
    }
    if (typeof comAparencia.jogador.pontosTalentoLivres !== 'number') {
      comAparencia.jogador.pontosTalentoLivres = 0;
    }
    if (comAparencia.jogador.subclasse === undefined) comAparencia.jogador.subclasse = null;
    if (comAparencia.jogador.subraca === undefined) comAparencia.jogador.subraca = null;
    if (comAparencia.jogador.background === undefined) comAparencia.jogador.background = null;
    if (comAparencia.jogador.sonho === undefined) comAparencia.jogador.sonho = null;
    if (!comAparencia.jogador.cargasDials || typeof comAparencia.jogador.cargasDials !== 'object') {
      comAparencia.jogador.cargasDials = {};
    }
    if (!Array.isArray(comAparencia.jogador.doencasAtivas)) {
      comAparencia.jogador.doencasAtivas = [];
    }
    if (comAparencia.jogador.possuiEnciclopediaAkuma === undefined) {
      comAparencia.jogador.possuiEnciclopediaAkuma = false;
    }
    if (!Array.isArray(comAparencia.jogador.frutasMisteriosas)) {
      comAparencia.jogador.frutasMisteriosas = [];
    }
  }
  if (comAparencia.tripulacao && Array.isArray(comAparencia.tripulacao.membros)) {
    comAparencia.tripulacao.membros = comAparencia.tripulacao.membros.map((m) => ({
      ...m,
      lealdade: typeof m.lealdade === 'number' ? m.lealdade : m.relacionamento ?? 65,
      pagamentosAtrasados: typeof m.pagamentosAtrasados === 'number' ? m.pagamentosAtrasados : 0
    }));
  }
  if (comAparencia.klabautermann && typeof comAparencia.klabautermann.vinculo !== 'number') {
    comAparencia.klabautermann.vinculo = 15;
  }
  if (comAparencia.frota && !Array.isArray(comAparencia.frota.divisoes)) {
    comAparencia.frota.divisoes = [];
  }
  return comAparencia;
}

export function prepararJogadorParaSalvar(jogador) {
  if (!jogador) return jogador;
  const racaId = jogador.raca?.id || jogador.aparencia?.racaId || 'humano';
  const aparencia = jogador.aparencia
    ? appearanceManagerSave.serializar(appearanceManagerSave.restaurar(jogador.aparencia, racaId))
    : jogador.aparencia;
  return {
    ...jogador,
    aparencia,
    haki: Array.isArray(jogador.haki) ? structuredClone(jogador.haki) : [],
    habilidades: Array.isArray(jogador.habilidades) ? structuredClone(jogador.habilidades) : [],
    eventosDesbloqueados: Array.isArray(jogador.eventosDesbloqueados)
      ? structuredClone(jogador.eventosDesbloqueados)
      : [],
    pontosSonho: typeof jogador.pontosSonho === 'number' ? jogador.pontosSonho : Math.max(1, jogador.nivel || 1),
    pontosSonhoMax: typeof jogador.pontosSonhoMax === 'number' ? jogador.pontosSonhoMax : Math.max(1, jogador.nivel || 1),
    surtoCuraDisponivel: jogador.surtoCuraDisponivel !== false,
    reacoesEspeciaisUsos: structuredClone(jogador.reacoesEspeciaisUsos || {}),
    posturaReacao: jogador.posturaReacao || 'nenhuma',
    talentos: Array.isArray(jogador.talentos) ? structuredClone(jogador.talentos) : [],
    pericias: Array.isArray(jogador.pericias) ? [...jogador.pericias] : [],
    pontosTalentoLivres: typeof jogador.pontosTalentoLivres === 'number' ? jogador.pontosTalentoLivres : 0,
    subclasse: jogador.subclasse ? structuredClone(jogador.subclasse) : null,
    subraca: jogador.subraca ? structuredClone(jogador.subraca) : null,
    background: jogador.background ? structuredClone(jogador.background) : null,
    sonho: jogador.sonho ? structuredClone(jogador.sonho) : null,
    cargasDials: structuredClone(jogador.cargasDials || {}),
    doencasAtivas: Array.isArray(jogador.doencasAtivas) ? structuredClone(jogador.doencasAtivas) : [],
    possuiEnciclopediaAkuma: Boolean(jogador.possuiEnciclopediaAkuma),
    frutasMisteriosas: Array.isArray(jogador.frutasMisteriosas) ? structuredClone(jogador.frutasMisteriosas) : [],
    poderes: derivarEstadoPoderes(jogador)
  };
}
