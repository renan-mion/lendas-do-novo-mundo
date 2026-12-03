/**
 * Normaliza e valida caminhos públicos de assets para funcionar de forma idêntica
 * nas três plataformas suportadas pelo projeto:
 * - Web (Vite dev server / build com base './')
 * - Desktop Windows (Electron loadFile('dist/index.html') via protocolo file://)
 * - Mobile Android (Capacitor webDir 'dist' com androidScheme 'https')
 *
 * Regra crítica multiplataforma:
 * Caminhos iniciados com '/' (ex.: '/assets/...') quebram em Electron empacotado
 * (protocolo file://). Todos os caminhos resolvidos devem ser relativos a public/
 * no formato 'assets/<categoria>/<arquivo>.png'.
 */
export const PREFIXO_PUBLICO_ASSETS = 'assets/';

export class AssetPathResolver {
  constructor(opcoes = {}) {
    this.prefixoBase = opcoes.prefixoBase ?? '';
  }

  /**
   * Normaliza barras, remove prefixos redundantes ('public/', './', '/')
   * e retorna o caminho canônico relativo ('assets/...').
   */
  normalizarCaminho(caminhoBruto) {
    if (typeof caminhoBruto !== 'string') return '';
    let limpo = caminhoBruto.trim().replace(/\\/g, '/');
    limpo = limpo.replace(/^\.\//, '');
    limpo = limpo.replace(/^public\//, '');
    limpo = limpo.replace(/^\/+/, '');
    return limpo;
  }

  /**
   * Resolve o caminho final para entrega ao Phaser Loader respeitando
   * Web, Electron e Capacitor Android.
   */
  resolverParaLoader(caminhoBruto, plataforma = 'web') {
    const normalizado = this.normalizarCaminho(caminhoBruto);
    if (!normalizado) return '';
    const prefixo = this.prefixoBase ? `${this.prefixoBase.replace(/\/+$/, '')}/` : '';
    // Em Web (base './'), Electron (file://) e Capacitor (https://localhost),
    // caminhos relativos sem barra inicial resolvem consistentemente a partir de dist/index.html.
    if (plataforma === 'desktop' || plataforma === 'mobile' || plataforma === 'web') {
      return `${prefixo}${normalizado}`;
    }
    return `${prefixo}${normalizado}`;
  }

  /**
   * Converte um caminho do manifesto ('assets/...') para o caminho físico
   * correspondente dentro do repositório ('public/assets/...').
   */
  resolverCaminhoFisicoPublic(caminhoBruto) {
    const normalizado = this.normalizarCaminho(caminhoBruto);
    if (!normalizado) return '';
    return `public/${normalizado}`;
  }

  /**
   * Valida compatibilidade do caminho bruto declarado no manifesto antes da normalização.
   */
  validarCaminhoDeclarado(caminhoBruto) {
    const problemas = [];
    if (typeof caminhoBruto !== 'string' || !caminhoBruto.trim()) {
      return { valido: false, problemas: ['Caminho ausente ou vazio.'], normalizado: '' };
    }

    const bruto = caminhoBruto.trim();
    if (bruto.startsWith('/')) {
      problemas.push('Caminho absoluto iniciado com "/" quebra em builds Electron (file://). Use caminho relativo "assets/...".');
    }
    if (bruto.startsWith('public/')) {
      problemas.push('Caminho não deve incluir o prefixo "public/"; o Vite serve public/ na raiz.');
    }
    if (bruto.includes('\\')) {
      problemas.push('Use barras "/" em vez de "\\" para compatibilidade multiplataforma.');
    }
    if (bruto.includes('..')) {
      problemas.push('Path traversal ("..") não é permitido em caminhos de assets.');
    }

    const normalizado = this.normalizarCaminho(bruto);
    if (!normalizado.startsWith(PREFIXO_PUBLICO_ASSETS)) {
      problemas.push(`Caminho deve estar dentro de "${PREFIXO_PUBLICO_ASSETS}". Recebido: "${bruto}".`);
    }
    if (!/\.(png|webp|json)$/i.test(normalizado)) {
      problemas.push(`Extensão não suportada para asset gráfico/atlas: "${normalizado}".`);
    }

    return {
      valido: problemas.length === 0,
      problemas,
      normalizado
    };
  }
}
