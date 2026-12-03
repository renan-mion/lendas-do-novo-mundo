const { contextBridge, ipcRenderer } = require('electron');

/**
 * Ponte de segurança isolada entre Renderer e Main Process.
 * Não expõe Node.js nem acesso irrestrito ao sistema de arquivos.
 */
contextBridge.exposeInMainWorld('desktopBridge', Object.freeze({
  ehDesktop: true,
  plataformaSO: process.platform,
  alternarTelaCheia: (ativo) => ipcRenderer.invoke('desktop:alternar-tela-cheia', Boolean(ativo)),
  definirResolucaoJanela: (largura, altura) =>
    ipcRenderer.invoke('desktop:definir-resolucao', { largura, altura }),

  // APIs multi-slot (Etapa 3 / Etapa 5)
  gravarSlotArquivo: (chave, conteudo) =>
    ipcRenderer.invoke('desktop:gravar-slot', { chave, conteudo }),
  lerSlotArquivo: (chave) => ipcRenderer.invoke('desktop:ler-slot', { chave }),
  removerSlotArquivo: (chave) => ipcRenderer.invoke('desktop:remover-slot', { chave }),
  listarSlotsArquivo: (prefixo) => ipcRenderer.invoke('desktop:listar-slots', { prefixo }),

  // Retrocompatibilidade com StorageService legado
  gravarSaveArquivo: (conteudo) =>
    ipcRenderer.invoke('desktop:gravar-slot', { chave: 'campanha_principal', conteudo }),
  lerSaveArquivo: () => ipcRenderer.invoke('desktop:ler-slot', { chave: 'campanha_principal' }),
  removerSaveArquivo: () =>
    ipcRenderer.invoke('desktop:remover-slot', { chave: 'campanha_principal' }),

  // Exportação e importação portátil entre plataformas
  exportarSaveDialogo: (nomeArquivo, conteudoJson) =>
    ipcRenderer.invoke('desktop:exportar-save-dialogo', { nomeArquivo, conteudoJson }),
  importarSaveDialogo: () => ipcRenderer.invoke('desktop:importar-save-dialogo')
}));
