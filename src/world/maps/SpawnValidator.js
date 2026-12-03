import { TerrainGeographyResolver } from './TerrainGeographyResolver.js';

/**
 * Valida pontos de nascimento, retorno de interiores, carregamento de saves
 * e teletransportes, garantindo que o personagem em modo terrestre nunca seja
 * posicionado sobre oceano, água, paredes, fora dos limites ou dentro de construções.
 */
export class SpawnValidator {
  constructor(geographyResolver = new TerrainGeographyResolver()) {
    this.geography = geographyResolver;
  }

  validarSpawnTerrestre(mapaDados, x, y, collisionManager = null, opcoes = {}) {
    if (!mapaDados) {
      return { valido: false, motivo: 'Mapa não carregado para validação de spawn.' };
    }

    const rx = Math.round(x);
    const ry = Math.round(y);
    const info = this.geography.analisarCelula(mapaDados, rx, ry);

    if (!info.dentroDosLimites) {
      return {
        valido: false,
        motivo: `Coordenada (${rx}, ${ry}) está fora dos limites do mapa (${mapaDados.largura}x${mapaDados.altura}).`,
        infoTerreno: info
      };
    }

    if (info.ehAgua) {
      return {
        valido: false,
        motivo: `Coordenada (${rx}, ${ry}) está sobre água (${info.nomeTerreno}), inválida para movimentação terrestre.`,
        infoTerreno: info
      };
    }

    if (info.ehDentroConstrucaoSolida) {
      return {
        valido: false,
        motivo: `Coordenada (${rx}, ${ry}) está dentro de uma construção sólida.`,
        infoTerreno: info
      };
    }

    if (info.possuiColisao || !info.caminhavelAPe) {
      return {
        valido: false,
        motivo: `Coordenada (${rx}, ${ry}) está bloqueada por colisão ou terreno não caminhável (${info.nomeTerreno}).`,
        infoTerreno: info
      };
    }

    if (collisionManager && !collisionManager.podeMoverPara(rx, ry, opcoes.ignorarEntidadeId || 'jogador')) {
      return {
        valido: false,
        motivo: `Coordenada (${rx}, ${ry}) está ocupada por entidade ou obstáculo ativo.`,
        infoTerreno: info
      };
    }

    return {
      valido: true,
      motivo: null,
      x: rx,
      y: ry,
      infoTerreno: info
    };
  }

  /**
   * Busca a posição terrestre válida mais próxima em anéis concêntricos ao redor de (cx, cy).
   */
  buscarPosicaoTerrestreProxima(mapaDados, cx, cy, collisionManager = null, raioMax = 24, opcoes = {}) {
    const startX = Math.max(0, Math.min(mapaDados.largura - 1, Math.round(cx)));
    const startY = Math.max(0, Math.min(mapaDados.altura - 1, Math.round(cy)));

    for (let r = 0; r <= raioMax; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = startX + dx;
          const ty = startY + dy;
          const check = this.validarSpawnTerrestre(mapaDados, tx, ty, collisionManager, opcoes);
          if (check.valido) {
            return { x: tx, y: ty, distanciaAjuste: r, infoTerreno: check.infoTerreno };
          }
        }
      }
    }
    return null;
  }

  /**
   * Resolve um ponto de spawn terrestre seguro para o mapa carregado.
   * Ordem de prioridade:
   * 1. Coordenada desejada (se válida)
   * 2. Vizinhança imediata da coordenada desejada (apenas se ela não estiver longe no oceano)
   * 3. Ponto de entrada padrão configurado no mapa (`mapaDados.pontosEntrada.padrao`)
   * 4. Busca concêntrica ao redor do ponto de entrada padrão e centro do mapa
   * Se nenhuma posição válida existir no mapa inteiro, lança erro controlado.
   */
  resolverSpawnSeguro(mapaDados, coordDesejada = null, opcoes = {}) {
    if (!mapaDados) {
      throw new Error('SpawnValidator.resolverSpawnSeguro requer um mapa válido.');
    }

    const collisionManager = opcoes.collisionManager || null;
    const raioLocal = opcoes.raioBuscaLocal ?? 6;
    const padraoMapa = mapaDados.pontosEntrada?.padrao || {
      x: Math.floor(mapaDados.largura / 2),
      y: Math.floor(mapaDados.altura / 2)
    };

    let motivoOriginalInvalido = null;

    // 1. Tenta coordenada desejada diretamente
    if (coordDesejada && typeof coordDesejada.x === 'number' && typeof coordDesejada.y === 'number') {
      const checkDireto = this.validarSpawnTerrestre(
        mapaDados,
        coordDesejada.x,
        coordDesejada.y,
        collisionManager,
        opcoes
      );
      if (checkDireto.valido) {
        return {
          x: checkDireto.x,
          y: checkDireto.y,
          ajustado: false,
          motivoAjuste: null,
          origemOriginal: { x: coordDesejada.x, y: coordDesejada.y },
          infoTerreno: checkDireto.infoTerreno
        };
      }
      motivoOriginalInvalido = checkDireto.motivo;

      // 2. Se a coordenada estava bloqueada por um obstáculo/NPC local (não no meio do oceano), busca vizinhança imediata
      if (!checkDireto.infoTerreno?.ehAguaProfunda && checkDireto.infoTerreno?.dentroDosLimites) {
        const vizinho = this.buscarPosicaoTerrestreProxima(
          mapaDados,
          coordDesejada.x,
          coordDesejada.y,
          collisionManager,
          raioLocal,
          opcoes
        );
        if (vizinho) {
          return {
            x: vizinho.x,
            y: vizinho.y,
            ajustado: true,
            motivoAjuste: `${motivoOriginalInvalido} Ajustado para posição terrestre próxima (${vizinho.x}, ${vizinho.y}).`,
            origemOriginal: { x: coordDesejada.x, y: coordDesejada.y },
            infoTerreno: vizinho.infoTerreno
          };
        }
      }
    }

    // 3. Tenta o ponto de entrada padrão do mapa (ex.: centro da vila)
    const checkPadrao = this.validarSpawnTerrestre(
      mapaDados,
      padraoMapa.x,
      padraoMapa.y,
      collisionManager,
      opcoes
    );
    if (checkPadrao.valido) {
      return {
        x: checkPadrao.x,
        y: checkPadrao.y,
        ajustado: Boolean(coordDesejada),
        motivoAjuste: motivoOriginalInvalido
          ? `${motivoOriginalInvalido} Redirecionado ao ponto de entrada seguro da vila (${checkPadrao.x}, ${checkPadrao.y}).`
          : null,
        origemOriginal: coordDesejada ? { ...coordDesejada } : null,
        infoTerreno: checkPadrao.infoTerreno
      };
    }

    // 4. Busca ampla em anéis a partir do ponto padrão e do centro do mapa
    const raioTotal = Math.max(mapaDados.largura, mapaDados.altura);
    const encontradoPadrao = this.buscarPosicaoTerrestreProxima(
      mapaDados,
      padraoMapa.x,
      padraoMapa.y,
      collisionManager,
      raioTotal,
      opcoes
    );
    if (encontradoPadrao) {
      return {
        x: encontradoPadrao.x,
        y: encontradoPadrao.y,
        ajustado: true,
        motivoAjuste: `Spawn ajustado para o terreno caminhável mais próximo (${encontradoPadrao.x}, ${encontradoPadrao.y}).`,
        origemOriginal: coordDesejada ? { ...coordDesejada } : { ...padraoMapa },
        infoTerreno: encontradoPadrao.infoTerreno
      };
    }

    throw new Error(
      `ERRO CRÍTICO DE MAPA: Nenhuma posição terrestre caminhável encontrada em "${mapaDados.nome || mapaDados.id}".`
    );
  }

  validarDestinoTeletransporte(mapaDados, x, y, opcoes = {}) {
    const modo = opcoes.modo || 'terrestre';
    if (!mapaDados) {
      return { valido: false, motivo: 'Mapa de destino inexistente ou não carregado.' };
    }
    const info = this.geography.analisarCelula(mapaDados, Math.round(x), Math.round(y));
    if (!info.dentroDosLimites) {
      return {
        valido: false,
        motivo: `Destino (${x}, ${y}) fora dos limites do mapa ${mapaDados.largura}x${mapaDados.altura}.`,
        infoTerreno: info
      };
    }
    if (modo === 'terrestre') {
      return this.validarSpawnTerrestre(mapaDados, x, y, opcoes.collisionManager || null, opcoes);
    }
    if (!info.navegavelEmbarcacao) {
      return {
        valido: false,
        motivo: `Destino (${x}, ${y}) não é navegável por embarcação (${info.nomeTerreno}).`,
        infoTerreno: info
      };
    }
    return { valido: true, x: Math.round(x), y: Math.round(y), infoTerreno: info };
  }
}
