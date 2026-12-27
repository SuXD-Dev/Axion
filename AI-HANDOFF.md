# AI-HANDOFF — Axion (site Next.js / Liquid Glass)

> Para qualquer IA (Claude Code, Codex, Gemini, Mistral, GLM, Kimi...) que continue este trabalho.
> **Leia `CLAUDE.md` primeiro — ele vence este arquivo em qualquer conflito.** Este aqui só registra
> o que foi feito, o que NÃO foi verificado e o que sobrou.

## ⚡ Entrega de 27/dez (v2): release_body ensinando o portátil + versões alinhadas

A página da Release v1.3.1 publicada não mencionava o zip portátil (o destaque
da versão!) e a instalação Linux ensinava o fluxo antigo (`LD_LIBRARY_PATH` +
`--site src/axion-site/out`) que agora é só `bash axion-portable.sh`.
- `scripts/release_body.sh`: Windows ganhou o `Axion-<tag>-portable-win64.zip`
  no topo da tabela de assets + link pro PORTABLE.md; Linux usa o launcher.
- Versões alinhadas em 1.3.2 no `main` (o `--version` e os installers estavam
  dessincronizados: axiond.cpp 1.3.1, Tauri 1.2.0, site 1.3.2): `axiond.cpp`
  VERSION → 1.3.2, `tauri.conf.json` version → 1.3.2 (nomes dos .exe/.msi da
  próxima release viram `Axion_1.3.2_*`). `APP_LABEL` segue "V1.3".
- Não é tag: a v1.3.2 sai quando o dono quiser (ApprovalCard já está no main).

## ⚡ Entrega de 27/dez (v1.3.1): Edição PORTÁTIL + fix do CI Windows vermelho

Contexto: o CI `windows-native-build.yml` estava vermelho há 4 runs — o exe
compilava (step "Build" verde) e morria no **smoke test** (`Stop-Process:
Cannot find a process with the process identifier …`). O axiond.exe morria no
boot porque o workflow linkava `sqlite3.lib` (vcpkg, triplet **dinâmico**) e
**nunca copiava a `sqlite3.dll`** pra pasta do exe. A mesma causa matava o zip
pro usuário final (DLL ausente na máquina de quem não tem vcpkg).

| O quê | Detalhe |
| --- | --- |
| `.github/workflows/windows-native-build.yml` | **FIX**: `copy %VCPKGDIR%\installed\x64-windows\bin\sqlite3.dll .` no build (checado com `if not exist … exit /b 1`); smoke test agora distingue "morreu no boot (DLL)" de "não respondeu" (`$p.HasExited` antes do health e no `finally`); zip virou **`Axion-Portable-Windows-x64-<sha>.zip`** com TODAS as DLLs + runtime VC (`msvcp140/vcruntime140/vcruntime140_1.dll` do System32) + launchers portáteis — máquina-alvo não precisa de vcpkg nem de VC Redist |
| `.github/workflows/release.yml` | Job NOVO `portable` (win64, mesma compilação MSVC + smoke) publica `Axion-<tag>-portable-win64.zip` na Release (`continue-on-error`: problema no portátil não segura a release). Job `linux` agora **compila o site e embute `site/` + `axion-portable.sh` no tar.gz** → tar.gz virou portátil de verdade; espelho `Axion-latest-linux-<arch>.tar.gz` no publish (o README apontava pra esse nome e ele não existia) |
| `axion-windows/axion-portable.ps1` (NOVO) | Launcher portátil: dados em **`.\data`** (nada em %USERPROFILE%/%APPDATA%), 1º run cria usuário `axion` com senha gerada em `data\credenciais.txt` (via `AXION_PASS`, nunca em argv), start/stop/status/open/restart/log/user/model + `-NoAuth`, log real (`-RedirectStandardOutput` → `data\axiond.log`), `AXION_GATEWAY=1` e site em `.\site` |
| `axion-windows/Axion-Portable.cmd` (NOVO) | Duplo clique → `axion-portable.ps1` |
| `portable/axion-portable.sh` (NOVO) | Launcher Linux/Termux/macOS pro tar.gz: mesmas regras (data/ local, 1º run, LD_LIBRARY_PATH em `lib/`, `termux-open-url`) |
| `portable/PORTABLE.md` (NOVO) | Guia da edição portátil: tabela instalado × portátil, quickstart Windows/Linux, layout da pasta, atualização por cima (data/ preservado), troubleshooting |
| `axion-cpp/axiond.cpp` | VERSION `1.2.1` → `1.3.1` (estava atrás da tag v1.3.0 — o `--version` mentia) |
| `README.md` | "Começando (Windows)" aponta pro zip portátil da Release (Actions era link morto pro zip renomeado), seção Linux usa `axion-portable.sh`, versão V1.3.1 |

**Não verificado em máquina real** (sem Windows no banco): o zip foi validado no
CI pelo smoke test gateway (health `os: Windows*`), mas duplo-clique,
`data\credenciais.txt` e pendrive num Windows de verdade precisam de 1 teste do
dono. Não mexi no Tauri (`axion-windows-native`) nem no `windows.yml` — ficam
como estão. O launcher portátil reusa os envs que o axiond já aceita
(`AXION_DIR`/`AXION_SITE`/`AXION_PORTS`/`AXION_GATEWAY`/`AXION_MODEL`) — zero
mudança de comportamento no C++ além do VERSION.

## ⚡ Entrega de 26/dez (v1.2.2): axiond NATIVO no Windows — sem WSL

Contexto do dono: *"PFVR, FAZ O SERVIDOR RODAR NATIVAMENTE NO WINDOWS, EU NÃO
TENHO WSL NELE E NEM CONSIGO USAR WSL"* + arrumar o README. Os dois fluxos
Windows anteriores dependiam de WSL2 (windows.yml empacotava fonte pro usuário
compilar dentro do WSL; o Tauri deixava o motor no WSL). Agora o `axiond.cpp`
**é** o executável Windows.

**O que mudou:**

| Arquivo | O quê |
| --- | --- |
| `axion-cpp/axiond.cpp` | Camada compat `_WIN32` no topo (~L240-420): registry de fds unificando SOCKET/HANDLE (`fd_reg`/`ax_close`), shims `ax_socket/bind/listen/accept/poll/read/write/send/recv/shutdown`, `ax_poll` = select (socket) ou PeekNamedPipe (pipe/ConPTY), ConPTY (`ax_conpty_spawn`/`ax_pty_resize` — CreatePseudoConsole + STARTUPINFOEXW), `ax_spawn_capture`/`ax_spawn_pipes` (CreateProcess com pipes = o fork+dup2 daqui), `win_q` (quoting cmd), `ax_listdir` (FindFirstFileW), `ax_home` (USERPROFILE), `ax_platform`/`ax_host_device` (GetComputerName), `read_pass` via SetConsoleMode, WSAStartup+UTF-8 console no main. TODOS os sites POSIX portados: TermHub (forkpty→ConPTY+PowerShell), MCP (fork/execvp→ax_spawn_pipes, `cmd /c` p/ npx), run_command (bash -c→powershell -Command), curl_req/popen_read (curl.exe nativo, quoting duplas p/ cmd.exe), listener_loop (Winsock2 + SIO_KEEPALIVE_VALS — não há TCP_KEEPIDLE), opendir×3, chmod/mkdir/unlink, localtime_s, uname. **Modo gateway** (`AXION_GATEWAY=1`): sobe SEM GGUF — só provedores; `local_turn` responde erro amigável; health reporta `engine: gateway`. Prompt de identidade des-hardcoded ("um celular… Android + Termux" → `CFG.device` neutro). |
| `.github/workflows/windows-native-build.yml` (NOVO) | windows-latest + MSVC (`cl /std:c++17 /utf-8 /DAXION_LITERT_DYNAMIC=0`), sqlite3 via vcpkg, **smoke test** (sobe gateway na 3199, bate /api/health, exige `os: Windows*`), zip axiond.exe+site+launcher → artifact |
| `axion-windows/axion.ps1` | Reescrito NATIVO (start/stop/status/open/restart/log/model/user) — gerencia axiond.exe direto (pid file em ~/Axion), `model <gguf>` opcional, zero WSL |
| `axion-windows/install.ps1` | **REMOVIDO** (era o instalador WSL) |
| `axion-windows/README.md` | Reescrito: nativo, modo gateway × modelo local (llama.dll oficial na pasta), tabela de diferenças |
| `axion/system/axion.md` + `axion_code.md` | Identidade neutra em plataforma; modo Code orienta PowerShell no Windows (`Get-ChildItem` vs `ls -la`) |
| `README.md` | Badge CI Windows, linha Windows da tabela (nativo sem WSL), seção "Começando (Windows)" reescrita, estrutura atualizada |
| `axion-site` | intocado nesta sessão (v1.3.2 do ApprovalCard segue) |

**Decisões tomadas (não reabra sem motivo):**
- **MSVC, não MinGW**: `cl` no windows-latest + vcpkg sqlite3 — sem toolchain
  externo; `/utf-8` porque o fonte é UTF-8 com acentos.
- **Gateway é o default do Windows**: GGUF de 1GB no PC do usuário não é o caso
  principal; provedores via curl.exe cobrem. `--model <gguf>` continua
  funcionando pra quem quer local (com llama.dll oficial do release do llama.cpp).
- **`AXION_LITERT_DYNAMIC=0` no Windows**: LiteRT-LM é .so/.a de Linux/Android —
  no Windows o dispatcher cai fora na compilação (guard já existia).
- **DANGER[] segue o mesmo**: rm absoluto/sudo/mkfs bloqueiam igual; "sudo" no
  PowerShell é inócuo mas o regex pega o hábito (defesa em profundidade).
- Windows nativo não substitui o app Tauri (janela dedicada) — ambos coexistem.

**O que FOI verificado:**
- `g++ -fsyntax-only` E compilação completa `-c -O2` no Linux (headers
  llama.cpp@HEAD do repo): **0 erros** — a porta não quebrou o build Linux/Termux.
- **CI windows-latest (8+ rodadas iterando): o MSVC COMPILA e LINKA o axiond.cpp
  inteiro** — o axiond.exe nasce. Lições de cada rodada (se o CI voltar a falhar,
  comece por aqui):
  1. `lukka/run-vcpkg` exige `builtin-baseline` no manifest → usar
     `vcpkg install sqlite3` direto do `$env:VCPKG_INSTALLATION_ROOT` do runner;
  2. `cl` NÃO está no PATH do pwsh → `shell: cmd` + `vcvars64.bat` via vswhere;
  3. `windows.h` define `max/min` → `#define NOMINMAX` antes de winsock2.h;
  4. MSVC não tem `localtime_r`/`st_mtim`/`usleep`/`poll` → guards
     `localtime_s`×3, `st_mtime` shim, `ax_sleep_ms`, `ax_poll`;
  5. `SIO_KEEPALIVE_VALS` precisa de `<mstcpip.h>`;
  6. typo `&ws` vs `wsa` no WSAStartup (meu);
  7. cmake MSVC multi-config: `.lib` de import em `build/src/Release`, mas as
     **DLLs todas em `build/bin/Release`** (llama.dll, ggml.dll, ggml-base.dll,
     ggml-cpu.dll) — o `0xC0000135` (DLL_NOT_FOUND) do smoke era só isso;
  8. `llama.cpp/` é gitignored → o CI clona com o pin `9c003a9…` (mesmo do start.sh).

**O que NÃO foi verificado (seja honesto):**
- **O .exe NÃO compilou neste sandbox** (sem MSVC/MinGW aqui): quem valida é o
  workflow `windows-native-build.yml` no push. Erros tipicamente esperáveis na
  primeira rodada: headers MSVC (io.h vs unistd em cantos que escapei), assinatura
  `PeekNamedPipe`/HPCON, o `si.lpAttributeList` buffer — se o CI reclamar,
  conserte no próprio `axiond.cpp` (a camada é toda lá).
- Smoke test de gateway assume que `PROVS->init` funciona sem providers.json
  (deve — cria vazio) e que health não exige modelo.
- `/term` ConPTY: não rodou — ConPTY exige Win10 1809+ (ax_conpty_ok degrada
  com erro amigável).
- run_command no Windows não devolve código de saída real do processo (0/124);
  se o modelo reclamar de exit code, capture via `ax_spawn_capture` no futuro.
- O zip usa o site `out/` do build do próprio workflow — Release com asset fixo
  ainda não foi configurada (artifact via Actions por enquanto).

## ⚡ Entrega de 26/dez (v1.3.2): ApprovalCard — fila de aprovação como card de verdade

Contexto: o dono trouxe do Threads duas listas de "8 modern shadcn/React UI
libraries 2026" (affectui, beautifului, boardui, uiarc, beui, kobra, rewampui,
shadcnblocks) pedindo engenharia reversa dos padrões pagos. Avaliação completa
em `docs/ui-resources.md`. O padrão #1 reversível (approval card de agent UI)
caía em cima de uma fila REAL do axiond (`RUN:`/`MCP:` → SSE
`{"type":"approval","id","commands"}` → `/api/step` aprova em lote), cuja UI
era só um `<pre>` + 2 botões.

**O que mudou (site only, ZERO mudança no axiond):**

| Arquivo | O quê |
| --- | --- |
| `axion-site/components/chat/ApprovalCard.tsx` (NOVO) | Card de aprovação re-vestido na identidade (vidro do CodeLog, mono, motion): chips de risco POR COMANDO com classificador espelhando o blocklist `DANGER[]` do `axiond.cpp` (§"regras", ~L1242) + camada WARN própria (rm/git push -f/kill/chmod 777); MCP vira chip `hub` amarelo (código de terceiros); cronômetro de espera (aria-hidden, tabular-nums); badge geral (risco alto/atenção/risco baixo); entrada/saída animada; reduced-motion respeitado |
| `axion-site/components/chat/CodeLog.tsx` | Bloco `pending` antigo (pre + 2 botões) → `<ApprovalCard>` dentro de `<AnimatePresence>` (morph de saída). Mesmos props (`onApprove(ok)`), hook `useAxionChat` intocado |
| `axion-site/app/globals.css` | Bloco `.acard-*` (badge/timer/chip, 3 níveis de cor via `data-lv`) |
| `axion-site/lib/version.ts` + `package.json` | `APP_VERSION` 1.3.2 (mudou algo de verdade; label V1.3 segue) |
| `docs/ui-resources.md` | As 8 libs da segunda leva com veredito + seção "padrões pagos → componente Axion" |

**Decisões tomadas (não reabra sem motivo):**
- Decisão de aprovação continua **em lote** — o contrato `/api/step` aprova
  tudo/nada. O card é 100% client-side; o servidor não sabe que a UI mudou.
- `DANGER_RULES` do ApprovalCard é **espelho JS** do `DANGER[]` do axiond: se
  você mexer no blocklist do servidor, sincronize o espelho (é cosmético no
  cliente — o servidor continua sendo quem bloqueia de verdade).
- `role="timer"` foi descartado de propósito (região live ticando por segundo é
  ruído de leitor de tela); o `title` do chip carrega o "porquê" do risco.
- anime.js segue fora (site usa `motion` v14); ver `docs/ui-resources.md`.

**O que FOI verificado:** `next build` limpo (5/5 páginas, tipos válidos, `out/`
exportado). Classificador testado por leitura contra as 9 regras do `DANGER[]`.

**O que NÃO foi verificado (seja honesto):**
- **Nada rodou no aparelho**: precisa `AXION_REBUILD_SITE=1 bash COLD.sh` no
  Termux (ou rebuild do `out/`) e um pedido real do modo Work p/ ver o card
  com o SSE de verdade. Estados: comandos múltiplos, MCP pendente, negar.
- O espelho JS de `DANGER` não tem teste automatizado — se o axiond ganhar
  regra nova, o card fica desatualizado em silêncio (só cosmético).
- Mobile: card nunca testado em tela < 360px (chips longos têm
  `overflow-wrap: anywhere`, mas não foi visto).

## 0. Entrega da sessão de 19/dez (v1.1): modo Code consertado + arquitetura OpenCode no axiond

Contexto do pedido do dono: *"o modo Work/Code responde mensagens como se fosse o próprio
usuário — conserta e baseia no OpenCode de verdade (system prompt, MCPs, Skills, como eles
compactam o contexto)"*. Diagnóstico com causa de raiz dupla:

1. **Bug literal de filtro**: o axiond grava a saída de terminal como mensagem user começando
   com `[SAÍDA DO TERMINAL — rodou em …]`, mas app E site filtravam `startsWith("[SAÍDA DO TERMINAL]")`
   (com `]`) — nunca casava. Resultado: o dump do terminal aparecia **como bolha do usuário**
   ("uma mensagem como se fosse eu, MAS NÃO É"). Corrigido nos dois clientes (filtro sem o `]`
   + prefixos novos).
2. **Inversão de papel no modelo local**: quando o contexto estourava, o `generate()` cortava
   tokens do INÍCIO do prompt — picava o system prompt no meio, o modelo perdia a identidade e
   "respondia como o usuário" (o caso do "opa" na Axion Local). Corrigido com `fit_history`
   (corte por fronteira de mensagem) + `maybe_compact`.

### O que mudou

| Arquivo | O quê |
| --- | --- |
| `axion/system/axion.md` (NOVO) | Núcleo de identidade (~30 linhas) com regra de papéis inegociável — base de TODO prompt, à la OpenCode `system.txt`. |
| `axion/system/axion_code.md` | Reescrito: módulo do modo Code (ferramentas RUN:/SKILL:/MCP:, regras de código, Termux) sem identidade duplicada. |
| `axion/system/axion_web.md` | Agora só os extras da interface web (A2UI, fontes, raciocínio) — identidade e protocolo RUN: saíram pra onde pertencem. |
| `axion-cpp/axiond.cpp` | `load_prompts` em camadas (core+modo); `tool_message` com `<terminal-output>` (prefixo compatível); `fit_history` + `maybe_compact` (auto-compact OpenCode: resumo estruturado + 6 últimas verbatim, `[RESUMO DA CONVERSA`); Skills (`SKILL:` protocolo, `<available_skills>`); MCP stdio (`mcp.json`, lazy, `MCP:` protocolo, mesma aprovação do RUN:); evento `cmd` agora tipado (`"type":"cmd"` — liga a UI de blocos de comando do app); `is_harness_msg()` compartilhado; health expõe `skills`; Session ganhou `compact_at` (persistido) e `budget_hint` (volátil). |
| `axion/skills/web-dev/SKILL.md` (NOVO) | Skill de exemplo real (sites completos, mobile-first, dark) — formato SKILL.md à la OpenCode. |
| `axion/mcp.example.json` (NOVO) | Exemplo de servidor MCP stdio (filesystem). Copiado como `mcp.example.json`, nunca por cima de `mcp.json`. |
| `start.sh` | Copia `axion.md` junto com os prompts; instala `~/Axion/skills/`; copia exemplo MCP se não houver config. |
| `CLAUDE.md` | §2.5 novo: arquitetura de prompt/ferramentas/contexto. Mapa do repo atualizado (start.sh, skills/, mcp). |
| **repo axion-companion** | `ApiModels.kt`: filtro de harness consertado (sem o `]`) + esconde `[SKILL CARREGADO`/`[RESUMO DA CONVERSA`/`[RESULTADO DA BUSCA WEB`; `ContractTest.kt` com testes dos filtros; versão 2.2.1 (versionCode 11). |
| **axion-site/lib/chat/useAxionChat.ts** | Mesmo conserto de filtro do app. |

### O que FOI verificado

- **axiond.cpp compila limpo**: `g++ -std=c++17 -fsyntax-only` E compilação completa (-c)
  contra llama.cpp@HEAD + nlohmann 3.11.3 — zero erros (só deprecation warnings de APIs do
  llama.cpp HEAD, que não existem na versão instalada no aparelho).
- Filtros do app testados por unidade JVM no CI (ContractTest).

### O que NÃO foi verificado (seja honesto)

- **Nada rodou no aparelho**: o daemon precisa ser recompilado no Termux (`bash start.sh` —
  ele detecta o .cpp mais novo que o binário e recompila) e testado com o app/site de verdade.
- MCP foi testado só por código: nenhum servidor MCP real subiu contra o handshake
  (initialize/tools/list/tools/call com timeout). Se o primeiro servidor falhar, o prompt
  lista como `indisponível` — degrada sem quebrar.
- A compactação usa o modelo do próprio turno (local ou provedor): se o resumo sair fora do
  formato (`## Objetivo` ausente), ela desiste e o `fit_history` corta por mensagem — sem
  circuito infinito, mas sem compação também.
- O AxionCode CLI (`axion-code/cli.js`) NÃO foi tocado — ainda usa o contrato antigo e não
  conhece SKILL:/MCP: (roadmap).
- HTTP/SSE MCP (só stdio na v1) e skills por repositório (só `~/Axion/skills` global) ficaram fora.

## 1. Estado da entrega anterior (v1.0, sem bump de versão)

Base: `Axion-main.zip` enviado pelo dono (SuXD-Dev), sem histórico git original. O primeiro commit
(`baseline`) é esse zip intacto; o segundo contém só as mudanças desta sessão.

### O que mudou (tudo em `axion-site/app/globals.css`)

| Mudança | Por quê |
| --- | --- |
| `:focus-visible` agora usa `outline: 2px solid var(--acc2)` (antes `var(--ring)`) | `--ring` é a cor primária com 40% de opacidade: fraca sobre vidro. `--acc2` é mais clara e mantém o contraste do anel de foco. |
| Tokens de movimento no fim do arquivo: `--motion-100/150/200/300`, `--ease-out`, `--ease-in` | Base única para código novo (skill `motion`: só 100/150/200/300 ms, ease-out na entrada, ease-in na saída). |
| `.switch span::after`: overshoot `cubic-bezier(0.3, 1.3, 0.4, 1)` trocado por `var(--motion-200) var(--ease-out)` | Skill `motion` proíbe overshoot em chrome de produto. Único ponto que mudei do comportamento antigo. |
| Bloco `@media (prefers-reduced-transparency: reduce)` no fim do arquivo | Skill `liquid-glass` (regra 11): respeitar a preferência de sistema. O vidro cai no visual do nível `flat` (sem `backdrop-filter`, fill quase opaco). Fica **fora de `@layer` de propósito** para vencer os layers do Tailwind. Navegadores sem suporte ignoram o bloco. |
| `.switch input:focus-visible + span` também usa `--acc2` (antes `--ring`) | Consistência: o switch era o único foco que ainda ficava com o anel fraco depois da mudança global. Acrescentado pela sessão seguinte (GLM), mesmo intent do primeiro item. |

Nenhum arquivo `.tsx`/`.ts`, o `axiond.cpp` e o `COLD.sh` não foram tocados. Prefs/sync, rotas e
assinaturas ficaram intactos.

## 2. O que NÃO foi verificado (seja honesto sobre isso)

- **Nada foi compilado nem aberto no navegador.** O ambiente da sessão não tinha rede (sem
  `npm install`, sem Termux, sem `COLD.sh`). A única checagem feita foi estática: chaves do CSS
  balanceadas (387 abre / 387 fecha) e leitura do diff.
- Não testei o bloco de transparência reduzida em nenhum navegador real.

### Verificação da sessão seguinte (GLM, antes do push para o GitHub)

- `npm ci` + `npx next build` com o patch aplicado: **build verde** (Next 15.5.29, Node 24) — compila, tipos ok, 5 páginas estáticas exportadas.
- As mudanças conferidas no CSS gerado (`out/_next/static/css/`): `:focus-visible` com `--acc2`, `--motion-200: .2s`, `--ease-out: cubic-bezier(.16,1,.3,1)`, `@media (prefers-reduced-transparency: reduce)` presente e o switch com `transform var(--motion-200) var(--ease-out)`.
- `git apply --check` do patch contra o `main` do GitHub: aplica limpo (blob SHA `8427ae5` do `globals.css` e `cc04169` do `CLAUDE.md` conferem com a base).
- Chaves do CSS balanceadas de novo após a edição extra: 387/387.
- Continua **sem** teste em navegador/aparelho (login + chat, transparência reduzida num Chromium real, fallout visual do switch): checklist da seção 10 do `CLAUDE.md` no A57 antes de declarar vitória.
- `axion-site/out/` **não existe no repositório** (está no `.gitignore`). O `COLD.sh` instala o site
  a partir de `out/`; sem ele, rebuild no aparelho com:
  `AXION_REBUILD_SITE=1 bash COLD.sh`
  (ou, na máquina de dev: `cd axion-site && npm install && npx next build`).
- Fontes (`axion-site/public/fonts/`) também são gitignoradas: rode `scripts/fetch_fonts.sh` antes do build.

**Antes de dizer "pronto", rode o checklist da seção 10 do `CLAUDE.md`** (inclui login + chat no
navegador, não só "compilou").

## 3. Decisões e o que foi descartado

- **`liquid-glass-react` e `liquid-glass-ui-nextjs` (zips enviados como referência): NÃO adotados.**
  O Axion já tem pipeline próprio de refração (`lib/glass/displacement.ts`, `registry.ts`,
  `watchdog.ts`, `components/ui/Glass.tsx`, `GlassDefs.tsx`) com mapa de deslocamento em SVG,
  dispersão cromática e queda automática de nível em aparelho fraco. O `liquid-glass-ui-nextjs`
  depende de WebGL + captura de snapshot da página (caro e frágil num celular via Termux), e
  adicionar dependência exige `npm install`, que não rodou aqui. Se alguém quiser aproveitar ideias
  deles, que seja por leitura de técnica, não por dependência nova — e com teste no A57.
- **Fork web de SwiftUI/"SwiftWeb" com Liquid Glass: não procurei a fundo e não recomendo nenhum.**
  O site é React/Next estático por decisão de arquitetura (o `axiond` serve tudo no mesmo origin).
  Não verifiquei se existe um fork confiável; não confie em nome de pacote citado de memória.
- **Skills Swift (`liquid-glass`, `liquid-glass-motion`):** são para SwiftUI/UIKit. Só os princípios
  valem na web: vidro fica na camada funcional (chrome), nunca vidro em cima de vidro, nada de
  `opacity`/`filter` em ancestral de `.glass`, movimento condicionado a reduce-motion.
- **Referência de estilo (AnimatedWebs `raycast`):** consultada, mas **não aplicada**. As paletas
  do Axion são escolhidas pelo usuário (sistema de prefs + sync); impor cores/raios de outro estilo
  quebraria essa feature. Tokens de raio/cor do Raycast ficaram de fora de propósito.
- **Skill `animatedwebs-design`:** serve para conectar o Design Studio ao Claude Code (token pessoal);
  não edita este repositório, então não foi usada.

## 4. Pendências para a próxima IA (todas exigem teste no navegador/aparelho)

1. **`Sheet.tsx`, saída em modo `full`:** o wrapper anima `opacity: 0` no `exit`, e `opacity < 1` em
   ancestral faz o `.glass` perder o `backdrop-filter` durante os ~180 ms da saída (blur some de
   uma vez). Corrigir com saída só de `transform` — no celular dá para sair com `y: "100%"`;
   no diálogo centralizado (≥ 768 px) é preciso decidir outra saída (não só sumir de repente).
   Mesmo cuidado em `Toast.tsx`. Não mexi porque não dava para ver o resultado.
2. **Migrar durações antigas** (`0.14s`, `0.18s`, `0.22s`, `0.4s`, `0.5s`...) para os tokens
   `--motion-*`. As animações de assinatura (`msg-in-u/a` com blur, `cold-in`, tema com
   view-transition) são identidade do COLD EDITION: decida com o dono antes de "normalizar".
3. **Tema light:** o `CLAUDE.md` diz que não existe light, mas o código ainda tem `[data-mode="light"]`
   em `globals.css` e o script anti-flash em `lib/theme/prefs.ts` resolve `light` quando o sistema
   pede (`prefers-color-scheme: light`). Doc e código divergem — pergunte ao dono qual é a verdade
   antes de remover qualquer um dos dois lados.
4. `axion-site/package.json` ainda diz `"version": "0.9.0"` enquanto `lib/version.ts` diz `1.0.0`.
   Não alterei (bump de versão é decisão do dono: "o sufixo só sobe quando muda algo de verdade").

## 5. Regras que não podem ser quebradas (resumo do CLAUDE.md)

- Liquid Glass, dark-first, blur em toda superfície interativa nova. **Não introduza tema light.**
- Tema/wallpaper/cursor/persona/prefs passam por `GET/PUT /api/prefs` — nunca crie segundo caminho.
- Fontes só do pacote (`public/fonts`), nada de CDN no site servido.
- Nunca imprima, logue ou commite chaves (`~/Axion/providers.json` é 0600 e gitignorado).
- Assinaturas exatas: **Axion · SuXD-Dev · `[suxd@sm-a576b]`** (com colchetes).
- `axiond.cpp` é single-file por design. Se não roda no Termux do A57, não roda.
- Commit pequeno e descritivo; push para `main` só quando o dono aprovar.

## 6. Como retomar

```bash
git pull                     # mudanças já estão no main do GitHub (SuXD-Dev/Axion)
git show HEAD --stat       # só globals.css + AI-HANDOFF.md + CLAUDE.md (ponteiro)
cd axion-site && npm install && npx next build   # gera out/ (precisa de rede)
bash COLD.sh --run         # no Termux, sobe o que já está instalado
curl -s http://127.0.0.1:3001/api/health
```
