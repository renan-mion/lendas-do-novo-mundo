# 🏴‍☠️ Lendas do Novo Mundo — RPG Tático 2D Multiplataforma (Web, Windows & Android)

RPG de aventura pirata em Pixel Art HD, perspectiva Top-Down, construído com **JavaScript ES Modules + Phaser 3 + Vite + Electron + Capacitor** em uma única base de código.

---

## 🚀 Comandos de Execução e Compilação

### 1. Instalar Dependências
```bash
npm install
```

### 2. Web (Desenvolvimento, Testes e Build)
```bash
npm run dev       # Servidor de desenvolvimento em http://localhost:5173
npm test          # Executa toda a suíte de testes automatizados (Vitest)
npm run build     # Gera o bundle otimizado em dist/
npm run preview   # Testa a build de produção localmente
```

### 3. Windows Desktop (Electron — `.exe` Instalador e Portátil)
```bash
npm run desktop         # Inicia o aplicativo Electron localmente
npm run desktop:pack    # Gera pacote descompactado em release/win-unpacked
npm run desktop:build   # Compila Vite e gera instalador NSIS (.exe) + portátil em release/
```

### 4. Android Mobile (Capacitor — `.apk` e `.aab`)
O projeto nativo Android já está pré-estruturado em `android/` (`appId: com.lendasdonovomundo.rpg`).
```bash
npm run mobile:sync     # Compila Vite (dist/) e sincroniza assets/plugins com android/
npm run mobile:android  # Abre o projeto android/ no Android Studio
npm run mobile:build    # Compila Vite, sincroniza Capacitor e gera APK (debug) e AAB (release)
```
* **Execução 100% Offline:** todos os assets e catálogos JSON são empacotados localmente; os saves utilizam o diretório privado interno do app (`Directory.Data`), sem permissões externas.
* **Portabilidade Cross-Platform:** partidas salvas podem ser exportadas em JSON no Windows/Web e importadas diretamente no Android via `SaveManager.exportarPartida()` / `SaveManager.importarPartida()`.
