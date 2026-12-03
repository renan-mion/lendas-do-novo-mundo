import { app, BrowserWindow, ipcMain, dialog, Menu } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ehDev = !app.isPackaged && Boolean(process.env.VITE_DEV_SERVER_URL);

function obterDiretorioSaves() {
  return path.join(app.getPath('userData'), 'saves');
}

function sanitizarChaveArquivo(chave) {
  return String(chave || 'slot_1').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function criarJanelaPrincipal() {
  const iconePath = path.join(__dirname, '..', 'public', 'icons', 'icon-512.png');

  const janela = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 800,
    minHeight: 520,
    title: 'Lendas do Novo Mundo',
    backgroundColor: '#0b1120',
    icon: iconePath,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  Menu.setApplicationMenu(null);

  janela.once('ready-to-show', () => {
    janela.show();
  });

  if (ehDev) {
    janela.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    janela.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  return janela;
}

function registrarHandlersIpc() {
  ipcMain.handle('desktop:alternar-tela-cheia', (event, ativo) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return false;
    win.setFullScreen(Boolean(ativo));
    return win.isFullScreen();
  });

  ipcMain.handle('desktop:definir-resolucao', (event, { largura, altura }) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isFullScreen()) return false;
    win.setSize(Math.max(800, Number(largura) || 1280), Math.max(520, Number(altura) || 760));
    win.center();
    return true;
  });

  ipcMain.handle('desktop:gravar-slot', async (_event, { chave, conteudo }) => {
    try {
      const dir = obterDiretorioSaves();
      await fs.mkdir(dir, { recursive: true });
      const arquivo = path.join(dir, `${sanitizarChaveArquivo(chave)}.json`);
      await fs.writeFile(arquivo, String(conteudo), 'utf8');
      return { ok: true, caminho: arquivo };
    } catch (erro) {
      return { ok: false, erro: erro.message };
    }
  });

  ipcMain.handle('desktop:ler-slot', async (_event, { chave }) => {
    try {
      const arquivo = path.join(obterDiretorioSaves(), `${sanitizarChaveArquivo(chave)}.json`);
      const conteudo = await fs.readFile(arquivo, 'utf8');
      return { ok: true, conteudo };
    } catch {
      return { ok: false, conteudo: null };
    }
  });

  ipcMain.handle('desktop:remover-slot', async (_event, { chave }) => {
    try {
      const arquivo = path.join(obterDiretorioSaves(), `${sanitizarChaveArquivo(chave)}.json`);
      await fs.unlink(arquivo);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('desktop:listar-slots', async (_event, { prefixo }) => {
    try {
      const dir = obterDiretorioSaves();
      await fs.mkdir(dir, { recursive: true });
      const arquivos = await fs.readdir(dir);
      const chaves = arquivos
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.replace(/\.json$/, ''))
        .filter((k) => !prefixo || k.startsWith(sanitizarChaveArquivo(prefixo)));
      return { ok: true, chaves };
    } catch {
      return { ok: false, chaves: [] };
    }
  });

  ipcMain.handle('desktop:exportar-save-dialogo', async (event, { nomeArquivo, conteudoJson }) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Exportar Partida — Lendas do Novo Mundo',
      defaultPath: nomeArquivo || 'lendas-novo-mundo-save.json',
      filters: [{ name: 'Arquivo de Save JSON', extensions: ['json'] }]
    });
    if (canceled || !filePath) return { ok: false, cancelado: true };
    await fs.writeFile(filePath, String(conteudoJson), 'utf8');
    return { ok: true, caminho: filePath };
  });

  ipcMain.handle('desktop:importar-save-dialogo', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Importar Partida — Lendas do Novo Mundo',
      properties: ['openFile'],
      filters: [{ name: 'Arquivo de Save JSON', extensions: ['json'] }]
    });
    if (canceled || !filePaths?.[0]) return { ok: false, cancelado: true };
    const conteudo = await fs.readFile(filePaths[0], 'utf8');
    return { ok: true, conteudo };
  });
}

app.whenReady().then(() => {
  registrarHandlersIpc();
  criarJanelaPrincipal();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      criarJanelaPrincipal();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
