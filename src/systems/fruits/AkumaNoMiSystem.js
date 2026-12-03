import logiaFruits from '../../data/fruits/logia.json';
import parameciaFruits from '../../data/fruits/paramecia.json';
import zoanFruits from '../../data/fruits/zoan.json';

/**
 * Gerencia o catálogo modular de Akuma no Mi (Logia, Paramecia, Zoan),
 * consumo, requisitos, domínio, despertar e técnicas disponíveis.
 */
export class AkumaNoMiSystem {
  constructor(frutasExtras = []) {
    this.catalogo = [
      ...structuredClone(logiaFruits),
      ...structuredClone(parameciaFruits),
      ...structuredClone(zoanFruits),
      ...structuredClone(frutasExtras)
    ];
  }

  registrarFruta(definicaoFruta) {
    if (!definicaoFruta?.id || this.obterPorId(definicaoFruta.id)) return false;
    this.catalogo.push(structuredClone(definicaoFruta));
    return true;
  }

  listarTodas() {
    return structuredClone(this.catalogo);
  }

  listarPorCategoria(categoria) {
    return this.catalogo.filter((f) => f.categoria === categoria);
  }

  obterPorId(id) {
    return this.catalogo.find((f) => f.id === id) || null;
  }

  podeConsumir(jogador, frutaId) {
    const fruta = this.obterPorId(frutaId);
    if (!fruta) return { ok: false, motivo: 'Fruta não encontrada.' };
    if (jogador.akumaNoMi && fruta.requisitos?.semOutraFruta) {
      return { ok: false, motivo: 'Consumir uma segunda Akuma no Mi é fatal!' };
    }
    if (jogador.nivel < (fruta.requisitos?.nivelMinimo || 1)) {
      return { ok: false, motivo: `Requer Nível ${fruta.requisitos.nivelMinimo}.` };
    }
    return { ok: true, motivo: null };
  }

  consumirFruta(jogador, frutaId) {
    const check = this.podeConsumir(jogador, frutaId);
    if (!check.ok) return check;

    const fruta = structuredClone(this.obterPorId(frutaId));
    jogador.akumaNoMi = fruta;
    jogador.podeNadar = false;
    return { ok: true, fruta };
  }

  treinarDominio(jogador, xpGanho = 50) {
    const fruta = jogador.akumaNoMi;
    if (!fruta || !fruta.dominio) return null;

    fruta.dominio.xpAtual += xpGanho;
    while (
      fruta.dominio.nivelAtual < fruta.dominio.nivelMaximo &&
      fruta.dominio.xpAtual >= fruta.dominio.xpPorNivel
    ) {
      fruta.dominio.xpAtual -= fruta.dominio.xpPorNivel;
      fruta.dominio.nivelAtual += 1;
      fruta.dano_base = (fruta.dano_base || 20) + 3;
    }

    if (
      fruta.despertar &&
      !fruta.despertar.desbloqueado &&
      fruta.dominio.nivelAtual >= fruta.despertar.dominioRequerido &&
      jogador.nivel >= fruta.despertar.nivelRequerido
    ) {
      fruta.despertar.desbloqueado = true;
      fruta.dano_base += fruta.despertar.bonusDano || 15;
    }

    return fruta;
  }

  obterTecnicasDesbloqueadas(fruta) {
    if (!fruta) return [];
    const nivelDom = fruta.dominio?.nivelAtual || 1;
    return (fruta.tecnicas || []).filter((t) => nivelDom >= (t.dominioMinimo || 1));
  }
}
