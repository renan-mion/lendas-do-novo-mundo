/**
 * Adaptador de armazenamento para Navegadores (Web):
 * utiliza IndexedDB como armazenamento principal para volumes maiores
 * e mantém espelho síncrono/fallback em localStorage para compatibilidade.
 */
export class WebStorage {
  constructor(opcoes = {}) {
    this.dbName = opcoes.dbName || 'LendasDoNovoMundoDB';
    this.storeName = opcoes.storeName || 'saves';
    this.localStorage = opcoes.localStorage || globalThis.localStorage || null;
    this.indexedDB = opcoes.indexedDB || globalThis.indexedDB || null;
  }

  abrirBanco() {
    if (!this.indexedDB) return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = this.indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(this.storeName)) {
            db.createObjectStore(this.storeName);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async gravar(chave, valorSerializado) {
    try {
      this.localStorage?.setItem(chave, valorSerializado);
    } catch {
      // Se exceder quota do localStorage, segue com IndexedDB
    }

    const db = await this.abrirBanco();
    if (!db) return true;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).put(valorSerializado, chave);
        tx.oncomplete = () => {
          db.close();
          resolve(true);
        };
        tx.onerror = () => {
          db.close();
          resolve(false);
        };
      } catch {
        db.close();
        resolve(false);
      }
    });
  }

  async ler(chave) {
    const db = await this.abrirBanco();
    if (db) {
      const doIdb = await new Promise((resolve) => {
        try {
          const tx = db.transaction(this.storeName, 'readonly');
          const req = tx.objectStore(this.storeName).get(chave);
          req.onsuccess = () => {
            db.close();
            resolve(req.result ?? null);
          };
          req.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          db.close();
          resolve(null);
        }
      });
      if (doIdb !== null) return doIdb;
    }

    return this.localStorage?.getItem(chave) ?? null;
  }

  async remover(chave) {
    this.localStorage?.removeItem(chave);
    const db = await this.abrirBanco();
    if (!db) return true;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).delete(chave);
        tx.oncomplete = () => {
          db.close();
          resolve(true);
        };
        tx.onerror = () => {
          db.close();
          resolve(false);
        };
      } catch {
        db.close();
        resolve(false);
      }
    });
  }

  async listarChaves(prefixo = '') {
    const chaves = new Set();
    if (this.localStorage) {
      for (let i = 0; i < this.localStorage.length; i++) {
        const k = this.localStorage.key(i);
        if (k && k.startsWith(prefixo)) chaves.add(k);
      }
    }

    const db = await this.abrirBanco();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(this.storeName, 'readonly');
          const req = tx.objectStore(this.storeName).getAllKeys();
          req.onsuccess = () => {
            (req.result || []).forEach((k) => {
              if (typeof k === 'string' && k.startsWith(prefixo)) chaves.add(k);
            });
            db.close();
            resolve();
          };
          req.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          db.close();
          resolve();
        }
      });
    }

    return [...chaves];
  }
}
