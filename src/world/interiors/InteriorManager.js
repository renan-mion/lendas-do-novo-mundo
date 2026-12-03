import interiorsCatalog from '../../data/interiors/interiors_catalog.json';
import { TIPOS_TILE, INFO_TILES } from '../tiles/TileCatalog.js';

/**
 * Gerencia mapas internos independentes (tavernas, lojas, casas, dojos,
 * hospitais, bases da Marinha, castelos, prisões, navios e cavernas).
 * Preserva instâncias já construídas para não recriar interiores do zero.
 */
export class InteriorManager {
  constructor(mapRegistry, worldStateManager) {
    this.mapRegistry = mapRegistry;
    this.worldStateManager = worldStateManager;
    this.modelosBase = structuredClone(interiorsCatalog.tiposInteriores || {});
    this.interioresConstruidos = new Map();
  }

  obterOuConstruirInterior(interiorId, tipoInterior = 'casa', opcoes = {}) {
    if (this.interioresConstruidos.has(interiorId)) {
      const existente = this.interioresConstruidos.get(interiorId);
      this.aplicarEstadoPersistido(existente);
      return existente;
    }

    const modelo = this.modelosBase[tipoInterior] || this.modelosBase.casa;
    const largura = opcoes.largura || modelo.largura || 12;
    const altura = opcoes.altura || modelo.altura || 10;
    const tamanhoTile = 32;

    const pisoTile = modelo.pisoTile ?? TIPOS_TILE.PISO_MADEIRA;
    const paredeTile = modelo.paredeTile ?? TIPOS_TILE.PAREDE_INTERIOR;

    const terreno = Array.from({ length: altura }, (_, y) =>
      Array.from({ length: largura }, (_, x) => {
        if (x === 0 || y === 0 || x === largura - 1 || y === altura - 1) {
          return paredeTile;
        }
        return pisoTile;
      })
    );

    const decoracao = Array.from({ length: altura }, () => Array(largura).fill(TIPOS_TILE.VAZIO));
    const objetosBaixos = Array.from({ length: altura }, () => Array(largura).fill(TIPOS_TILE.VAZIO));
    const objetos = Array.from({ length: altura }, () => Array(largura).fill(TIPOS_TILE.VAZIO));
    const primeiroPlano = Array.from({ length: altura }, () => Array(largura).fill(TIPOS_TILE.VAZIO));
    const colisao = Array.from({ length: altura }, (_, y) =>
      Array.from({ length: largura }, (_, x) =>
        x === 0 || y === 0 || x === largura - 1 || y === altura - 1 ? 1 : 0
      )
    );

    // Posiciona móveis e paredes internas
    for (const movel of modelo.moveis || []) {
      if (objetos[movel.y]?.[movel.x] !== undefined) {
        objetos[movel.y][movel.x] = movel.tile;
        colisao[movel.y][movel.x] = movel.solido ? 1 : 0;
      }
    }

    // Porta de saída do interior para o mapa exterior
    const portaSaida = opcoes.portaSaida || modelo.portaSaida || { x: Math.floor(largura / 2), y: altura - 2 };
    terreno[portaSaida.y][portaSaida.x] = TIPOS_TILE.PORTA_INTERIOR;
    colisao[portaSaida.y][portaSaida.x] = 0;

    const pontosInteresse = (modelo.objetosInterativos || []).map((obj) => ({
      id: `${interiorId}:${obj.id}`,
      idOriginal: obj.id,
      tipo: obj.tipo,
      nome: obj.nome,
      x: obj.x,
      y: obj.y,
      interacao: structuredClone(obj)
    }));

    const npcs = (modelo.npcs || []).map((npc) => ({
      ...structuredClone(npc),
      id: `${interiorId}:${npc.id}`
    }));

    const mapaInterior = {
      id: interiorId,
      ehInterior: true,
      tipoInterior,
      nome: opcoes.nome || modelo.nome || `Interior (${tipoInterior})`,
      bioma: modelo.bioma || 'tropical',
      largura,
      altura,
      tamanhoTile,
      tileset: { chave: 'tileset_tropical_hd', larguraTile: 32, alturaTile: 32 },
      camadas: {
        terreno,
        decoracao,
        objetosBaixos,
        objetos,
        primeiroPlano,
        colisao
      },
      construcoesMultitile: [],
      decoracoes: [],
      pontosInteresse,
      pontosEntrada: {
        padrao: { x: portaSaida.x, y: Math.max(1, portaSaida.y - 1) },
        porta_saida: { x: portaSaida.x, y: Math.max(1, portaSaida.y - 1) }
      },
      portaSaida,
      npcs
    };

    this.aplicarEstadoPersistido(mapaInterior);
    this.interioresConstruidos.set(interiorId, mapaInterior);
    this.mapRegistry?.registrarInstanciaAtiva(interiorId, mapaInterior);
    return mapaInterior;
  }

  aplicarEstadoPersistido(mapaInterior) {
    if (!this.worldStateManager) return;
    const estado = this.worldStateManager.obterEstadoMapa(mapaInterior.id);

    // Restaura posições persistidas de NPCs
    for (const npc of mapaInterior.npcs || []) {
      const posSalva = estado.npcsPosicoes?.[npc.id];
      if (posSalva) {
        npc.x = posSalva.x;
        npc.y = posSalva.y;
        npc.direcao = posSalva.direcao || npc.direcao;
      }
    }

    // Marca objetos já coletados para não duplicar recompensas
    for (const poi of mapaInterior.pontosInteresse || []) {
      if (this.worldStateManager.foiObjetoColetado(mapaInterior.id, poi.id)) {
        poi.coletado = true;
      }
    }
  }

  limpar() {
    this.interioresConstruidos.clear();
  }
}
