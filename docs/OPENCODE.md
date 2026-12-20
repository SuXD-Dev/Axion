# O que o Axion aprendeu com o OpenCode

Estudo do código do [OpenCode](https://github.com/anomalyco/opencode) (Rust/TS,
agente de código open source) feito em 21/12/2026, com o que foi aplicado no
Axion nesta versão (axiond v1.0.2).

## 1. System prompt — camadas, não um bloco só

O OpenCode não tem "um prompt gigante". Ele monta o prompt em camadas, cada uma
com dono e momento claros:

| Camada | Arquivo (pacote `core`) | O que faz |
| --- | --- | --- |
| Contrato do harness | `plugin/system-prompt/system.txt` | "You are an AI agent running in OpenCode…"; define que `<system-update>` é instrução do harness, não fala do usuário, e que resultados de background chegam como mensagens de papel `user` com XML `<background-result>` — "not the user speaking, and never something you write yourself: do not reproduce the XML in your own output" |
| Variante por família de modelo | `plugin/system-prompt/{gpt,gpt-astra,trinity,…}.txt` | mesmo contrato, ajustado ao comportamento do modelo |
| Identidade | `plugin/identity.ts` | injeta quem é o agente como **parte de sistema** (splice em `event.system`), nunca como texto solto no histórico |
| Ambiente | `instructions/builtins.ts` | data de hoje + "Here is some useful information about the environment you are running in" com diretório, workspace, shell |
| Agente ativo | `instructions/agent.ts` | mensagens `active` / `changed` / `inactive` quando o agente troca — o modelo sabe quando uma instrução **parou** de valer |
| Subagente | `plugin/agent.ts` | prompt curto e exclusivo ("your role is EXCLUSIVELY to search and analyze") |

A regra que o Axion adotou (e que faltava): **o prompt separa explicitamente
três vozes** — sistema (instrução), harness (entrada de máquina) e usuário
(fala humana). O OpenCode repete isso no começo do prompt e marca cada bloco
de máquina com uma tag que o modelo é instruído a nunca reproduzir.

### Aplicado no Axion (v1.0.2)

- `axion/system/axion.md` já tinha o contrato de papéis; agora o daemon também
  **marca** as injeções com `"harness": true` no JSON da mensagem (além do
  prefixo `[SAÍDA DO TERMINAL…`), e os clientes filtram por campo **ou** prefixo.
- `sanitize_assistant()` no axiond: rótulos de papel (`user:`, `usuário:`) e
  blocos de harness imitados pelo modelo são removidos da resposta antes de
  entrar no histórico. É a última linha de defesa depois do prompt.
- **Corte de contexto que preserva o system prompt**: antes, quando a janela
  estourava, o `generate()` jogava fora o começo do prompt — o modelo perdia a
  identidade e "virava o usuário". Agora o prefixo (system prompt) é
  preservado e o que sai é o histórico mais antigo. Era a causa mais provável
  do bug relatado no modo Work/Code (o prompt mais longo do app).

## 2. MCP — ferramentas externas como cidadãs de primeira classe

No OpenCode, servidores MCP vivem na configuração (`ConfigMCP` em
`config/integration.ts`) e as ferramentas deles entram na lista de tools do
modelo como qualquer tool nativa — com schema, descrição e aprovação. O
protocolo de transporte (stdio/HTTP) fica atrás de uma interface única, então o
prompt não precisa saber de transporte.

O Axion já tinha MCP por stdio (JSON-RPC 2.0, `~/Axion/mcp.json`, inicialização
preguiçosa, `tools/list` + `tools/call`) e expõe as ferramentas como protocolo
de texto (`MCP: <servidor> <ferramenta> {json}`), que passa pela mesma fila de
aprovação do `RUN:`. Diferença que ficou para o roadmap: o Axion ainda descreve
as tools em texto dentro do prompt; o próximo passo é um contrato tipado
(name/desc/inputSchema) por chamada, como o OpenCode faz.

## 3. Skills — disclosure progressivo

O OpenCode descobre `SKILL.md` por diretório, lê o frontmatter (name,
description) e coloca **só isso** no prompt; o corpo é carregado sob demanda
(`Prompt.SkillAttachment`). O Axion faz o mesmo: `<available_skills>` com
id/nome/descrição e `SKILL: <id>` para carregar o corpo na rodada seguinte,
uma vez por conversa. O que o OpenCode tem a mais: skills podem vir de
múltiplas origens (projeto, usuário, plugin) com precedência — no Axion hoje é
um diretório só (`~/Axion/skills`).

## 4. Compactação de contexto

O OpenCode trata compactação como um **tipo de mensagem**
(`Session.Message.Compaction` com `Running | Completed | Failed`), não como uma
mensagem de usuário disfarçada. O resumo guarda referências para as mensagens
mantidas (`metadata.keepID`), e a história reconstrói o texto delas em memória.
Há compactação em background (`session/compaction-background.ts`), compactação
de subagentes (`compaction-subagents.ts`) e checkpoint de comandos com teto de
caracteres.

O Axion já compacta com resumo estruturado + tail verbatim (mesmo formato de
resumo do OpenCode: Objetivo, Requisitos, Decisões, Estado, Próximos passos,
Arquivos). O que mudou em v1.0.2: o resumo é gravado com `"harness": true`, e
o corte de emergência do motor nunca mais decapita o system prompt.

## 5. O que NÃO copiar

- O OpenCode manda o ambiente como texto solto no prompt; o Axion mantém o
  bloco `[ONDE VOCÊ ESTÁ RODANDO…]` no fim do system prompt porque o modelo
  local (Qwen 1.5B) pesa mais o final do prompt — decisão testada no aparelho.
- O OpenCode confia no modelo para não reproduzir XML de harness; o Axion
  **remove** na saída (modelo pequeno não merece confiança cega).

## Windows nativo (roadmap)

O `axion-windows/` entrega hoje o Axion no Windows via WSL2 (o binário é o
mesmo, compilado no Linux do WSL). Um porte nativo Win32 exigiria substituir:
`fork`/`forkpty` (ConPTY), sockets POSIX (Winsock2), `poll` (WSAPoll), `dirent`
(FindFirstFile), `termios` (console API), `popen` (`_popen`) e o loader do
llama.cpp (MSVC). É viável, mas é um projeto separado — o WSL2 entrega o
mesmo produto hoje, com build no CI e uma base de código só.
