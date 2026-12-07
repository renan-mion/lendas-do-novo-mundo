/**
 * Carregador sob demanda para manifestos de protótipos de corpos humanos (Etapa 24.10.1).
 * Mantém manifestos volumosos (~1,6 MB+) fora do boot normal do jogo (`DataLoaderService`).
 */
const cacheManifestos = new Map();

export async function carregarManifestoCorposPrototipo(versao = 'v3') {
  const chave = String(versao || 'v3').toLowerCase();
  if (cacheManifestos.has(chave)) {
    return structuredClone(cacheManifestos.get(chave));
  }

  let modulo;
  if (chave === 'humanoid' || chave === 'humanoid_v1' || chave === '24.11') {
    const caminho = '../data/character/humanoid_manifest.json';
    modulo = await import(/* @vite-ignore */ caminho);
  } else if (chave === 'sd_top_adventurer') {
    const caminho = '../data/character/sd_top_adventurer_manifest.json';
    modulo = await import(/* @vite-ignore */ caminho);
  } else if (chave === 'sd_v1' || chave === 'humanoid_sd_v1' || chave === '24.10.5.3') {
    modulo = await import('../data/character/humanoid_sd_v1_manifest.json');
  } else if (chave === 'clothing_sd_v1') {
    modulo = await import('../data/character/clothing_sd_v1_manifest.json');
  } else if (chave === 'clothing_side_v1' || chave === '24.10.5.2') {
    modulo = await import('../data/character/clothing_side_v1_manifest.json');
  } else if (chave === 'side_v1' || chave === 'humanoid_side_v1' || chave === '24.10.5.1') {
    modulo = await import('../data/character/humanoid_side_v1_manifest.json');
  } else if (chave === 'racial_v1' || chave === '24.10.3') {
    modulo = await import('../data/character/racial_library_v1_manifest.json');
  } else if (chave === 'v3') {
    modulo = await import('../data/character/human_bases_v3_manifest.json');
  } else if (chave === 'v2') {
    modulo = await import('../data/character/human_bases_v2_manifest.json');
  } else if (chave === '24.9' || chave === 'v1') {
    modulo = await import('../data/character/human_bases_manifest.json');
  } else {
    throw new Error(`Versão de manifesto de corpos desconhecida: "${versao}".`);
  }

  const dados = modulo?.default || modulo;
  cacheManifestos.set(chave, dados);
  return structuredClone(dados);
}

export function limparCacheManifestosPrototipo() {
  const total = cacheManifestos.size;
  cacheManifestos.clear();
  return total;
}
