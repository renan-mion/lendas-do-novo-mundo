/**
 * Regras oficiais de Kairoseki (Pedra do Mar / Seastone) do Dungeons & Devil Fruits:
 * - Armas com Kairoseki atravessam a intangibilidade Logia mesmo sem Haki do Armamento
 * - Ao atingir um usuário de Akuma no Mi, força teste de resistência (1d20 sem modificadores vs CD 20
 *   para incapacitar no turno, e sempre suprime poderes de Akuma no Mi temporariamente)
 * - Escudos/acessórios de Kairoseki reduzem dano recebido de poderes de Fruta do Diabo
 * - Usuários de Akuma no Mi sofrem penalidade se empunharem arma maciça de Kairoseki (exceto pontaApenas).
 */
export class SeastoneSystem {
  armaPossuiKairoseki(unidade) {
    return Boolean(unidade?.equipamentos?.arma?.kairoseki);
  }

  acessorioPossuiKairoseki(unidade) {
    return Boolean(unidade?.equipamentos?.acessorio?.kairoseki);
  }

  unidadeEhUsuarioAkuma(unidade) {
    return Boolean(unidade?.usuarioAkuma || unidade?.akumaNoMi);
  }

  /**
   * Verifica se uma arma maciça de Kairoseki enfraquece seu próprio portador (usuário de Fruta).
   */
  verificarCompatibilidadePortador(jogador, item) {
    if (!item?.kairoseki || item.pontaApenas) {
      return { penalidade: false, aviso: null };
    }
    if (this.unidadeEhUsuarioAkuma(jogador)) {
      return {
        penalidade: true,
        aviso: `⚠️ ${item.nome} é feito de Kairoseki puro! Como usuário de Akuma no Mi, você sofre -2 de dano físico ao segurá-lo diretamente.`
      };
    }
    return { penalidade: false, aviso: null };
  }

  /**
   * Calcula efeito do impacto de Kairoseki contra um alvo usuário de Akuma no Mi.
   */
  aplicarContatoKairoseki(atacante, alvo, rng = Math.random, opcoes = {}) {
    const forcarKairoseki = Boolean(opcoes.forcarKairoseki);
    if (!forcarKairoseki && !this.armaPossuiKairoseki(atacante)) {
      return { aplicado: false, bonusDano: 0, incapacitado: false, suprimido: false, logs: [] };
    }

    if (!this.unidadeEhUsuarioAkuma(alvo)) {
      return { aplicado: false, bonusDano: 0, incapacitado: false, suprimido: false, logs: [] };
    }

    const logs = [];
    if (!alvo.status) alvo.status = {};

    const rolagemSave = Math.floor(rng() * 20) + 1;
    const cd = 20;
    const incapacitado = rolagemSave < cd;
    const turnosSupressao = opcoes.turnosSupressao || 2;

    alvo.status.enfraquecidoKairosekiTurnos = Math.max(
      alvo.status.enfraquecidoKairosekiTurnos || 0,
      turnosSupressao
    );
    if (incapacitado) {
      alvo.status.atordoado = true;
    }

    const bonusDano = opcoes.bonusDano ?? 4;
    logs.push(
      `⛓️ KAIROSEKI! O contato com Pedra do Mar drenou as forças de ${alvo.nome} (Save ${rolagemSave} vs CD ${cd}): poderes de Akuma no Mi suprimidos por ${turnosSupressao} turno(s)${
        incapacitado ? ' e alvo incapacitado!' : '!'
      }`
    );

    return {
      aplicado: true,
      rolagemSave,
      cd,
      bonusDano,
      incapacitado,
      suprimido: true,
      logs
    };
  }

  /**
   * Verifica se o usuário está impedido de usar técnicas de Akuma no Mi devido ao Kairoseki.
   */
  estaSuprimidoPorKairoseki(unidade) {
    return Boolean((unidade?.status?.enfraquecidoKairosekiTurnos || 0) > 0);
  }

  reduzirDanoPoderAkumaPorDefesaKairoseki(defensor, dano) {
    if (!this.acessorioPossuiKairoseki(defensor)) return { danoFinal: dano, reduzido: 0 };
    const reduzido = Math.min(dano - 1, Math.max(3, Math.round(dano * 0.25)));
    return { danoFinal: Math.max(1, dano - reduzido), reduzido };
  }

  avancarTurnoStatus(unidade) {
    if (!unidade?.status) return;
    if ((unidade.status.enfraquecidoKairosekiTurnos || 0) > 0) {
      unidade.status.enfraquecidoKairosekiTurnos -= 1;
    }
  }
}
