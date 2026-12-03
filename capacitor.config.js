/**
 * Configuração oficial do Capacitor para empacotamento Android (APK e AAB).
 * Executa a aplicação compilada pelo Vite (`dist`) 100% offline no dispositivo.
 */
const config = {
  appId: 'com.lendasdonovomundo.rpg',
  appName: 'Lendas do Novo Mundo',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    cleartext: false
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#0b1120'
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#0b1120',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: true,
      spinnerColor: '#f59e0b'
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0b1120',
      overlaysWebView: true
    }
  }
};

export default config;
