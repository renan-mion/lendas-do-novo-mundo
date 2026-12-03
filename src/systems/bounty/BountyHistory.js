/**
 * Registra todos os marcos e motivos que elevaram a recompensa pela cabeça
 * do capitão ou dos integrantes da tripulação.
 */
export class BountyHistory {
  constructor() {
    this.registros = [];
  }

  adicionar(registro) {
    const item = {
      id: `bounty_hist_${this.registros.length + 1}`,
      alvoTipo: registro.alvoTipo || 'capitao',
      alvoId: registro.alvoId || 'jogador',
      alvoNome: registro.alvoNome || 'Capitão',
      tipoEvento: registro.tipoEvento || 'conquista_ilha',
      motivo: registro.motivo,
      territorioId: registro.territorioId || null,
      valorAnterior: registro.valorAnterior,
      aumento: registro.aumento,
      valorNovo: registro.valorNovo,
      dataRegistro: registro.dataRegistro || new Date().toISOString()
    };
    this.registros.unshift(item);
    return item;
  }

  listar(filtro = {}) {
    return this.registros
      .filter((r) => !filtro.alvoTipo || r.alvoTipo === filtro.alvoTipo)
      .filter((r) => !filtro.alvoId || r.alvoId === filtro.alvoId)
      .map((r) => structuredClone(r));
  }

  obterUltimoMarco(alvoTipo = 'capitao', alvoId = 'jogador') {
    const encontrado = this.registros.find(
      (r) => r.alvoTipo === alvoTipo && r.alvoId === alvoId
    );
    return encontrado ? structuredClone(encontrado) : null;
  }

  serializar() {
    return structuredClone(this.registros);
  }

  restaurar(listaSalva) {
    this.registros = Array.isArray(listaSalva) ? structuredClone(listaSalva) : [];
  }
}
