import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

/**
 * Ponte oficial e segura para os plugins Capacitor v6 instalados.
 * Verifica explicitamente a disponibilidade de cada plugin nativo antes de invocá-lo,
 * evitando erros durante execução em navegador Web ou Windows Electron.
 */
export class CapacitorPluginBridge {
  constructor(overrides = {}) {
    this.capacitor = overrides.capacitor || Capacitor;
    this.filesystem = overrides.filesystem || Filesystem;
    this.preferences = overrides.preferences || Preferences;
    this.app = overrides.app || App;
    this.statusBar = overrides.statusBar || StatusBar;
    this.splashScreen = overrides.splashScreen || SplashScreen;
  }

  isNativePlatform() {
    try {
      return Boolean(this.capacitor?.isNativePlatform?.());
    } catch {
      return false;
    }
  }

  getPlatform() {
    try {
      return this.capacitor?.getPlatform?.() || 'web';
    } catch {
      return 'web';
    }
  }

  isPluginAvailable(nomePlugin) {
    try {
      if (typeof this.capacitor?.isPluginAvailable === 'function') {
        return Boolean(this.capacitor.isPluginAvailable(nomePlugin));
      }
      return false;
    } catch {
      return false;
    }
  }

  obterStatusPlugins() {
    return {
      isNative: this.isNativePlatform(),
      platform: this.getPlatform(),
      Filesystem: this.isPluginAvailable('Filesystem'),
      Preferences: this.isPluginAvailable('Preferences'),
      App: this.isPluginAvailable('App'),
      StatusBar: this.isPluginAvailable('StatusBar'),
      SplashScreen: this.isPluginAvailable('SplashScreen')
    };
  }

  async writeFileData(path, data) {
    if (!this.isPluginAvailable('Filesystem') || !this.filesystem?.writeFile) {
      return { ok: false, motivo: 'Plugin Filesystem indisponível.' };
    }
    try {
      await this.filesystem.writeFile({
        path,
        data,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true
      });
      return { ok: true };
    } catch (erro) {
      return { ok: false, motivo: erro?.message || 'Erro ao gravar arquivo no dispositivo.' };
    }
  }

  async readFileData(path) {
    if (!this.isPluginAvailable('Filesystem') || !this.filesystem?.readFile) {
      return { ok: false, data: null };
    }
    try {
      const res = await this.filesystem.readFile({
        path,
        directory: Directory.Data,
        encoding: Encoding.UTF8
      });
      return { ok: true, data: res?.data ?? null };
    } catch {
      return { ok: false, data: null };
    }
  }

  async deleteFileData(path) {
    if (!this.isPluginAvailable('Filesystem') || !this.filesystem?.deleteFile) {
      return { ok: false };
    }
    try {
      await this.filesystem.deleteFile({
        path,
        directory: Directory.Data
      });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  async listFilesData(path) {
    if (!this.isPluginAvailable('Filesystem') || !this.filesystem?.readdir) {
      return { ok: false, files: [] };
    }
    try {
      const res = await this.filesystem.readdir({
        path,
        directory: Directory.Data
      });
      return { ok: true, files: res?.files || [] };
    } catch {
      return { ok: false, files: [] };
    }
  }

  async setPreference(key, value) {
    if (!this.isPluginAvailable('Preferences') || !this.preferences?.set) {
      return false;
    }
    try {
      await this.preferences.set({ key, value: String(value) });
      return true;
    } catch {
      return false;
    }
  }

  async getPreference(key) {
    if (!this.isPluginAvailable('Preferences') || !this.preferences?.get) {
      return null;
    }
    try {
      const res = await this.preferences.get({ key });
      return res?.value ?? null;
    } catch {
      return null;
    }
  }

  async removePreference(key) {
    if (!this.isPluginAvailable('Preferences') || !this.preferences?.remove) {
      return false;
    }
    try {
      await this.preferences.remove({ key });
      return true;
    } catch {
      return false;
    }
  }

  async setStatusBarVisible(visible) {
    if (!this.isPluginAvailable('StatusBar') || !this.statusBar) {
      return false;
    }
    try {
      if (visible) {
        await this.statusBar.setStyle?.({ style: Style.Dark });
        await this.statusBar.show?.();
      } else {
        await this.statusBar.hide?.();
      }
      return true;
    } catch {
      return false;
    }
  }

  async hideSplashScreen() {
    if (!this.isPluginAvailable('SplashScreen') || !this.splashScreen?.hide) {
      return false;
    }
    try {
      await this.splashScreen.hide();
      return true;
    } catch {
      return false;
    }
  }

  addAppListeners({ onAppStateChange, onBackButton }) {
    if (!this.isPluginAvailable('App') || !this.app?.addListener) {
      return () => {};
    }
    const handles = [];
    if (typeof onAppStateChange === 'function') {
      handles.push(this.app.addListener('appStateChange', onAppStateChange));
    }
    if (typeof onBackButton === 'function') {
      handles.push(this.app.addListener('backButton', onBackButton));
    }
    return () => {
      handles.forEach((h) => {
        Promise.resolve(h).then((handle) => handle?.remove?.()).catch(() => {});
      });
    };
  }
}
