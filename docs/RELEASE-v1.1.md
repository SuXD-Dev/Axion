# Axion v1.1 — o que mudou (21/12/2026)

## Pesquisa (6 agentes)
- **Design real**: Gemini `#0b57d0`/32px radius/estrela; Claude creme `#e3dacc` +
  terracota `#d97757` + serif sem bolhas; ChatGPT preto/branco puro + chips pastel;
  Z.ai `#0b7fff` + Geist; Cursor `#f7f7f4` + `#f54e00`; Perplexity citação numerada.
- **Liquid Glass real**: refração nas bordas (`feDisplacementMap` no web, Haze
  `refractionStrength` no Compose, Mica/Acrylic no Windows), saturação 1.3–1.8,
  especular de 1px, tint em camadas, ruído e sombra de contato. Blur sozinho = fake.
- **Raciocínio por provedor**: `reasoning_effort` (OpenAI/NIM/Groq/Mistral/
  Together/Fireworks), `thinking` + `output_config.effort` (Anthropic),
  `thinkingLevel` (Gemini), `reasoning.effort` (OpenRouter/DeepSeek),
  `thinking` + `reasoning_effort` (Z.AI). Mapeado em `axiond` v1.1.0.
- **DiskLLM**: não é projeto estabelecido (2 repos pequenos, sem paper). O caminho
  real no Termux é `llama-server` com `-ctk q8_0 -ctv q8_0` (KV quantizado) ou o
  `diskllm-server` (C11, OpenAI-compatible, ~0.07 tok/s em 27B). Preset
  `diskllm` adicionado (base `http://127.0.0.1:8080/v1`).
- **OpenCode**: system prompt em camadas (harness/identidade/ambiente/agente),
  MCP como tools nativas, skills com disclosure progressivo, compactação como
  tipo de mensagem. O Axion já segue o padrão; ver `docs/OPENCODE.md`.

## Entregue
- Site: **"Escrevendo…"** com lápis que desenha; **RevealText** (palavra nasce
  borrada/acima, desce e fica nítida); **átomo ASCII** animado no Work/Code;
  seletor **Low/Medium/High** no lugar da temperatura (temperatura em avançado).
- axiond v1.1.0: `effort` no `/api/chat` e `/api/step` traduzido por provedor;
  preset DiskLLM; corte de contexto que preserva o system prompt.
- **Axion for Windows nativo (Rust + Site)**: Tauri 2, Mica/Acrylic, tray,
  controle do daemon no WSL2, build **Win64 + Win32** no CI
  (`.github/workflows/windows-native.yml`).
- App Android: `effort` nas prefs e no payload.

## Próximos (não entregues nesta)
- Liquid Glass configurável no app (blur/refração/tint/especular) e no site
  (presets Clear/Frosted/Tinted/Chromatic).
- Gemini mode (gradiente azul + estrela + "É só chamar" rotativo) no app.
- LOL emojis e átomo ASCII no app (o site já tem).
- Menu de provedores/modelos no app (listar/descobrir modelos).
- Fork pesado do OpenCode CLI com providers custom + esforço.
