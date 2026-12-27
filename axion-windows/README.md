# Axion for Windows (nativo — sem WSL)

O mesmo backend C++ (`axiond`) rodando **direto no Windows 10/11**, sem Termux,
sem WSL, sem Linux invisível: Winsock2 pros sockets, ConPTY pro terminal web,
`curl.exe` (que já vem no Windows) pro gateway de provedores.

## Como pegar

**Jeito fácil — [Edição Portátil](https://github.com/SuXD-Dev/Axion/releases/latest):**
baixe `Axion-<tag>-portable-win64.zip` da release, extraia e dois cliques em
`Axion-Portable.cmd`. O zip já vem com `axiond.exe` + TODAS as DLLs (llama,
sqlite3, runtime VC) + site pré-compilado + launcher — a máquina não precisa
de nada instalado, e os dados ficam na pasta (`.\data`): pendrive-friendly.
Guia completo: [`portable/PORTABLE.md`](../portable/PORTABLE.md).

**Installer nativo (app gravado, Tauri 2 com Mica/Acrylic e tray):** na mesma
[release](https://github.com/SuXD-Dev/Axion/releases/latest), pegue
`Axion-<tag>-win64-*x64-setup.exe` (64 bits) ou `Axion-<tag>-win32-*x86-setup.exe`
(32 bits) — ou a versão `.msi` de cada.

**Do fonte (desenvolvimento):** o ZIP do artefato **Axion-Windows-Native** em
`github.com/SuXD-Dev/Axion/actions` (workflow "Windows native build"), extraia
o ZIP e pronto. Conteúdo:

```
Axion/
  axiond.exe      o servidor inteiro (HTTP + API + SSE + /term + memórias)
  site/           o Next.js pré-compilado (estático)
  Axion.cmd       dois cliques e abre
  axion.ps1       start | stop | status | open | restart | log | model | user
  README.md
```

## Como usar

1. **Dois cliques no `Axion.cmd`** — sobe o servidor e abre o app.
2. Primeira vez: crie seu usuário — PowerShell na pasta extraída:

```powershell
.\axion.ps1 user seu-nome        # pede a senha escondida
.\axion.ps1 start                # sobe em http://127.0.0.1:3001
```

## Modo gateway (padrão) × modelo local

O Windows sobe em **modo gateway**: sem GGUF, o chat roteia pros provedores
(Gemini, OpenAI-compatible, OpenRouter, Z.AI, Anthropic...) que você cadastra
com chave pelo próprio site (**Provedores**). O `curl.exe` nativo faz a rede.

Quer modelo **local**? Baixe um `.gguf` e:

```powershell
.\axion.ps1 model C:\modelos\qwen2.5-1.5b-instruct-q4_k_m.gguf
```

O motor local no Windows usa a `llama.cpp` oficial — baixe a `llama.dll` +
`ggml*.dll` do release do [llama.cpp](https://github.com/ggml-org/llama.cpp)
(build Windows) e coloque na mesma pasta do `axiond.exe`.

## O que muda do Linux/Termux

| | Linux/Termux | Windows nativo |
|---|---|---|
| Terminal `/term` | forkpty + bash | ConPTY + PowerShell (xterm.js igual) |
| `RUN:` no modo Code | bash -c | powershell -Command |
| Rede (provedores/busca) | curl do sistema | curl.exe (vem no Win10+) |
| Modelo local | .gguf (default) | gateway por padrão; .gguf opcional (--model) |
| Comandos bloqueados | DANGER[] (sudo, mkfs…) | mesmo DANGER[] (rm absoluto etc.) |

A fila de aprovação (`RUN:`/`MCP:`), skills, memórias, prefs, wallpapers e o
resto da API são idênticos — é o mesmo `axiond.cpp`.
