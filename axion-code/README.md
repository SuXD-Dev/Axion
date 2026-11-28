# AxionCode CLI v0.1 (AxionAI v1.0)

O par de programação universal do Axion — baseado na arquitetura do Claude Code /
Codex CLI, mas **sem depender de nenhum deles**: AXION.md, slash-commands em `.md`,
plugins com marketplace (git), API keys universais e o **thinking do AxionAI v1.0** —
a IA pensa **ESCREVENDO** no terminal e, se errar, **APAGA o próprio texto** (`<axdel:N>`)
e reescreve, como uma pessoa de verdade.

## Instalar (Termux/Linux/Mac/Windows)

```bash
npm i -g ./axion-code      # dentro do diretório do Axion
axioncode --help
```

## Configurar (uma vez)

`~/.axioncode/settings.json`:

```json
{
  "username": "seu-nome",
  "assistant": "Axion",
  "auto": false,
  "provider": {
    "kind": "openai",
    "baseUrl": "https://integrate.api.nvidia.com/v1",
    "apiKey": "nvapi-…",
    "model": "zai-org/glm-5.3",
    "think": true
  }
}
```

- `kind: "openai"` → **qualquer** provedor OpenAI-compatible (NIM, OpenRouter, Z.AI,
  Groq, DeepSeek, Together, Fireworks…). Chaves universais: uma por provedor.
- `kind: "local"` → o **Axion local** (axiond): `baseUrl http://127.0.0.1:8080`,
  `apiKey` = seu token do site. O thinking AxionAI vem NATIVO do axiond (erase de verdade).
- Env sobrescreve tudo: `AXIONCODE_KIND`, `AXIONCODE_BASE_URL`, `AXIONCODE_API_KEY`,
  `AXIONCODE_MODEL`, `AXIONCODE_USER`, `AXIONCODE_ASSISTANT`.

## Usar

```bash
axioncode                          # REPL
axioncode "corrigir o bug do login" # one-shot
axioncode --auto                   # auto-aprova comandos (CUIDADO)
```

Dentro do REPL:

| comando | o que faz |
|---|---|
| `/help` | todos os comandos |
| `/model <id>` | troca o modelo |
| `/assistant <nome>` | renomeia a IA (AxionAI v1.0 — igual no site) |
| `/think on|off` | ON = raciocínio em dobra · OFF = AxionAI (pensa escrevendo, apaga e reescreve) |
| `/auto on|off` | auto-aprovar comandos |
| `/md` | mostra o AXION.md carregado |
| `/plugin` | lista plugins · `/plugin add <git-url>` instala (marketplace) |
| `/seu-comando` | slash-commands custom em `.axion/commands/*.md`, `~/.axioncode/commands/*.md` e dos plugins (formato Claude Code: corpo do .md vira prompt, `$ARGUMENTS` vira o resto da linha) |

## Memória de projeto

- `./AXION.md` — instruções do projeto (fallback: `./CLAUDE.md` — o formato é o mesmo)
- `~/.axioncode/AXION.md` — instruções globais suas

## Ferramentas

`bash{cmd}` (com aprovação, bloqueio de comandos destrutivos) · `read{path}` ·
`write{path,content}` · `edit{path,find,replace}` — protocolo de texto universal:
funciona em **qualquer** modelo, mesmo sem tool-call nativo.
