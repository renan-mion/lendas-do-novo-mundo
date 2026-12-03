import { EVENTOS_JOGO } from '../../core/EventBus.js';

/**
 * Gerencia a loja / estaleiro de embarcações:
 * - Lista modelos compráveis reais do ShipRegistry
 * - Valida Berries, propriedade prévia (impede compra duplicada do mesmo modelo)
 * - Deduz Berries, atualiza ShipManager + ShipService + jogador.possuiNavio
 * - Notifica o sistema de missões (Consiga um barco) e registra no diário.
 */
export class ShipShopService {
  constructor({ shipManager, shipService = null, playerService = null, questManager = null, bus = null } = {}) {
    this.shipManager = shipManager;
    this.shipService = shipService;
    this.playerService = playerService;
    this.questManager = questManager;
    this.bus = bus;
  }

  listarOfertas(jogador = null) {
    const berries = jogador?.berries ?? this.playerService?.obterEstado?.()?.berries ?? 0;
    const modelos = this.shipManager?.registry?.listar?.() || this.shipManager?.registry?.listarTodos?.() || [];

    return modelos
      .filter((m) => m.disponivelCompra && typeof m.precoCompra === 'number' && m.precoCompra > 0)
      .sort((a, b) => a.precoCompra - b.precoCompra)
      .map((m) => {
        const jaPossui = this.shipManager.possuiModelo(m.id);
        const ehAtivo =
          this.shipManager.possuiNavioAdquirido() &&
          this.shipManager.obterNavioJogador()?.modeloId === m.id;
        return {
          id: m.id,
          nome: m.nome,
          tipo: m.tipo,
          preco: m.precoCompra,
          descricao: m.descricaoCompra || `Embarcação do tipo ${m.tipo}.`,
          velocidade: m.velocidade,
          resistencia: m.resistencia,
          armaduraCasco: m.armaduraCasco,
          capacidadeTripulacao: m.capacidadeTripulacao,
          capacidadeSuprimentos: m.capacidadeSuprimentos,
          capacidadeCarga: m.capacidadeCarga ?? Math.round((m.capacidadeSuprimentos || 80) * 0.75),
          armamentos: (m.armamentos || []).map((a) => a.nome),
          aparencia: structuredClone(m.aparencia || {}),
          jaPossui,
          ehAtivo,
          podeComprar: !jaPossui && berries >= m.precoCompra,
          motivoIndisponivel: jaPossui
            ? 'Embarcação já adquirida'
            : berries < m.precoCompra
            ? `Berries insuficientes (faltam ฿ ${(m.precoCompra - berries).toLocaleString('pt-BR')})`
            : null
        };
      });
  }

  comprarNavio(modeloId, jogadorCustom = null) {
    const jogador = jogadorCustom || this.playerService?.obterEstado?.();
    if (!jogador || !this.shipManager) {
      return { ok: false, motivo: 'Sistema naval ou jogador indisponível.' };
    }

    const modelo = this.shipManager.registry.obter(modeloId);
    if (!modelo || !modelo.disponivelCompra) {
      return { ok: false, motivo: 'Embarcação não está disponível para compra.' };
    }

    if (this.shipManager.possuiModelo(modeloId)) {
      return { ok: false, motivo: `Você já possui ${modelo.nome}.` };
    }

    const preco = modelo.precoCompra;
    if ((jogador.berries || 0) < preco) {
      return {
        ok: false,
        motivo: `Berries insuficientes: ${modelo.nome} custa ฿ ${preco.toLocaleString('pt-BR')}.`
      };
    }

    if (this.playerService && jogador === this.playerService.obterEstado()) {
      this.playerService.gastarBerries(preco);
    } else {
      jogador.berries -= preco;
    }

    const posAtualNavio = this.shipService?.obterEstado?.()?.posicao;
    const navio = this.shipManager.adquirirNavio(modeloId, {
      nome: modelo.nome,
      ...(posAtualNavio ? { posicao: { ...posAtualNavio } } : {})
    });
    jogador.possuiNavio = true;
    jogador.modeloNavioAtualId = modeloId;

    if (this.shipService) {
      this.shipManager.stateManager.aplicarNoShipService(this.shipService);
    }

    this.playerService?.notificarAtualizacao?.();

    this.questManager?.avaliarProgresso(
      {
        navioAdquirido: navio,
        naviosAdquiridos: this.shipManager.listarNaviosAdquiridos(),
        possuiNavio: true,
        nivelJogador: jogador.nivel || 1
      },
      this.playerService,
      null,
      null
    );

    const msg = `⛵ Embarcação adquirida no Estaleiro: ${modelo.nome} por ฿ ${preco.toLocaleString('pt-BR')}!`;
    this.bus?.emit(EVENTOS_JOGO.LOG_REGISTRADO, { mensagem: msg });

    return {
      ok: true,
      navio,
      precoPago: preco,
      mensagem: msg
    };
  }

  equiparNavioAdquirido(modeloId, jogadorCustom = null) {
    const jogador = jogadorCustom || this.playerService?.obterEstado?.();
    if (!this.shipManager?.possuiModelo(modeloId)) {
      return { ok: false, motivo: 'Você ainda não adquiriu esta embarcação.' };
    }
    const navio = this.shipManager.trocarModeloNavioJogador(modeloId);
    if (jogador) {
      jogador.possuiNavio = true;
      jogador.modeloNavioAtualId = modeloId;
    }
    if (this.shipService) {
      this.shipManager.stateManager.aplicarNoShipService(this.shipService);
    }
    this.playerService?.notificarAtualizacao?.();
    return { ok: true, navio, mensagem: `⛵ Navio ativo alterado para ${navio.nome}!` };
  }
}
