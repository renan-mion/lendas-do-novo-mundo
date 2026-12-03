/**
 * Executa as ações táticas de combate naval:
 * - disparar_canhao
 * - manobra_evasiva
 * - aproximar
 * - recuar
 * - ataque_especial_naval
 * - tentar_fuga
 * - abordar
 */
export class NavalActionResolver {
  constructor({ damageManager, damageCalculator, targetResolver, pursuitManager }) {
    this.damageManager = damageManager;
    this.damageCalculator = damageCalculator;
    this.targetResolver = targetResolver;
    this.pursuitManager = pursuitManager;
  }

  executarAcaoJogador(estado, acao, opcoes = {}) {
    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const navioJogador = estado.navioJogador;

    if (acao === 'aproximar') {
      if (estado.distancia <= 1) {
        return { ok: false, motivo: 'As embarcações já estão em distância mínima (1 milha)!' };
      }
      estado.distancia = Math.max(1, estado.distancia - 1);
      const msg = `⛵ ${navioJogador.nome} avançou a todo pano! Distância reduzida para ${estado.distancia} milha(s).`;
      estado.registrarLog(msg);
      return { ok: true, acao, mensagem: msg };
    }

    if (acao === 'recuar') {
      if (estado.distancia >= 6) {
        return { ok: false, motivo: 'Você já está na distância máxima de artilharia (6 milhas).' };
      }
      estado.distancia = Math.min(6, estado.distancia + 1);
      const msg = `🧭 ${navioJogador.nome} manobrou para ganhar distância (${estado.distancia} milhas).`;
      estado.registrarLog(msg);
      return { ok: true, acao, mensagem: msg };
    }

    if (acao === 'manobra_evasiva') {
      estado.manobraEvasivaAtiva = true;
      const msg = `🌊 ${navioJogador.nome} executou manobra evasiva contra as ondas!`;
      estado.registrarLog(msg);
      return { ok: true, acao, mensagem: msg };
    }

    if (acao === 'disparar_canhao' || acao === 'ataque_especial_naval') {
      const armas = navioJogador.armamentos || [];
      const arma =
        opcoes.armaId
          ? armas.find((a) => a.id === opcoes.armaId) || armas[0]
          : acao === 'ataque_especial_naval' && armas[1]
          ? armas[1]
          : armas[0];

      if (!arma) {
        return { ok: false, motivo: 'Nenhum armamento instalado no navio!' };
      }

      if ((estado.recargasJogador[arma.id] || 0) > 0) {
        return {
          ok: false,
          motivo: `${arma.nome} ainda está recarregando (${estado.recargasJogador[arma.id]} turno(s)).`
        };
      }

      if (!this.targetResolver.estaNoAlcanceArma(arma, estado.distancia)) {
        return {
          ok: false,
          motivo: `${arma.nome} possui alcance ${arma.alcance}, mas o inimigo está a ${estado.distancia} milhas.`
        };
      }

      const alvo = this.targetResolver.obterAlvoValido(estado, opcoes.alvoId);
      if (!alvo) {
        return { ok: false, motivo: 'Nenhum navio inimigo ativo para alvejar.' };
      }

      const multEspecial = acao === 'ataque_especial_naval' ? 1.35 : 1.0;
      const calculo = this.damageCalculator.calcularAcertoEDano({
        atacante: navioJogador,
        defensor: alvo,
        arma: { ...arma, danoEfetivo: Math.round((arma.danoEfetivo || arma.danoBase) * multEspecial) },
        distancia: estado.distancia,
        bonusAtirador: opcoes.bonusAtirador || 0,
        bonusDanoFixo: opcoes.bonusDanoFixo || 0,
        rng
      });

      if ((arma.recarga || 1) > 1) {
        estado.recargasJogador[arma.id] = arma.recarga;
      }

      if (!calculo.acertou) {
        const msg = `💦 Disparo de ${arma.nome} passou raspando pelo casco de ${alvo.nome}!`;
        estado.registrarLog(msg);
        return { ok: true, acao, acertou: false, mensagem: msg };
      }

      const resDano = this.damageManager.aplicarDano(alvo, calculo.danoBruto);
      const msg = resDano.destruido
        ? `💥 Impacto direto de ${arma.nome} (-${resDano.danoFinal} Casco)! ${alvo.nome} foi afundado!`
        : `💥 ${arma.nome} atingiu ${alvo.nome} (-${resDano.danoFinal} Casco • ${resDano.cascoAtual}/${resDano.cascoMax})!`;
      estado.registrarLog(msg);
      return { ok: true, acao, acertou: true, resDano, alvoId: alvo.id, mensagem: msg };
    }

    if (acao === 'tentar_fuga') {
      const alvoRef = this.targetResolver.obterAlvoValido(estado);
      const chanceFuga = this.pursuitManager.calcularChanceFuga({
        navioJogador,
        navioInimigo: alvoRef,
        distancia: estado.distancia,
        clima: estado.clima,
        bonusManobra: (estado.manobraEvasivaAtiva ? 0.12 : 0) + (opcoes.bonusFugaNaval || 0)
      });

      const escapou = rng() < chanceFuga;
      const msg = escapou
        ? `⛵ Fuga bem-sucedida! ${navioJogador.nome} rompeu o cerco naval!`
        : `⚓ Tentativa de fuga falhou (${Math.round(chanceFuga * 100)}% de chance)! Os inimigos bloquearam a passagem.`;
      estado.registrarLog(msg);
      return { ok: true, acao, escapou, chanceFuga, mensagem: msg };
    }

    if (acao === 'abordar') {
      const alvo = this.targetResolver.obterAlvoValido(estado, opcoes.alvoId);
      const check = this.targetResolver.podeAbordar(estado, alvo);
      if (!check.ok) {
        return { ok: false, motivo: check.motivo };
      }
      const msg = `🪝 Ganchos lançados! A tripulação prepara abordagem contra ${alvo.nome}!`;
      estado.registrarLog(msg);
      return { ok: true, acao, abordagemPronta: true, alvo, mensagem: msg };
    }

    return { ok: false, motivo: `Ação naval desconhecida: ${acao}` };
  }

  executarTurnoInimigos(estado, opcoes = {}) {
    const rng = typeof opcoes.rng === 'function' ? opcoes.rng : Math.random;
    const logs = [];

    for (const inimigo of estado.obterInimigosVivos()) {
      if ((estado.navioJogador.cascoAtual ?? 0) <= 0) break;

      const arma = (inimigo.armamentos || [])[0];
      if (!arma || !this.targetResolver.estaNoAlcanceArma(arma, estado.distancia)) {
        estado.distancia = Math.max(1, estado.distancia - 1);
        const msgAprox = `🚢 ${inimigo.nome} avançou para entrar em alcance de tiro (Distância: ${estado.distancia}).`;
        estado.registrarLog(msgAprox);
        logs.push(msgAprox);
        continue;
      }

      const calculo = this.damageCalculator.calcularAcertoEDano({
        atacante: inimigo,
        defensor: estado.navioJogador,
        arma,
        distancia: estado.distancia,
        manobraEvasivaDefensor: estado.manobraEvasivaAtiva,
        bonusEvasaoDefensor: opcoes.bonusEvasaoDefensor || 0,
        rng
      });

      if (!calculo.acertou) {
        const msgMiss = `🌊 ${inimigo.nome} disparou ${arma.nome}, mas seu timoneiro desviou do tiro!`;
        estado.registrarLog(msgMiss);
        logs.push(msgMiss);
        continue;
      }

      const resDano = this.damageManager.aplicarDano(estado.navioJogador, calculo.danoBruto);
      const msgHit = `🔥 ${inimigo.nome} acertou ${estado.navioJogador.nome} com ${arma.nome} (-${resDano.danoFinal} Casco • ${resDano.cascoAtual}/${resDano.cascoMax})!`;
      estado.registrarLog(msgHit);
      logs.push(msgHit);
    }

    return logs;
  }
}
