export const PALETAS_BIOMA = Object.freeze({
  tropical: {
    nome: 'Tropical / Planície',
    agua: '#1d4ed8',
    borda: '#fde047',
    solo: '#16a34a',
    detalheSolo: '#15803d',
    obstaculo: '#475569'
  },
  inverno: {
    nome: 'Ilha de Inverno (Neve)',
    agua: '#1e40af',
    borda: '#cbd5e1',
    solo: '#f1f5f9',
    detalheSolo: '#94a3b8',
    obstaculo: '#38bdf8'
  },
  deserto: {
    nome: 'Reino Desértico (Dunas)',
    agua: '#0284c7',
    borda: '#f59e0b',
    solo: '#fbbf24',
    detalheSolo: '#d97706',
    obstaculo: '#92400e'
  },
  vulcanico: {
    nome: 'Vulcânico / Cinzas',
    agua: '#1e3a8a',
    borda: '#44403c',
    solo: '#292524',
    detalheSolo: '#ef4444',
    obstaculo: '#ea580c'
  },
  sombrio: {
    nome: 'Floresta Sombria / Névoa',
    agua: '#172554',
    borda: '#4c1d95',
    solo: '#312e81',
    detalheSolo: '#6d28d9',
    obstaculo: '#1e1b4b'
  },
  outonal: {
    nome: 'Terras Outonais / Cerejeiras',
    agua: '#1d4ed8',
    borda: '#fed7aa',
    solo: '#ea580c',
    detalheSolo: '#f472b6',
    obstaculo: '#7c2d12'
  },
  ceu: {
    nome: 'Ilha do Céu (Mar Branco)',
    agua: '#e0f2fe',
    borda: '#bae6fd',
    solo: '#f8fafc',
    detalheSolo: '#fde047',
    obstaculo: '#94a3b8'
  }
});

export function obterPaletaBioma(chaveBioma) {
  return PALETAS_BIOMA[chaveBioma] || PALETAS_BIOMA.tropical;
}
