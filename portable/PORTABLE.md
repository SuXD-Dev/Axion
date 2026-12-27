# Axion Portátil — uma pasta, zero instalação

A **edição portátil** do Axion é o produto inteiro dentro de uma pasta que roda
de qualquer lugar: pendrive, área de trabalho, pasta do OneDrive, máquina
alugada. **Sem instalador, sem WSL, sem admin, sem `%APPDATA%`, sem `~/Axion`** —
todos os dados (usuários, sessões, memórias, preferências, modelos) ficam em
`data/`, dentro da própria pasta. Mover o Axion de máquina = mover a pasta.

| | Instalado (axion.ps1 / installers) | **Portátil (esta edição)** |
| --- | --- | --- |
| Instalação | setup.exe / msi (grava no Programa e no registro) | **extrair e rodar** |
| Dados | `%USERPROFILE%\Axion` (fixo na máquina) | **`.\data` (vai com a pasta)** |
| Motor | axiond.exe via WSL2 (Tauri) ou nativo | **axiond.exe nativo, zero WSL** |
| Permissão | às vezes pede admin | **nunca pede** |
| Pendrive | não | **sim** (Windows + Linux na mesma pasta) |

## Download

Na [página de Releases](https://github.com/SuXD-Dev/Axion/releases/latest):

- `Axion-<tag>-portable-win64.zip` — Windows 10/11 x64 (axiond.exe nativo + DLLs
  llama/ggml/sqlite + runtime VC + site pré-compilado + launchers)
- `Axion-<tag>-linux-<arch>.tar.gz` — Linux x86_64/aarch64: desde a v1.3.1 o
  tar.gz também é portátil (axiond + libs + **site** + `axion-portable.sh`)

## Windows — dois cliques

1. Baixe e **extraia o zip** (não precisa "instalar" nada — extrair já é tudo).
2. Dê dois cliques em **`Axion-Portable.cmd`**.
3. No primeiro run o launcher cria o usuário `axion` com senha gerada e salva
   em `data\credenciais.txt`, sobe o servidor e abre o navegador — entre com a
   senha que está ali (e troque depois: `.\axion-portable.ps1 user <nome>`).

Sem modelo local, o Axion sobe em **modo gateway**: o chat usa seus provedores
(NVIDIA NIM, Gemini, OpenAI-compatible, OpenRouter, Z.AI…) pelo `curl.exe` que
já vem no Windows 10+. O motor local é opcional:

```powershell
.\axion-portable.ps1 model C:\modelos\qwen2.5-1.5b-instruct-q4_k_m.gguf
```

A `llama.dll` e as demais DLLs do ggml **já vêm no zip** — só o `.gguf` é por
sua conta (a pasta `data\models\` também é vasculhada automaticamente: se houver
um `.gguf` lá no primeiro run, ele sobe sem gateway).

Comandos do launcher (`axion-portable.ps1`, mesma interface do instalado):
`start · stop · restart · status · open · log · user · model` (+ `-NoAuth`
pra subir sem portão de login — só em rede confiável).

## Linux / Termux — um comando

Extraia o tar.gz e rode o launcher da raiz:

```bash
tar -xzf Axion-*-linux-x86_64.tar.gz && cd Axion-linux
bash axion-portable.sh            # sobe, cria usuário no 1º run e abre o navegador
bash axion-portable.sh status     # online em http://127.0.0.1:3001
bash axion-portable.sh log        # data/axiond.log
```

No Termux é o mesmo comando (o launcher usa `termux-open-url` quando existe).
Se você baixou um `.gguf` pra `data/models/`, o Axion sobe com motor local em
vez de gateway — sem mudar nada no comando.

## O que tem dentro da pasta

```
Axion-Portable/
├── Axion-Portable.cmd      # duplo clique no Windows
├── axion-portable.ps1      # launcher Windows (start/stop/status/log/user/model)
├── axiond.exe              # o servidor inteiro (C++17, ConPTY/Winsock)
├── llama.dll ggml.dll …    # motor local (llama.cpp) — já no zip
├── sqlite3.dll             # memórias/sessões
├── msvcp140.dll …          # runtime VC (a máquina-alvo não precisa ter nada)
├── site/                   # site Next.js pré-compilado (out/ estático)
├── axion-portable.sh       # launcher Linux/Termux/macOS
├── PORTABLE.md             # este guia
└── data/                   # ← nasce no 1º run: tudo que o Axion gera fica aqui
    ├── users.json          # portão de login
    ├── credenciais.txt     # senha do 1º run (apague depois de trocar!)
    ├── memories.db         # memórias
    ├── sessions/           # conversas
    ├── prefs.json          # tema, wallpaper, cursor…
    └── models/             # .gguf opcional (motor local)
```

## Atualizar a versão portátil

Baixe o zip novo e extraia **por cima** (ou ao lado): os lançadores e binários
são substituídos, e `data/` fica intacta — usuários, memórias e conversas
sobrevivem à atualização. No Linux o mesmo vale pro tar.gz.

## Troubleshooting

- **Porta ocupada** (`3001`): `.\axion-portable.ps1 start -Port 3101` (ou
  `AXION_PORT=3101 bash axion-portable.sh`).
- **Firewall perguntou**: o axiond escuta em `0.0.0.0` (LAN incluída). Se não
  quer isso na máquina alheia, rode num terminal privado ou bloqueie no
  firewall — o site continua acessível em `http://127.0.0.1:3001`.
- **`axiond.exe morreu no boot`**: rode `.\axion-portable.ps1 log` e veja
  `data\axiond_err.log`; 99% é antivírus que apagou uma DLL da pasta — restaure
  e marque a pasta como exceção.
- **Recuperar senha**: `.\axion-portable.ps1 user <seu-user>` troca a senha; no
  Linux, `bash axion-portable.sh user <seu-user>`.
