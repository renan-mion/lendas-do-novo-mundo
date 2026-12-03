/**
 * Determina a reação tática da patrulha da Marinha após avistar o navio do jogador:
 * ignorar, investigar, perseguir ou iniciar combate imediatamente.
 */
export class PatrolEncounterResolver {
  decidirReacaoPatrulha(patrulha, contexto = {}) {
    const faccaoJogador = contexto.faccaoJogador || 'pirata';
    if (faccaoJogador === 'marinheiro') {
      return {
        acao: 'ignorar',
        motivo: 'Embarcação aliada identificada pela bandeira da Marinha.'
      };
    }

    const bounty = contexto.recompensaCapitao ?? 0;
    const estaProcurado = Boolean(contexto.procurado || bounty > 0);
    if (!estaProcurado && !contexto.eventoNarrativoMarinha) {
      return {
        acao: 'ignorar',
        motivo: 'Navegador sem recompensa ativa: a Marinha não persegue embarcações que não estão procuradas.'
      };
    }
    const nivelJogador = contexto.nivelJogador ?? 1;
    const distancia = contexto.distancia ?? 3;
    const comportamento = patrulha?.comportamento || 'patrulha_padrao';
    const limiarBounty = patrulha?.limiarBountyPerseguicao ?? 3000000;
    const rng = typeof contexto.rng === 'function' ? contexto.rng : Math.random;

    // Se já está colado no navio do jogador e tem postura hostil
    if (distancia <= 1.2 && (comportamento === 'agressivo' || comportamento === 'implacavel' || bounty >= limiarBounty)) {
      return {
        acao: 'atacar',
        motivo: `${patrulha.nome} interceptou diretamente sua rota e abriu fogo!`
      };
    }

    let chancePerseguir = patrulha?.probabilidadePerseguicao ?? 0.6;
    if (bounty >= limiarBounty) chancePerseguir += 0.2;
    if (bounty >= limiarBounty * 3) chancePerseguir += 0.15;
    if (comportamento === 'implacavel') chancePerseguir += 0.15;
    if (comportamento === 'agressivo') chancePerseguir += 0.1;

    // Patrulha muito mais fraca que o jogador pode hesitar se não for implacável
    const diferencaForca = (patrulha?.nivelInimigos || 1) - nivelJogador;
    if (diferencaForca <= -4 && comportamento !== 'implacavel') {
      chancePerseguir -= 0.25;
    }

    chancePerseguir = Math.max(0.1, Math.min(0.98, chancePerseguir));
    const rolagem = rng();

    if (rolagem < chancePerseguir) {
      return {
        acao: 'perseguir',
        chanceCalculada: Number(chancePerseguir.toFixed(3)),
        motivo: `${patrulha.nome} identificou sua bandeira (Recompensa ฿ ${bounty.toLocaleString('pt-BR')}) e iniciou perseguição!`
      };
    }

    if (rolagem < Math.min(0.99, chancePerseguir + 0.2)) {
      return {
        acao: 'investigar',
        chanceCalculada: Number(chancePerseguir.toFixed(3)),
        motivo: `${patrulha.nome} avistou velas suspeitas no horizonte e mudou de curso para investigar.`
      };
    }

    return {
      acao: 'ignorar',
      chanceCalculada: Number(chancePerseguir.toFixed(3)),
      motivo: `${patrulha.nome} manteve sua rota regular sem engajar.`
    };
  }
}
