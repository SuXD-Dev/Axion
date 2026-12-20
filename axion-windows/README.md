# Axion for Windows

Versão **Windows-only** do Axion: o mesmo backend C++ (axiond + llama.cpp), o mesmo
site e o mesmo app — sem Termux, sem celular. O motor roda num Linux invisível
(WSL2, já vem no Windows) e a janela é nativa do Windows.

## Instalar (uma vez, ~10 min)

1. Baixe e extraia o ZIP do Axion (ou clone este repositório).
2. Abra o PowerShell **como administrador** na pasta `axion-windows`.
3. Rode:

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
.\install.ps1 -User seuNome
```

- `-Turbo` usa o modelo 0.5B (mais leve, mais rápido).
- `-Distro Ubuntu-24.04` se você já usa outra distro.
- O instalador cria o atalho **Axion** na área de trabalho.

## Usar

- **Dois cliques no atalho** — sobe o servidor e abre a janela do app.
- Ou pela linha de comando, na pasta `axion-windows`:

```powershell
.\axion.ps1 start    # sobe o axiond (WSL2) e espera o health
.\axion.ps1 open     # abre a janela (Edge em modo app)
.\axion.ps1 status   # online/offline
.\axion.ps1 log      # últimas 80 linhas do log
.\axion.ps1 stop     # para o servidor
.\axion.ps1 update   # git pull + recompila
```

## Onde ficam as coisas

| O quê | Onde |
| --- | --- |
| código | `\\wsl$\Ubuntu\home\<você>\axion-src` |
| dados (sessões, memórias, prefs) | `\\wsl$\Ubuntu\home\<você>\Axion` |
| modelo GGUF | `~/Axion/models/` dentro do WSL |
| log | `~/Axion/axiond.log` |

## Requisitos

- Windows 10 2004+ ou Windows 11, 64 bits.
- 8 GB de RAM (o modelo 1.5B Q4 usa ~1,5 GB; o 0.5B, ~600 MB).
- WSL2 (o instalador ativa sozinho; pode pedir reinício).

## Por que WSL2 e não um .exe nativo?

O axiond é C++17 com terminal real (PTY), `fork`, sockets POSIX e llama.cpp.
Um porte nativo para Win32/ConPTY é possível, mas é um projeto separado — o
WSL2 entrega **hoje** o mesmo binário, o mesmo site e o mesmo app, com build
feito pelo CI e zero manutenção de duas bases de código. O roadmap nativo está
em `docs/OPENCODE.md` (seção "Windows nativo").
