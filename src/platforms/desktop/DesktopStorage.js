/**
 * Adaptador de armazenamento para Windows (Electron):
 * grava arquivos JSON no diretório oficial de dados do usuário (userData/saves)
 * através da ponte segura exposta pelo preload, sem escrever na pasta de instalação.
 */
export class DesktopStorage {
  constructor(opcoes = {}) {
    this.bridge = opcoes.bridge || globalThis.window?.desktopBridge || null;
    this.fallbackLocalStorage = opcoes.localStorage || globalThis.localStorage || null;
  }

  async gravar(chave, valorSerializado) {
    if (this.bridge?.gravarSlotArquivo) {
      const res = await this.bridge.gravarSlotArquivo(chave, valorSerializado);
      return Boolean(res?.ok);
    }
    if (this.bridge?.gravarSaveArquivo) {
      const res = await this.bridge.gravarSaveArquivo(valorSerializado);
      return Boolean(res?.ok);
    }
    this.fallbackLocalStorage?.setItem(chave, valorSerializado);
    return true;
  }

  async ler(chave) {
    if (this.bridge?.lerSlotArquivo) {
      const res = await this.bridge.lerSlotArquivo(chave);
      return res?.ok ? res.conteudo : null;
    }
    if (this.bridge?.lerSaveArquivo) {
      const res = await this.bridge.lerSaveArquivo();
      return res?.ok ? res.conteudo : null;
    }
    return this.fallbackLocalStorage?.getItem(chave) ?? null;
  }

  async remover(chave) {
    if (this.bridge?.removerSlotArquivo) {
      const res = await this.bridge.removerSlotArquivo(chave);
      return Boolean(res?.ok);
    }
    if (this.bridge?.removerSaveArquivo) {
      const res = await this.bridge.removerSaveArquivo();
      return Boolean(res?.ok);
    }
    this.fallbackLocalStorage?.removeItem(chave);
    return true;
  }

  async listarChaves(prefixo = '') {
    if (this.bridge?.listarSlotsArquivo) {
      const res = await this.bridge.listarSlotsArquivo(prefixo);
      return res?.ok && Array.isArray(res.chaves) ? res.chaves : [];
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
