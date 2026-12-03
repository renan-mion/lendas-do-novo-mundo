export const TILES_OCEANO = Object.freeze({
  MAR_ABERTO: 8,
  ILHA_OCEANO: 9,
  NAUFRAGIO: 10,
  REDEMOINHO: 11,
  NAVIO_INIMIGO: 12,
  RED_LINE: 13,
  CALM_BELT: 14,
  REVERSE_MOUNTAIN: 15,
  NAVIO_MERCANTE: 16,
  CRIATURA_MARITIMA: 17,
  ILHA_SILHUETA: 18
});

export const INFO_TILES_OCEANO = Object.freeze({
  [TILES_OCEANO.MAR_ABERTO]: { nome: 'Mar Aberto', navegavel: true, custoSuprimento: 1, corBase: '#0369a1', corDetalhe: '#38bdf8' },
  [TILES_OCEANO.ILHA_OCEANO]: { nome: 'Ilha Descoberta', navegavel: true, custoSuprimento: 1, corBase: '#0369a1', corDetalhe: '#16a34a' },
  [TILES_OCEANO.ILHA_SILHUETA]: { nome: 'Silhueta Distante no Horizonte', navegavel: true, custoSuprimento: 1, corBase: '#0369a1', corDetalhe: '#64748b' },
  [TILES_OCEANO.NAUFRAGIO]: { nome: 'Destroços Flutuantes', navegavel: true, custoSuprimento: 1, corBase: '#0369a1', corDetalhe: '#d97706' },
  [TILES_OCEANO.REDEMOINHO]: { nome: 'Correnteza Violenta', navegavel: true, custoSuprimento: 2, corBase: '#0284c7', corDetalhe: '#e0f2fe' },
  [TILES_OCEANO.NAVIO_INIMIGO]: { nome: 'Navio Hostil', navegavel: true, custoSuprimento: 1, corBase: '#0369a1', corDetalhe: '#ef4444' },
  [TILES_OCEANO.NAVIO_MERCANTE]: { nome: 'Navio Mercante', navegavel: true, custoSuprimento: 1, corBase: '#0369a1', corDetalhe: '#facc15' },
  [TILES_OCEANO.CRIATURA_MARITIMA]: { nome: 'Criatura Marítima', navegavel: true, custoSuprimento: 1, corBase: '#0369a1', corDetalhe: '#14b8a6' },
  [TILES_OCEANO.RED_LINE]: { nome: 'Red Line (Continente Intransponível)', navegavel: false, custoSuprimento: 0, corBase: '#991b1b', corDetalhe: '#7f1d1d' },
  [TILES_OCEANO.CALM_BELT]: { nome: 'Calm Belt (Ninho de Reis dos Mares)', navegavel: true, custoSuprimento: 2, corBase: '#38bdf8', corDetalhe: '#bae6fd' },
  [TILES_OCEANO.REVERSE_MOUNTAIN]: { nome: 'Reverse Mountain (Entrada da Grand Line)', navegavel: true, custoSuprimento: 1, corBase: '#b45309', corDetalhe: '#38bdf8' }
});
