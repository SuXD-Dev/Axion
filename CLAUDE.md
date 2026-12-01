# CLAUDE.md — Axion

> **Guia oficial para agentes** — Claude Code, Codex e qualquer CLI multi-modelo
> (Gemini 4 Hydrogen, Mistral, GLM, Kimi...). Se você foi iniciado numa pasta que
> contém este arquivo, você trabalha no Axion agora.
> **Leia até o fim antes de tocar em qualquer arquivo.** São uns 5 minutos que economizam horas.

---

## 0. Contrato de comportamento (leia primeiro)

1. **Termux/Android é produção, não limitação.** O Axion roda de verdade num Galaxy A57 5G
   via Termux, com **ephemeral root via DFRoot (DirtyFrag) — o root some no reboot**.
   Pode usar root quando precisar, mas nunca dependa dele para estado persistente.
   "Na minha máquina funciona" não vale aqui: **se não roda no Termux do A57, não roda.**
2. **Este arquivo vence.** Em conflito com qualquer outra doc (README, comentários antigos,
   memória de treino), o que está aqui é a verdade do projeto.
3. **Não invente.** Não tem certeza de um caminho, flag ou rota? Abra o arquivo e confira
   (`COLD.sh`, `axiond.cpp`). Perguntar custa menos que corrigir bug às 2h da manhã.
4. **Segredos ficam fora.** Nunca imprima, logue, commite ou "mostre para debug" chaves de API.
   `~/Axion/providers.json` é 0600 e coberto pelo `.gitignore` — mantenha assim.

---

## 1. O que é o Axion (resumo de 60 segundos)

**IA pessoal rodando no próprio celular.** Sem nuvem de terceiros, sem assinatura: um binário
C++17 (`axiond`) com llama.cpp embutido que serve o site Next.js e a API no mesmo origin —
projetado e testado num Samsung Galaxy A57 5G via Termux. Versão atual: **V1.0**
(pacote `Axion-V1.zip`; o sufixo só sobe quando muda algo de verdade).

| Camada | Tecnologia |
| --- | --- |
| Servidor | `axiond.cpp` — HTTP próprio em C++17, SSE, PTY real, SQLite (memórias), single binary |
| Motor de IA | llama.cpp (GGUF local) **ou** gateway de provedores (NVIDIA NIM, Gemini, OpenAI-compatible, OpenRouter, Z.AI, Anthropic...) |
| Site | Next.js estático (`output: 'export'`), Liquid Glass, temas, wallpapers |
| Terminal | bash de verdade no navegador via PTY + xterm.js (`/term`) |
| CLI | AxionCode — par de programação universal (estilo Claude Code/Codex) |

---

## 2. Mapa do repositório

```
COLD.sh                  # instalador/runner "faz tudo" — FONTE DA VERDADE de build/run
axion-cpp/
  axiond.cpp             # O SERVIDOR INTEIRO (~240 KB): HTTP, SSE, PTY, gateway, stores
  web/term.html          # página do terminal (/term)
  deps/nlohmann/json.hpp # única dependência de header
axion-site/              # site Next.js (fontes em app/, components/, lib/ + build pronto em out/)
axion/
  system/                # system prompts que o axiond carrega
axion-code/              # AxionCode CLI (cli.js + package.json + README)
scripts/                 # utilitários (fetch_fonts.sh etc.)
```

Regras de estrutura:

- `axiond.cpp` é **single-file por design**. Código novo de servidor entra nele, organizado
  por seções — não vira "zilha" de arquivos.
- O site é servido do build estático (`axion-site/out/` instalado em `~/Axion/site`), **no mesmo
  origin/porta do axiond**. Não monte segundo servidor sem necessidade real.

---

## 3. O ambiente — Termux, Galaxy A57 5G

- Aparelho: **Samsung Galaxy A57 5G (SM-A576B)** — o handle `[suxd@sm-a576b]` é literalmente
  `user@device`, não é erro de formatação.
- Termux, **ephemeral root via DFRoot (DirtyFrag), perde root no reboot**, prefix em
  `/data/data/com.termux/files/usr`.
- Home do projeto no aparelho: `~/Axion` (site compilado em `~/Axion/site`, prefs em
  `~/Axion/prefs.json`, providers em `~/Axion/providers.json`, wallpapers e cursores idem).
- Rede local: o servidor atende na LAN (ex.: `http://192.168.1.234:3001` do notebook).
  **Porta padrão do serviço: 3001** (3000/8080 aparecem em contextos de dev/build —
  confirme no `COLD.sh` antes de assumir).
- Android é Linux-ish, não Linux: memória limitada, sem fork pesado à vontade. Compile com
  `-O2`, evite dependência dinâmica desnecessária.

---

## 4. Build & run — COLD.sh primeiro, sempre

```bash
bash COLD.sh                  # setup completo: deps, llama.cpp, build, modelo GGUF, site, sobe
bash COLD.sh --add-user nome  # cria usuário + senha
bash COLD.sh --run            # sobe o que já está instalado
bash COLD.sh --stop           # para o axiond
AXION_REBUILD_SITE=1 bash COLD.sh   # rebuild do site no aparelho
```

Compilação manual do `axiond` (iteração rápida): **a linha canônica vive no `COLD.sh`** —
abra, copie e use verbatim. O formato de referência é:

```bash
g++ -std=c++17 -O2 axion-cpp/axiond.cpp \
  -Iaxion-cpp/deps -Illama.cpp/include \
  -lsqlite3 -lpthread -ldl -o axiond
LD_LIBRARY_PATH=llama.cpp/build/bin ./axiond
```

Health check depois de qualquer mudança:

```bash
curl -s http://127.0.0.1:3001/api/health
```

---

## 5. DESIGN SYSTEM — LEI Nº 1 (não negociável)

**Liquid Glass. Só.**

1. **NÃO EXISTE TEMA LIGHT.** Nem "opção", nem "modo claro para acessibilidade", nem
   "variante para dia". O Axion é vidro escuro, blur de verdade, profundidade.
   Qualquer PR que introduza light será revertido.
2. **Modo padrão é SYSTEM MODE**: detecta a preferência do sistema (`prefers-color-scheme`),
   com dark como fallback — na prática, dark-first. Qualquer superfície nova precisa ficar
   boa no dark.
3. **Blur em toda superfície interativa**: cards, bolhas de chat, erros, modais, pop-ups.
   Componente novo sem vidro = bug de design, não detalhe.
4. Tema, wallpaper, cursor, persona e preferências passam pelo sistema de prefs
   (cloud sync multi-device, `GET/PUT /api/prefs`). **Nunca crie um segundo caminho de
   configuração** — extenda o prefs.
5. Tipografia: as fontes do pacote (Space Grotesk, Inter, Geist, Manrope — ver
   `scripts/fetch_fonts.sh`). Não puxe fonte de CDN no site servido.

---

## 6. Identidade & assinaturas (consistência TOTAL)

Aplicar em tudo: UI do site, footers, docs, respostas do bot, posts.

| O quê | Valor exato |
| --- | --- |
| Nome do assistente/produto | **Axion** (versão atual: **V1.0**) |
| Assinatura de modelo | **Axion (GLM-5.3-Flash)** |
| GitHub | **SuXD-Dev** — github.com/SuXD-Dev |
| TikTok URL | https://www.tiktok.com/@a57_user.suxd |
| TikTok display name | **`[suxd@sm-a576b]`** — com os colchetes, exatamente assim |

O handle do TikTok com colchetes não é erro de formatação — é a identidade (`user@device`,
prompt de terminal). Não "corrija" nunca.

Versão: o pacote se chama `Axion-V1.zip` e o sufixo **só sobe quando muda algo de verdade**.
Não existe bump de versão cosmético.

---

## 7. Rotas & routing (o essencial)

A API completa está no `README.md`. O mínimo para decorar:

| Rota | Uso |
| --- | --- |
| POST `/api/login` | user+senha → token de 30 dias |
| POST `/api/chat` | SSE: chat/work/lol, think, AxionAI erase, persona |
| GET `/api/health` | versão, modelo, threads, OS — seu melhor amigo |
| GET/PUT `/api/prefs` | sync de preferências entre dispositivos |
| `/term` + `/api/term/*` | terminal real via PTY + SSE |
| `/api/providers/*` | gateway, roteamento, LOL preset |
| `/cursors`, `/wallpapers`, `/api/vision/palette` | assets e paleta por visão |

**LOL routing** (escolha de provedor por tarefa): Base → Gemini 3.6-Flash;
Coding → NIM; Search → Axion LOCAL + Gemini 4 Hydrogen com fallback para 3.6-Flash.

**NoThinking**: é um **MODO SEPARADO** — botão dedicado no composer, com pop-up de aviso
quando ativado (modo avançado, consumo de tokens, chance de erro). Manda o flag real por
provedor: Z.AI `thinking:disabled`, NIM `chat_template_kwargs:false`, OpenRouter
`reasoning:false`. Não mescle com outro toggle, nunca.

---

## 8. Lições pagas — NÃO REPITA (histórico de bugs reais)

1. **NoThinking nasceu errado** — veio misturado em outro toggle. Hoje é botão próprio +
   aviso de ativação. Se tocar nessa área, preserve as duas coisas.
2. **`/term` quebrou no lançamento** por ler o token da chave errada (`ax_key` vs `ax_tok`)
   e nunca autenticava. Ao mexer em auth, confira TODAS as chaves/cookies usados por
   TODAS as páginas.
3. **Blur "esquecido"** já foi bug real: componentes novos nasciam sem vidro. Qualquer
   superfície nova → vidro, sempre.
4. **Prefs sync é feature da V1.0** — tema/wallpaper/cursor/persona viajam entre devices.
   Mudança em prefs que quebre o sync é regressão grave, não "ajuste menor".
5. **A assinatura já divergiu** no passado (TikTok sem colchetes, nome de conta errado).
   Consistência em toda superfície, sempre.

---

## 9. Roadmap vivo (o que vem depois)

- **App Android nativo** — o próximo capítulo grande; a API acima é o contrato.
- **AxionCode** — evoluir o CLI multi-modelo (Gemini 4 Hydrogen, Mistral, GLM, Kimi)
  com o Axion como backend.
- Novos providers no gateway + presets LOL.
- **Release v1.0 no GitHub** com o `Axion-V1.zip` anexado.

Se uma tarefa não estiver aqui nem no README, pergunte antes de assumir que é desejada.

---

## 10. Definition of Done — checklist antes de dizer "pronto"

- [ ] `bash COLD.sh --run` sobe sem erro
- [ ] `curl /api/health` responde com a versão certa
- [ ] Fluxo de login + chat testado no navegador (não só "compilou")
- [ ] Nenhuma linha de CSS/tema light introduzida
- [ ] Blur presente em toda superfície nova
- [ ] Prefs continuam sincronizando entre devices
- [ ] Nenhuma chave/segredo em log, commit ou print
- [ ] Assinaturas: Axion · SuXD-Dev · `[suxd@sm-a576b]` consistentes
- [ ] Commit pequeno e descritivo; push para `main` quando o dono aprovar

---

## 11. Modo operandi recomendado

1. Leia este arquivo (pronto, você fez).
2. Leia o `README.md` do repo (mapa da API completo, destaques da V1.0).
3. Para mudanças no servidor: abra a SEÇÃO relevante do `axiond.cpp` e do `COLD.sh` —
   confira, não recupere de memória.
4. Itere: build → `--run` → health → teste no navegador.
5. Terminou? Rode o checklist do item 10 antes de declarar vitória.
6. Continuando trabalho de outra IA? Leia o `AI-HANDOFF.md` (o que mudou, o que NÃO foi verificado, pendências).

*Bom trabalho. O Axion é um projeto sério rodando em hardware de bolso — trate-o como tal.*
