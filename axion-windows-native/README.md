# Axion for Windows — Rust + Site (nativo)

Janela **nativa** em Rust (Tauri 2) com vidro de verdade do Windows 11 (**Mica**,
com fallback para Acrylic/Blur), carregando o site do Axion. O motor continua
sendo o `axiond` (C++/llama.cpp) no WSL2 — a janela só conversa com ele.

- **Win64 e Win32**: o CI constrói `x86_64-pc-windows-msvc` e `i686-pc-windows-msvc`
  e publica os installers NSIS/MSI nos artifacts `Axion-Windows-win64` e
  `Axion-Windows-win32`.
- **Vidro configurável**: Mica / Acrylic / Blur / sem vidro (na tela inicial).
- **Daemon**: conecta, sobe e para o axiond no WSL2 pelo menu do tray.

## Build local

```powershell
cd axion-windows-native
npm i -g @tauri-apps/cli@^2
tauri build --target x86_64-pc-windows-msvc
tauri build --target i686-pc-windows-msvc
```

Requisitos: Rust stable, WebView2 (já vem no Windows 11), WSL2 com o Axion
instalado (`axion-windows/install.ps1`).
