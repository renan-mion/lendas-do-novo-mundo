import { TERRENOS_COMBATE } from './CombatBoard.js';

/**
 * Inteligência Artificial tática dos inimigos:
 * respeita atordoamento, evita água se usuário de Akuma no Mi,
 * aproxima-se do jogador e executa ataques considerando Haki da Observação e Armamento.
 */
export class EnemyAISystem {
  constructor(board) {
    this.board = board;
  }

  planejarAcaoInimigo(inimigo, jogador, obterUnidadeEm) {
    const passosExecutados = [];
    const logs = [];

    if (inimigo.status?.atordoado) {
      inimigo.status.atordoado = false;
      logs.push(`💫 ${inimigo.nome} recuperou-se do atordoamento neste turno.`);
      return { passos: passosExecutados, ataque: null, logs };
    }

    let passos = inimigo.movimentoMax;
    while (passos > 0 && Math.abs(inimigo.x - jogador.x) + Math.abs(inimigo.y - jogador.y) > 1) {
      const dx = Math.sign(jogador.x - inimigo.x);
      const dy = Math.sign(jogador.y - inimigo.y);
      const candidatos = [
        { x: inimigo.x + dx, y: inimigo.y },
        { x: inimigo.x, y: inimigo.y + dy }
      ];

      const livre = candidatos.find((c) => {
        if (!this.board.estaDentro(c.x, c.y)) return false;
        const terreno = this.board.obterTerreno(c.x, c.y);
        if (terreno === TERRENOS_COMBATE.OBSTACULO) return false;
        if (terreno === TERRENOS_COMBATE.AGUA && inimigo.usuarioAkuma) return false;
        return !obterUnidadeEm(c.x, c.y);
      });

      if (!livre) break;
      inimigo.x = livre.x;
      inimigo.y = livre.y;
      passos -= 1;
      passosExecutados.push({ x: livre.x, y: livre.y });
    }

    const distFinal = Math.abs(inimigo.x - jogador.x) + Math.abs(inimigo.y - jogador.y);
    if (distFinal > 1) {
      return { passos: passosExecutados, ataque: null, logs };
    }

    if (jogador.status?.esquivaGarantida) {
      const cargasRestantes = Math.max(0, (jogador.status.cargasEsquiva ?? 1) - 1);
      jogador.status.cargasEsquiva = cargasRestantes;
      jogador.status.esquivaGarantida = cargasRestantes > 0;
      logs.push(`👁️ HAKI DA OBSERVAÇÃO! ${jogador.nome} previu e esquivou do ataque de ${inimigo.nome}!`);
      return { passos: passosExecutados, ataque: { esquivado: true }, logs };
    }

    const armamentoInstancia = (jogador.haki || []).find((h) => h.id === 'haki_armamento');
    const reducaoArmamento = jogador.status?.armamentoAtivo
      ? Math.max(2, (armamentoInstancia?.nivelDominio || 1) + 1)
      : armamentoInstancia
      ? 1
      : 0;
    const reducaoDefesa = Math.max(0, Math.floor(((jogador.defesa || 10) - 10) / 3));
    const dano = Math.max(2, (inimigo.danoBase || 5) - reducaoArmamento - reducaoDefesa);
    jogador.hpAtual = Math.max(0, jogador.hpAtual - dano);
    logs.push(`💢 ${inimigo.nome} atacou ${jogador.nome} (-${dano} HP)!`);

    if (jogador.hpAtual === 0) {
      logs.push(`☠️ ${jogador.nome} foi derrotado em combate!`);
    }

    return {
      passos: passosExecutados,
      ataque: {
        esquivado: false,
        dano,
        origem: { x: inimigo.x, y: inimigo.y },
        destino: { x: jogador.x, y: jogador.y }
      },
      logs
    };
  }
}
