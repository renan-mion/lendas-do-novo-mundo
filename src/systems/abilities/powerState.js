/**
 * Funções puras sobre o estado de aquisição de poderes especiais.
 * A fonte de verdade continua sendo `jogador.akumaNoMi` e `jogador.haki`;
 * `jogador.poderes` é apenas o resumo registrado no save.
 */
export function derivarEstadoPoderes(jogador) {
  return {
    akumaNoMi: {
      adquirida: Boolean(jogador?.akumaNoMi),
      frutaId: jogador?.akumaNoMi?.id || null
    },
    haki: {
      tipos: (jogador?.haki || []).map((h) => h.id)
    }
  };
}

export function possuiAkumaNoMi(jogador) {
  return Boolean(jogador?.akumaNoMi);
}

export function possuiHaki(jogador, hakiId = null) {
  const lista = jogador?.haki || [];
  return hakiId ? lista.some((h) => h.id === hakiId) : lista.length > 0;
}
