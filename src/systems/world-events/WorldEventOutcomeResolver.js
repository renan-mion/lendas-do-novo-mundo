/**
 * Resolve consequências balanceadas de emboscadas e tentativas de roubo:
 * - Marca encontros como decisões obrigatórias (sem botão Fechar no modo normal).
 * - Indica custos e desabilita opções indisponíveis com justificativa clara.
 * - Protege estritamente equipamentos e itens essenciais de progressão.
 */
export class WorldEventOutcomeResolver {
  constructor(registry, playerService, inventorySystem = null, bus = null) {
    this.registry = registry;
    this.playerService = playerService;
    this.inventorySystem = inventorySystem;
    this.bus = bus;
  }

  calcularPerdaRoubo(jogador, limitesCustom = null) {
    const padrao = this.registry.obterConfigPadrao().limitesRoubo || {};
    const limites = { ...padrao, ...(limitesCustom || {}) };

    const berriesAtuais = jogador.berries || 0;
    const minimoProtegido = limites.minimoBerriesProtegido ?? 200;
    const disponivelRoubo = Math.max(0, berriesAtuais - minimoProtegido);
    const perc = limites.percentualMaximoBerries ?? 0.15;
    const teto = limites.tetoMaximoBerries ?? 1500;

    const berriesRoubados = Math.min(disponivelRoubo, teto, Math.floor(berriesAtuais * perc));

    const catsProtegidas = new Set(limites.categoriasProtegidas || ['arma', 'armadura', 'acessorio', 'especial']);
    const idsProtegidos = new Set(limites.idsProtegidos || []);

    const candidatoItem = (jogador.inventario || []).find(
      (item) =>
        item.categoria === 'consumivel' &&
        !catsProtegidas.has(item.categoria) &&
        !idsProtegidos.has(item.id) &&
        item.quantidade > 0
    );

    return {
      berriesRoubados,
      itemRoubado: candidatoItem ? { id: candidatoItem.id, nome: candidatoItem.nome, quantidade: 1 } : null
    };
  }

  aplicarPerdaRoubo(jogador, perda) {
    if (perda.berriesRoubados > 0) {
      jogador.berries = Math.max(0, jogador.berries - perda.berriesRoubados);
    }
    if (perda.itemRoubado && this.inventorySystem) {
      this.inventorySystem.removerItem(jogador, perda.itemRoubado.id, 1);
    }
    this.playerService?.notificarAtualizacao();

    const partes = [];
    if (perda.berriesRoubados > 0) partes.push(`฿ ${perda.berriesRoubados.toLocaleString('pt-BR')}`);
    if (perda.itemRoubado) partes.push(`1x ${perda.itemRoubado.nome}`);
    return partes.length > 0
      ? `Os saqueadores levaram ${partes.join(' e ')} antes de recuar.`
      : 'Você não carregava valores excedentes; os bandidos recuaram de mãos vazias.';
  }

  construirDialogoEncontro(encontro, callbacks = {}) {
    const jogador = this.playerService.obterEstado();
    const { grupo, tipo } = encontro;
    const energiaAtual = jogador.energiaAtual ?? 0;

    if (tipo === 'emboscada') {
      const podeRecuar = energiaAtual >= 10;
      return {
        id: encontro.id,
        tipoDialogo: 'evento_obrigatorio',
        obrigatorio: true,
        permiteFechar: false,
        titulo: `⚠️ Emboscada Terrestre: ${grupo.nome}!`,
        texto: `Integrantes de "${grupo.nome}" surgem da cobertura e bloqueiam a passagem! Escolha como reagir:`,
        opcoes: [
          {
            rotulo: '⚔️ Enfrentar a emboscada em combate tático',
            resolverEvento: true,
            iniciaCombate: true,
            executar: () => {
              callbacks.iniciarCombate?.(encontro);
              return `Você saca sua arma contra ${grupo.nome}!`;
            }
          },
          {
            rotulo: podeRecuar
              ? '🏃 Tentar recuar rapidamente (Custo: 10 Energia)'
              : '🏃 Tentar recuar rapidamente — Indisponível (Requer 10 Energia)',
            desabilitada: !podeRecuar,
            motivoDesabilitada: podeRecuar ? null : 'Energia insuficiente (requer 10 EN)',
            resolverEvento: true,
            executar: () => {
              if (!this.playerService.gastarEnergia(10)) {
                callbacks.iniciarCombate?.(encontro);
                return 'Sem energia para escapar! O combate começou!';
              }
              return `Você rompeu o cerco de ${grupo.nome} e recuou em segurança (-10 Energia).`;
            }
          }
        ]
      };
    }

    const perdaPrevista = this.calcularPerdaRoubo(jogador);
    const podeFugir = energiaAtual >= 12;
    return {
      id: encontro.id,
      tipoDialogo: 'evento_obrigatorio',
      obrigatorio: true,
      permiteFechar: false,
      titulo: `💰 Tentativa de Roubo: ${grupo.nome}!`,
      texto: `O grupo "${grupo.nome}" exige uma taxa de passagem sob ameaça! Você deve decidir como agir:`,
      opcoes: [
        {
          rotulo: '⚔️ Reagir e enfrentar os assaltantes em combate',
          resolverEvento: true,
          iniciaCombate: true,
          executar: () => {
            callbacks.iniciarCombate?.(encontro);
            return `Você recusou a extorsão de ${grupo.nome}! Combate iniciado!`;
          }
        },
        {
          rotulo: podeFugir
            ? '💨 Fugir pela trilha (Custo: 12 Energia)'
            : '💨 Fugir pela trilha — Indisponível (Requer 12 Energia)',
          desabilitada: !podeFugir,
          motivoDesabilitada: podeFugir ? null : 'Energia insuficiente (requer 12 EN)',
          resolverEvento: true,
          executar: () => {
            if (!this.playerService.gastarEnergia(12)) {
              const resumoPerda = this.aplicarPerdaRoubo(jogador, perdaPrevista);
              return `Exausto demais para correr! ${resumoPerda}`;
            }
            return `Você escapou da tentativa de roubo de ${grupo.nome} (-12 Energia)!`;
          }
        },
        {
          rotulo: `🎒 Ceder valores (${perdaPrevista.berriesRoubados > 0 ? `฿ ${perdaPrevista.berriesRoubados}` : 'poucos trocados'}) para evitar confronto`,
          resolverEvento: true,
          executar: () => {
            const resumoPerda = this.aplicarPerdaRoubo(jogador, perdaPrevista);
            return `Você evitou o combate direto. ${resumoPerda}`;
          }
        }
      ]
    };
  }
}
