/**
 * Perfis de orçamento de desempenho multiplataforma (Web, Electron Desktop e Android Capacitor).
 * Controla raio de streaming por chunks, limite de sprites/draw calls ativos,
 * carregamento sob demanda por bioma e política de descarte de texturas.
 */
export const PERFIS_DESEMPENHO_PLATAFORMA = Object.freeze({
  mobile: {
    id: 'mobile',
    nome: 'Android Intermediário (Capacitor)',
    raioChunksExploracao: 1,
    maxSpritesMapaAtivos: 1800,
    maxTexturasCacheNaoCriticas: 48,
    usarAtlasPreferencial: true,
    animacoesAmbientaisReduzidas: true,
    precarregarTodosBiomasNoBoot: false,
    margemCullingPx: 48
  },
  web: {
    id: 'web',
    nome: 'Navegador Web (Vite)',
    raioChunksExploracao: 2,
    maxSpritesMapaAtivos: 3600,
    maxTexturasCacheNaoCriticas: 96,
    usarAtlasPreferencial: true,
    animacoesAmbientaisReduzidas: false,
    precarregarTodosBiomasNoBoot: false,
    margemCullingPx: 64
  },
  desktop: {
    id: 'desktop',
    nome: 'Windows Desktop (Electron)',
    raioChunksExploracao: 2,
    maxSpritesMapaAtivos: 5000,
    maxTexturasCacheNaoCriticas: 160,
    usarAtlasPreferencial: true,
    animacoesAmbientaisReduzidas: false,
    precarregarTodosBiomasNoBoot: false,
    margemCullingPx: 96
  }
});

export function resolverPerfilDesempenho(platformManager = null) {
  if (!platformManager) return structuredClone(PERFIS_DESEMPENHO_PLATAFORMA.web);
  if (platformManager.isMobile?.()) return structuredClone(PERFIS_DESEMPENHO_PLATAFORMA.mobile);
  if (platformManager.isDesktop?.()) return structuredClone(PERFIS_DESEMPENHO_PLATAFORMA.desktop);
  return structuredClone(PERFIS_DESEMPENHO_PLATAFORMA.web);
}
