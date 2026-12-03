import { CapacitorPluginBridge } from './CapacitorPluginBridge.js';

/**
 * Adaptador de armazenamento para Android (Capacitor):
 * utiliza @capacitor/filesystem (Directory.Data privado do app) como armazenamento principal,
 * @capacitor/preferences como camada secundária e fallback seguro para localStorage.
 */
export class MobileStorage {
  constructor(opcoes = {}) {
    this.bridge = opcoes.pluginBridge || new CapacitorPluginBridge(opcoes);
    this.fallbackLocalStorage = opcoes.localStorage || globalThis.localStorage || null;
    this.diretorio = 'saves';
  }

  normalizarCaminho(chave) {
    const seguro = String(chave).replace(/[^a-zA-Z0-9_-]/g, '_');
    return `${this.diretorio}/${seguro}.json`;
  }

  async gravar(chave, valorSerializado) {
    const resFs = await this.bridge.writeFileData(
      this.normalizarCaminho(chave),
      valorSerializado
    );
    if (resFs.ok) {
      return true;
    }

    const okPref = await this.bridge.setPreference(chave, valorSerializado);
    if (okPref) {
      return true;
    }

    try {
      this.fallbackLocalStorage?.setItem(chave, valorSerializado);
      return true;
    } catch {
      return false;
    }
  }

  async ler(chave) {
    const resFs = await this.bridge.readFileData(this.normalizarCaminho(chave));
    if (resFs.ok && resFs.data !== null) {
      return resFs.data;
    }

    const prefVal = await this.bridge.getPreference(chave);
    if (prefVal !== null) {
      return prefVal;
    }

    return this.fallbackLocalStorage?.getItem(chave) ?? null;
  }

  async remover(chave) {
    await this.bridge.deleteFileData(this.normalizarCaminho(chave));
    await this.bridge.removePreference(chave);
    try {
      this.fallbackLocalStorage?.removeItem(chave);
    } catch {
      // Ignora erro de storage
    }
    return true;
  }

  async listarChaves(prefixo = '') {
    const resFs = await this.bridge.listFilesData(this.diretorio);
    if (resFs.ok) {
      return resFs.files
        .map((f) => (typeof f === 'string' ? f : f.name))
        .map((nome) => nome.replace(/\.json$/, ''))
        .filter((k) => k.startsWith(prefixo));
    }

    const lista = [];
    if (this.fallbackLocalStorage) {
      for (let i = 0; i < this.fallbackLocalStorage.length; i++) {
        const k = this.fallbackLocalStorage.key(i);
        if (k && k.startsWith(prefixo)) lista.push(k);
      }
    }
    return lista;
  }
}
