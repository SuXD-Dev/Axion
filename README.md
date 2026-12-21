# Axion

**Sua IA pessoal rodando no seu próprio celular.** Sem nuvem de terceiros, sem assinatura: um binário C++17 (`axiond`) com llama.cpp embutido que serve um site Next.js e uma API no mesmo origin — projetado e testado num Samsung Galaxy A57 5G via Termux.

- **Versão atual: V1.0** (o pacote se chama `Axion-V1.zip`; o sufixo só sobe quando mudar algo de verdade)
- TikTok: [[suxd@sm-a576b]](https://www.tiktok.com/@a57_user.suxd) · GitHub: [SuXD-Dev](https://github.com/SuXD-Dev)

---

## O que é

| Camada | Tecnologia |
| --- | --- |
| Servidor | `axiond.cpp` — HTTP próprio em C++17, SSE, PTY real, SQLite (memórias), single binary |
| Motor de IA | llama.cpp (GGUF local) **ou** gateway de provedores (NVIDIA NIM, Gemini, OpenAI-compatible, OpenRouter, Z.AI, Anthropic…) |
| Site | Next.js estático (`output: 'export'`), Liquid Glass, temas, wallpapers |
| Terminal | bash de verdade no navegador via PTY + xterm.js (`/term`) |
| CLI | AxionCode CLI v0.2 — endpoints/providers custom, `models` (descoberta), `--effort low\|medium\|high` |

## Destaques da V1.0

- **Cursor custom** — presets SVG (átomo, neon, mira, faísca, órbita, seta de vidro), upload de PNG/JPEG/WEBP/SVG/`.ico`/`.cur`/`.ani` (vai pra `~/Axion/cursors` e serve com `?key=`), tamanho e ponto quente ajustáveis. Ajustes → Cursor.
- **Sincronização entre dispositivos** — tema, wallpaper escolhido, cursores, persona, preferências de geração e NoThinking ficam em `~/Axion/prefs.json` e viajam por `GET/PUT /api/prefs`. Logou com o mesmo usuário em outro device? **Mesmo estado.**
- **`/welcome`** — página pública sem login explicando o que é o Axion e como usar.
- **`/term` arrumado** — a página lia o token da chave errada (`ax_key` vs `ax_tok`) e nunca autenticava; agora autentica e aplica tema/cursor das prefs sincronizadas.
- **Blur em tudo** — cards de sugestão, bolha do usuário e erros com vidro de verdade.
- **NoThinking como modo separado** — botão dedicado no composer com pop-up de aviso (modo avançado, consumo de tokens, chance de erro); manda `think:false` real por provedor (Z.AI `thinking:disabled`, NIM `chat_template_kwargs:false`, OpenRouter `reasoning:false`).
- **AxionAI** — raciocínio visível que escreve, **apaga e reescreve** o próprio texto quando erra, como uma pessoa.
- **Modo Work** — átomo + logo do OS (Tux, maçã, janela, diabinho BSD).
- **LOL-Mode grátis** — roteamento por tarefa com provedores gratuitos (Gemini Flash / NIM / Hydrogen com fallback).
- **Wallpapers + paleta por visão** — envia PNG do aparelho ou pra nuvem pessoal (`~/Axion/wallpapers`); o modelo de visão extrai uma paleta de 6 cores do wallpaper.

## Começando (Windows)

Agora tem **Axion for Windows** — sem Termux. O motor (axiond + llama.cpp) roda
num WSL2 que o instalador configura sozinho; a janela é nativa do Windows.

```powershell
# PowerShell como administrador, dentro da pasta axion-windows
Set-ExecutionPolicy -Scope Process Bypass -Force
.\install.ps1 -User seuNome
```

Depois: dois cliques no atalho **Axion**. Detalhes em `axion-windows/README.md`.
O ZIP pronto sai no artifact **Axion-Windows** do GitHub Actions.

## Começando (Termux, Android)

```bash
# dentro do diretório extraído do Axion-V1.zip
bash start.sh                 # setup completo: deps, llama.cpp, build, modelo, site, sobe tudo
bash start.sh --app           # APP ONLY: só API/SSE pro AxionApp, SEM web UI
bash start.sh --add-user nome # cria seu acesso (usuário + senha)
bash start.sh --run           # só sobe o que já está instalado
bash start.sh --stop          # para o axiond
bash install.sh               # só prepara a cozinha (deps + build) sem subir
```

O start.sh (antes COLD.sh):

1. confere dependências (clang++, sqlite, curl, node para o CLI);
2. clona e compila o llama.cpp (pin em commit testado) e compila o `axiond`;
3. baixa o modelo GGUF (se não houver);
4. instala o site do `axion-site/out/` do pacote em `~/Axion/site`;
5. sobe o axiond e mostra o mapa completo de chamadas da API.

Depois é abrir `http://<ip-do-celular>:<porta>` (ex.: `192.168.1.234:3001`), criar o acesso com `bash start.sh --add-user seu-nome` e entrar.

> Rebuild do site no aparelho (opcional): `AXION_REBUILD_SITE=1 bash start.sh`

## Estrutura

```
start.sh                 # instalador/runner (antes COLD.sh) "faz tudo"
axion-cpp/
  axiond.cpp            # o servidor inteiro (HTTP, SSE, PTY, gateway, stores)
  web/term.html         # página do terminal (/term)
  deps/nlohmann/json.hpp
axion-site/             # site Next.js (fontes) + out/ (build pronto)
  app/                  # / (chat) e /welcome (público)
  components/           # chat, settings, UI de vidro
  lib/                  # tema, vidro, sync (cloud prefs), API client, chat
axion/system/           # system prompts em camadas: axion.md (núcleo) + axion_web.md + axion_code.md
axion/skills/           # skills SKILL.md (padrão OpenCode) — carregam via protocolo "SKILL: <id>"
axion/mcp.example.json  # exemplo de servidores MCP stdio (~/Axion/mcp.json é a config real)
axion-code/             # AxionCode CLI (universal)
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
| POST | `/api/chat` | SSE: chat/work/lol, think, AxionAI erase, persona |
| GET | `/api/health` | versão, modelo, threads, OS |
| GET/PUT | `/api/prefs` | **sync de preferências do usuário entre dispositivos** |
| GET/POST/DELETE | `/api/cursors`, `/api/cursor` | cursores custom (upload ≤2MB, teto 24) |
| GET | `/cursors/<arquivo>?key=` | arquivo do cursor (auth na query) |
| GET/POST/DELETE | `/api/wallpapers`, `/api/wallpaper` | wallpapers na nuvem pessoal |
| POST | `/api/vision/palette` | modelo de visão extrai paleta do wallpaper |
| GET/POST | `/api/providers/*` | gateway de provedores, roteamento, LOL-preset |
| GET | `/term` + `/api/term/*` | terminal real (PTY + SSE) |
| GET | `/welcome` | página pública de boas-vindas |

## Privacidade

Tudo roda **no seu aparelho**: memórias em SQLite local, sessões em JSON, chaves de provedor em `~/Axion/providers.json` (0600), wallpapers/cursores/prefs em `~/Axion`. Nada sai do seu Wi-Fi a menos que você configure um provedor externo.

## Créditos

- [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT) · [xterm.js](https://xtermjs.org) (MIT) · [nlohmann/json](https://github.com/nlohmann/json) (MIT) · Next.js/React (MIT)
- Fontes: Space Grotesk, Inter, Geist, Manrope (OFL), via `scripts/fetch_fonts.sh`; xterm.js baixado do CDN pelo start.sh
