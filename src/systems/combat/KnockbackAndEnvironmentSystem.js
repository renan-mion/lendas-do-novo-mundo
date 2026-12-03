import { TERRENOS_COMBATE } from './CombatBoard.js';

/**
 * Resolve empurrões (Knockback), colisões contra obstáculos/bordas
 * e interações ambientais (queda na água fatal para usuários de Akuma no Mi).
 */
export class KnockbackAndEnvironmentSystem {
  constructor(board) {
    this.board = board;
  }

  aplicarEmpurrao(origem, alvo, distancia, obterUnidadeEm) {
    const eventos = [];
    if (distancia <= 0 || alvo.hpAtual <= 0) return eventos;

    const dx = Math.sign(alvo.x - origem.x) || 1;
    const dy = Math.sign(alvo.y - origem.y);

    for (let passo = 0; passo < distancia; passo++) {
      const proxX = alvo.x + dx;
      const proxY = alvo.y + dy;

      const fora = !this.board.estaDentro(proxX, proxY);
      const terreno = fora ? null : this.board.obterTerreno(proxX, proxY);
      const ocupado =
        !fora &&
        Boolean(
          typeof obterUnidadeEm === 'function'
            ? obterUnidadeEm(proxX, proxY)
            : Array.isArray(obterUnidadeEm)
            ? obterUnidadeEm.find((u) => u.hpAtual > 0 && u.x === proxX && u.y === proxY)
            : false
        );

      if (fora || (this.board.ehBloqueioSolido ? this.board.ehBloqueioSolido(terreno) : terreno === TERRENOS_COMBATE.OBSTACULO) || ocupado) {
        const danoImpacto = 5;
        alvo.hpAtual = Math.max(0, alvo.hpAtual - danoImpacto);
        eventos.push({
          tipo: 'colisao_obstaculo',
          alvoId: alvo.id,
          dano: danoImpacto,
          mensagem: `🧱 ${alvo.nome} colidiu com um obstáculo (+${danoImpacto} dano de impacto)!`
        });
        break;
      }

      alvo.x = proxX;
      alvo.y = proxY;
      eventos.push({ tipo: 'deslocado', alvoId: alvo.id, x: proxX, y: proxY });

      if (terreno === TERRENOS_COMBATE.AGUA) {
        if (alvo.usuarioAkuma) {
          alvo.hpAtual = 0;
          eventos.push({
            tipo: 'afogamento_akuma',
            alvoId: alvo.id,
            mensagem: `🌊 MALDIÇÃO DO MAR! ${alvo.nome} (usuário de Akuma no Mi) caiu na água e afundou instantaneamente!`
          });
        } else {
          eventos.push({
            tipo: 'queda_agua_nadador',
            alvoId: alvo.id,
            mensagem: `🌊 ${alvo.nome} foi arremessado na água, mas sabe nadar!`
          });
        }
        break;
      }
    }

    return eventos;
  }
}
