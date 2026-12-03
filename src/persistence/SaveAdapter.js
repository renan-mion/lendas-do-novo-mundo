/**
 * Interface base / adaptador unificado de persistência delegando ao backend
 * de armazenamento da plataforma ativa (WebStorage, DesktopStorage ou MobileStorage).
 */
export class SaveAdapter {
  constructor(storageBackend) {
    this.backend = storageBackend;
  }

  async write(chave, payloadString) {
    return this.backend.gravar(chave, payloadString);
  }

  async read(chave) {
    return this.backend.ler(chave);
  }

  async remove(chave) {
    return this.backend.remover(chave);
  }

  async listKeys(prefixo = '') {
    return this.backend.listarChaves(prefixo);
  }
}
