# Axion

[![Release](https://img.shields.io/github/v/release/SuXD-Dev/Axion?label=release)](https://github.com/SuXD-Dev/Axion/releases/latest)
[![CI de Release](https://img.shields.io/github/actions/workflow/status/SuXD-Dev/Axion/release.yml?label=release%20CI)](https://github.com/SuXD-Dev/Axion/actions/workflows/release.yml)
[![Windows nativo](https://img.shields.io/github/actions/workflow/status/SuXD-Dev/Axion/windows-native-build.yml?label=windows%20exe)](https://github.com/SuXD-Dev/Axion/actions/workflows/windows-native-build.yml)
[![Playground no ar](https://img.shields.io/website?url=https%3A%2F%2Fsuxd-dev.github.io%2FAxion%2Fplayground%2F&label=playground)](https://suxd-dev.github.io/Axion/playground/)

**Sua IA pessoal rodando no seu próprio aparelho.** Sem nuvem de terceiros, sem assinatura: um binário C++17 (`axiond`) com llama.cpp embutido que serve um site Next.js e uma API no mesmo origin — projetado e testado num Samsung Galaxy A57 5G via Termux, e agora **nativo também no Windows 10/11 (sem WSL)**.

> 🪼 **Experimente AGORA, sem instalar nada:** o [**Playground web**](https://suxd-dev.github.io/Axion/playground/) — o visual completo do Axion rodando no navegador. Modo **Demo** responde sozinho (nada sai do seu navegador); modo **Sua chave** conecta uma API key OpenAI-compatible (OpenRouter, Groq, OpenAI, Gemini…) que fica só no seu navegador.

- **Versão atual: V1.3.1** — push de tag `v*` publica a Release sozinho: ZIP do Termux + tar.gz Linux portátil (com site embutido) + **zip portátil Windows** + installers + README da release.
- TikTok: [[suxd@sm-a576b]](https://www.tiktok.com/@a57_user.suxd) · GitHub: [SuXD-Dev](https://github.com/SuXD-Dev)

---

## O que é

| Camada | Tecnologia |
| --- | --- |
| Servidor | `axiond.cpp` — HTTP próprio em C++17, SSE, PTY real, SQLite (memórias), single binary — compila em Linux/Termux **e Windows nativo** |
| Motor de IA | **dois motores**: `.litertlm` (Gemma 4 E2B!) no **LiteRT-LM da Google** com GPU, `.gguf` no llama.cpp — **ou** gateway de provedores (NVIDIA NIM, Gemini, OpenAI-compatible, OpenRouter, Z.AI, Anthropic…) |
| Raciocínio | `effort` unificado `low\|medium\|high` no `/api/chat`, traduzido por provedor (`reasoning_effort`, `thinkingLevel`, `reasoning.effort`…) |
| Site | Next.js estático (`output: 'export'`), Liquid Glass configurável, 13 fontes no seletor, átomo de partículas 3D com raio interativo |
| Linux | **nativo**: ARM64 (Raspberry Pi, SBCs) e x86_64 — `start.sh` portável (pkg/apt/dnf/pacman/apk) e tar.gz pré-compilado na Release |
| Windows | **nativo, sem WSL (v1.2.2)**: o mesmo `axiond.cpp` compila direto no Windows — Winsock2, ConPTY pro `/term`, PowerShell pro modo Code, `curl.exe` pro gateway; CI no `windows-latest` gera o `axiond.exe` + site no zip. App Tauri 2 (Mica/Acrylic, tray) segue disponível como janela dedicada |
| Terminal | bash de verdade no navegador via PTY + xterm.js (`/term`) — no Windows, ConPTY + PowerShell |
| CLI | AxionCode CLI v0.2 — providers custom, descoberta de modelos, `--effort` |

## Destaques

- **🪼 Playground público (v1.3.3)** — [suxd-dev.github.io/Axion/playground](https://suxd-dev.github.io/Axion/playground/): o site todo no GitHub Pages, sem conta e sem servidor. Demo com respostas gravadas sobre o projeto + BYOK (sua API key OpenAI-compatible, streaming SSE direto do navegador pra o provedor). Na home do Pages, o portão de login vira um cartão "prévia web" que leva pro Playground.
- **Edição Portátil (v1.3.1)** — o Axion inteiro numa pasta que roda de qualquer lugar: extrair → dois cliques em `Axion-Portable.cmd` → navegador. Sem instalador, sem WSL, sem `%APPDATA%`: usuários, memórias e conversas ficam em `data/` e **viajam com a pasta** (pendrive incluído). Windows x64 (axiond.exe + todas as DLLs + runtime VC + site pré-compilado) e Linux x86_64/aarch64 (tar.gz com site embutido + `axion-portable.sh`). Guia: [`portable/PORTABLE.md`](portable/PORTABLE.md).
- **Kurage (v1.3)** — oceano de águas-vivas em ASCII glifo a glifo (canvas 2D) como fundo vivo: pulso de nado, raio ao clicar, o mar acorda no modo Work e vira quadro estático no modo calmo.
- **🎥 Vídeo de divulgação (30s)** — [assista o MP4](https://github.com/SuXD-Dev/Axion/releases/download/v1.3.1/Axion-Promo-30s-1080x1920.mp4) (1080×1920, gancho → Termux → Playground → Portátil → CTA), feito com [Hyperframes](https://hyperframes.heygen.com) (HTML+GSAP→MP4). A composição é código: [`promo/axion-tiktok/`](promo/) — determinística, sem CDN, re-renderize com `npx hyperframes render`; [`promo/card.png`](promo/card.png) é a thumbnail 1080×1920.
- **"Escrevendo…" vivo** — lápis que desenha enquanto a IA pensa; **RevealText**: cada palavra nasce borrada, desce e fica nítida.
- **Raciocínio Low/Medium/High** — seletor no composer (a temperatura foi pro avançado); o `effort` viaja traduzido por provedor.
- **AxionAI** — raciocínio visível que escreve, **apaga e reescreve** o próprio texto quando erra, como uma pessoa de verdade.
- **Liquid Glass configurável** — desfoque, refração, tint, ruído e dispersão cromática na mão; presets Clear/Frosted/Tinted/Chromatic.
- **Cursor custom** — presets SVG (átomo, neon, mira…) e upload de PNG/JPEG/WEBP/SVG/`.ico`/`.cur`/`.ani`; tamanho e ponto quente ajustáveis.
- **Sync entre dispositivos** — tema, wallpaper, cursor, persona e gen prefs em `~/Axion/prefs.json`, viajando por `GET/PUT /api/prefs`.
- **NoThinking como modo separado** — com aviso de avançado; manda `think:false` real por provedor.
- **Modo Work/Code — agente de verdade** — `RUN:` (terminal com aprovação), `SKILL:` (skills OpenCode), `MCP:` (servidores stdio), compactação de contexto que preserva o system prompt.
- **LOL-Mode grátis** — roteamento por tarefa com provedores gratuitos (Gemini Flash / NIM / Hydrogen com fallback).
- **Wallpapers + paleta por visão** — o modelo de visão lê o wallpaper e cria uma paleta de 6 cores no seletor.
- **`/welcome` e `/term`** — página pública de boas-vindas e terminal real autenticado no navegador.
- **Windows nativo de verdade (v1.2.2)** — o mesmo `axiond.cpp` compila no Windows 10/11 **sem WSL**: ConPTY pro `/term` (PowerShell no navegador), Winsock2 + keepalive curto, `curl.exe` pro gateway e modo gateway sem GGUF. CI gera `axiond.exe` + site no zip.
- **LiteRT-LM como engine raiz (v1.2)** — modelos `.litertlm` (Gemma 4 E2B, com visão e thinking mode) rodam no runtime da Google **com GPU**: muito mais rápido que GGUF no mesmo aparelho. O binário faz `dlopen`: sem o runtime, o llama.cpp segue.
- **Download de modelo DIRETO na UI (v1.2)** — Ajustes → Modelos: catálogo curado (Gemma 4 E2B, Qwen), barra de progresso de verdade e troca com um toque (`/api/models`).
- **Linux ARM64 + x86_64 (v1.2)** — o mesmo `start.sh` detecta o gerenciador de pacotes; a Release traz `Axion-<tag>-linux-<arch>.tar.gz` com axiond + libs pré-compiladas.
- **Átomo v2 + raio (v1.2)** — fundo todo em partículas (three.js): clique/tap solta um raio com onda de choque que espalha as partículas; no modo Work o fundo acelera e o raio ganha força.
- **13 fontes (v1.2)** — o seletor ganhou Sora, Outfit, Plus Jakarta, DM Sans, Work Sans, Rubik, Nunito, IBM Plex Sans e Archivo (todas servidas locais, offline/LAN).

## Começando (Termux, Android)

Da Release (recomendado):

```bash
pkg install -y git unzip
curl -fsSL -o Axion.zip \
  https://github.com/SuXD-Dev/Axion/releases/latest/download/Axion-latest.zip
unzip Axion.zip && cd Axion
bash start.sh                     # setup: deps, llama.cpp, build, modelo, site, sobe tudo
bash start.sh --add-user SEU-NOME # cria seu acesso (senha pedida no terminal)
```

Ou do fonte: `git clone` e os mesmos comandos. O start.sh (antes COLD.sh):

| Comando | O que faz |
| --- | --- |
| `bash start.sh` | setup completo + build + sobe tudo (site + app) |
| `bash start.sh --app` | APP ONLY: só API/SSE pro AxionApp, sem web UI |
| `bash start.sh --run` | só sobe (se já está tudo instalado) |
| `bash start.sh --tunnel` | também cria túnel público (cloudflared) |
| `bash start.sh --stop` | para o axiond |
| `bash start.sh --turbo` | modelo 0.5B (≈4x mais rápido, ~450MB de RAM) |
| `bash start.sh --add-user/--passwd/--del-user/--list-users` | gestão de acessos |
| `bash COLD.sh <flag>` | shim de compatibilidade — repassa pro start.sh |

Depois é abrir `http://<ip-do-celular>:<porta>` (ex.: `192.168.1.234:3001`) e entrar com o acesso criado.

> Rebuild do site no aparelho (opcional): `AXION_REBUILD_SITE=1 bash start.sh`

## Começando (Linux — ARM64 e x86_64)

Qualquer distro: o `start.sh` detecta o gerenciador de pacotes (apt/dnf/pacman/apk) e segue o mesmo fluxo do Termux.

```bash
git clone https://github.com/SuXD-Dev/Axion && cd Axion
bash start.sh                     # deps + build + modelo + site + sobe
bash start.sh --add-user SEU-NOME
```

Ou o pacote pré-compilado da Release (axiond + libllama + liblitert-lm + **site
pré-compilado** prontos, sem compilar nada — portátil, nada no home):

```bash
curl -fsSL -o axion.tar.gz \
  https://github.com/SuXD-Dev/Axion/releases/latest/download/Axion-latest-linux-x86_64.tar.gz
# (ARM64: troque x86_64 por aarch64)
mkdir axion && tar xzf axion.tar.gz -C axion && cd axion
bash axion-portable.sh            # sobe com dados em ./data e abre o navegador
```

## Começando (Windows — nativo, SEM WSL)

> **Não precisa de WSL, Hyper-V nem Linux.** O `axiond` é um `.exe` de verdade,
> compilado direto no MSVC. (Tem WSL e prefere? O fluxo Linux acima funciona.)

1. Baixe o **`Axion-<tag>-portable-win64.zip`** na
   [Release](https://github.com/SuXD-Dev/Axion/releases/latest) — ou o artefato
   **Axion-Portable-Windows-x64** nas
   [Actions](https://github.com/SuXD-Dev/Axion/actions/workflows/windows-native-build.yml)
   (builds de dev, validade de 90 dias) — e extraia o ZIP.
2. PowerShell na pasta extraída:

```powershell
.\axion-portable.ps1 user seu-nome   # cria seu acesso (senha pedida, sem eco)
.\axion-portable.ps1 start           # sobe o servidor (dados em .\data)
.\axion-portable.ps1 open            # abre no Edge em modo app
```

Ou só **dois cliques no `Axion-Portable.cmd`** — no primeiro run ele cria o
usuário, guarda a senha em `data\credenciais.txt` e já abre o navegador.

- **Modo gateway (padrão)**: sem modelo local — o chat roteia pros provedores que
  você cadastra com chave no site (**Provedores**: Gemini, OpenRouter, Z.AI…).
  A rede usa o `curl.exe` que já vem no Windows 10+.
- **Modelo local (opcional)**: baixe um `.gguf` e
  `.\axion-portable.ps1 model C:\modelos\seu.gguf` — as `llama.dll`/`ggml*.dll`
  **já vêm no zip** (e um `.gguf` em `data\models\` é detectado sozinho).
- `/term` abre um **PowerShell de verdade** no navegador (ConPTY + xterm.js).
- Instaladores (`setup.exe`/`.msi`, app Tauri com Mica) seguem na Release — mas
  se você quer **pendrive e dados que viajam com a pasta**, use o portátil.
- Detalhes e tabela de diferenças: [`axion-windows/README.md`](axion-windows/README.md) ·
  guia completo: [`portable/PORTABLE.md`](portable/PORTABLE.md).

## AxionCode CLI

```bash
axioncode                                    # chat interativo (REPL)
axioncode "corrija esse teste"               # one-shot
axioncode providers add nim https://api.exemplo.com/v1 [modelo] [chave]
axioncode providers                          # lista endpoints custom salvos
axioncode providers rm nim                   # remove um endpoint
axioncode --provider nim                     # usa o endpoint salvo
axioncode models                             # descobre os modelos do endpoint atual
axioncode "refatora o módulo X" --effort high   # raciocínio low|medium|high
```

Aceita qualquer provedor OpenAI-compatible (ou o Axion local no axiond) via
`--base-url`/`--api-key`/`--model` one-off.

## Releases — e destaques escritos pelo GitHub Copilot

Toda tag `v*` dispara o [workflow de Release](.github/workflows/release.yml):
build do site, ZIP completo (Termux/WSL2), installers Windows e a GitHub Release
com README próprio (instalação + destaques + changelog) montado pelo
[`scripts/release_body.sh`](scripts/release_body.sh).

Para o **Copilot do GitHub escrever os destaques**, a Action oficial
`github/copilot-release-notes` lê os PRs entre a tag anterior e a nova (estilo em
[`.github/release-notes-style.md`](.github/release-notes-style.md)). Como ligar:

1. Crie uma **PAT fine-grained** com a permissão **Copilot Requests: Read**
   (o dono da PAT precisa de licença Copilot ativa);
2. Salve como secret **`COPILOT_GITHUB_TOKEN`** em
   Settings → Secrets and variables → Actions.

Sem o secret — ou quando o histórico é de commits diretos, sem PRs — o changelog
sai dos commits entre as tags (`feat:`/`fix:`/`docs:`…): a release nunca quebra
por causa das notas. O asset **`Axion-latest.zip`** tem nome fixo, então
`https://github.com/SuXD-Dev/Axion/releases/latest/download/Axion-latest.zip`
sempre baixa a versão atual.

## Estrutura

```
start.sh                 # instalador/runner (antes COLD.sh) "faz tudo"
install.sh               # só prepara a cozinha (deps + build) sem subir
axion-cpp/
  axiond.cpp            # o servidor inteiro (HTTP, SSE, PTY, gateway, stores)
  web/term.html         # página do terminal (/term)
  deps/nlohmann/json.hpp
axion-site/             # site Next.js (fontes) + out/ (build pronto)
  app/                  # / (chat), /welcome (público) e /playground (prévia pública)
  components/           # chat, settings, UI de vidro, playground
  lib/                  # tema, vidro, sync (cloud prefs), API client, chat, playground
  app/globals.css       # tema + classes do playground (chip-suggest, composer…)
axion/system/           # system prompts em camadas: axion.md + axion_web.md + axion_code.md
axion/skills/           # skills SKILL.md (padrão OpenCode) — carregam via protocolo "SKILL: <id>"
axion/mcp.example.json  # exemplo de servidores MCP stdio (~/Axion/mcp.json é a config real)
axion-code/             # AxionCode CLI (universal)
axion-windows/          # Axion for Windows NATIVO (axion.ps1 + Axion.cmd — sem WSL)
portable/               # edição PORTÁTIL (PORTABLE.md + launcher Linux/Termux)
axion-windows-native/   # app Tauri 2 (janela dedicada Mica/Acrylic, Win64/Win32)
scripts/                # fetch_deps.sh, fetch_fonts.sh, release_body.sh
.github/                # workflows (release, windows) + release-notes-style.md
docs/                   # OPENCODE.md, RELEASE-v1.1.md
```

## Modo Code — agente de verdade (v1.1, arquitetura inspirada no OpenCode)

O modo Work/Code é um agente com ferramentas por protocolo de texto, prompt em camadas
(núcleo de identidade + módulo por modo) e blocos do harness taguados (`<terminal-output>`,
`<skill_content>`, `<summary>`):

- **`RUN: <cmd>`** — terminal real do Termux, com bloqueio de comandos perigosos e
  aprovação no app/site antes de executar (ou auto-aprovar nas configs).
- **`SKILL: <id>`** — skills em `~/Axion/skills/<id>/SKILL.md` (frontmatter
  `name`/`description`); a lista entra no prompt e o corpo carrega sob demanda.
- **`MCP: <servidor> <ferramenta> {json}`** — servidores MCP stdio configurados em
  `~/Axion/mcp.json` (JSON-RPC por linhas, processo lazy); mesma aprovação do RUN:.
- **Contexto**: quando a conversa se aproxima da janela, o axiond compacta sozinho —
  resumo estruturado das mensagens antigas + as 6 últimas intactas — e só corta por
  fronteira de mensagem se a compactação falhar (nunca mais pica o system prompt).

## Mapa da API (todas respondem no mesmo origin/porta)

| Método | Rota | O que faz |
| --- | --- | --- |
| POST | `/api/login` | user+senha → token de 30 dias |
| POST | `/api/chat` | SSE: chat/work/lol, think, AxionAI erase, persona, `effort` |
| GET | `/api/health` | versão, modelo, threads, OS |
| GET/PUT | `/api/prefs` | **sync de preferências do usuário entre dispositivos** |
| GET/POST/DELETE | `/api/cursors`, `/api/cursor` | cursores custom (upload ≤2MB, teto 24) |
| GET | `/cursors/<arquivo>?key=` | arquivo do cursor (auth na query) |
| GET/POST/DELETE | `/api/wallpapers`, `/api/wallpaper` | wallpapers na nuvem pessoal |
| POST | `/api/vision/palette` | modelo de visão extrai paleta do wallpaper |
| GET/POST | `/api/providers/*` | gateway de provedores, roteamento, LOL-preset |
| GET | `/term` + `/api/term/*` | terminal real (PTY + SSE) |
| GET | `/welcome` | página pública de boas-vindas |
| GET | `/playground` | prévia pública estática (também no GitHub Pages) |

## Privacidade

Tudo roda **no seu aparelho**: memórias em SQLite local, sessões em JSON, chaves de provedor em `~/Axion/providers.json` (0600), wallpapers/cursores/prefs em `~/Axion`. Nada sai do seu Wi-Fi a menos que você configure um provedor externo.

## Créditos

- [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT) · [xterm.js](https://xtermjs.org) (MIT) · [nlohmann/json](https://github.com/nlohmann/json) (MIT) · Next.js/React (MIT)
- Fontes: Space Grotesk, Inter, Geist, Manrope (OFL), via `scripts/fetch_fonts.sh`; xterm.js baixado do CDN pelo start.sh
