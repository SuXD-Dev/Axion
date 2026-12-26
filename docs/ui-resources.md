# Recursos de UI/UX — avaliação pro Axion
*(lista "25 resources" do Threads, 2026-12-26 — chegaram 8 linhas / 6 únicos; o
`sceneai.art` veio triplicado no texto)*

## Veredito por recurso

| Recurso | O que é | Serve pro Axion? |
|---|---|---|
| **21st.dev** | Plataforma p/ "treinar gosto" de agentes: coleciona Inspiration, Taste (referências + motivo), compara iterações num canvas. Distribui via CLI `npx -y @21st-dev/cli@latest setup`; tem `21st add <user>/<slug>` estilo shadcn, `taste recall/add/remember`, MCP (`taste_recall` etc.), Design Bug Bot (`bot run --pr`). Free: 2 projetos, 2 unlocks/dia; Pro $10/editor/mês | **Sim, como *ferramenta de fluxo*, não de componente.** O fluxo Taste → agente lê → gera UI casa com o Axion (o "harness"). O `21st add` existe, mas componente avulso não é o valor — o valor é o arquivo de Taste que o agente lê antes de desenhar |
| **sceneai.art** | Biblioteca de prompts p/ seções/landing pages animadas (220+ prompts, categorias: Sections & Landing, Gradients, Backgrounds; novo toda semana). Premium ("All Access", desconto 60%) | **Referência de inspiração** p/ hero/seções. Não copiar prompt cru: o Axion tem DNA próprio (ASCII, Kurage, mono). Usar como banco de ideias de *movimento* pro KurageField/hero |
| **ui.shadcn.com** | O padrão de mercado: componentes copiáveis via `npx shadcn add`, código seu no repo | **Já somos isso de facto** — o site não tem components.json, mas todos os componentes (`ui/Sheet`, `ui/Toast`…) são mão-na-massa estilo shadcn. Se um dia o registry do HorizonX crescer, inicializar `components.json` destrava `npx shadcn add https://horizonx.so/r/<slug>.json` |
| **animejs.com** | Anime.js **v5.1.0** (MIT): stagger avançado, Timeline, SVG toolset (morph, motion path, line drawing), Scroll Observer, Layout/Scope API, modular (49KB total) | **NÃO adicionar por agora.** O site já usa `motion` v14 (Framer/Motion, 9+ arquivos: Sheet, Toast, Segmented, MessageList, Greeting, CommandPalette, CodeLog, Sidebar). Duas libs de animação = bundle maior e duas mentes no mesmo código. Caso de uso real futuro: **SVG line-drawing** (tracinhos do átomo/raio desenhando) que o motion faz bem menos. Decisão: quando surgir esse caso, entra só `animejs` modular (tree-shaken) |
| **vibeprompts.dev** | 286 prompts de layout em 15 categorias (Auth, Pricing, Hero, Navbar, Dashboard, Testimonials…), gera Tailwind limpo. Sem preço claro no site | **Talvez, p/ telas novas.** Prático quando o Axion ganhar telas de produto (pricing? onboarding?). Cuidado: gera genérico — o contrário do "tem cara de Axion". Usar como esqueleto e re-vestir com a identidade |
| **minimal.gallery** | Galeria curada de sites minimalistas desde 2013, filtro por tipo/plataforma/ferramenta | **Mood board.** Bom p/ decidir o quanto de "ruído" o Axion admite antes de virar dashboard genérico. O Kurage já respondeu isso: estrutura minimal + fundo vivo |

## O que ficou de fora (o texto do Threads veio cortado)
O post dizia "25 resources"; chegaram 6 únicos. Faltam ~19 — se tiver o print
ou o link do post, extraio o resto. Prováveis ausentes pelo nicho: motion.dev
(documentação do `motion` que já usamos), aceternity/ui, magicui.design,
tweakcn (theme editor p/ shadcn), fonts.google.com, resumd.tdandy.me…

## Segunda leva (dois posts "8 modern shadcn/React UI libraries 2026", 2026-12-26)

Todas as 8 foram abertas/verificadas (site + npm + GitHub). Quatro são MIT de
verdade e conversam direto com o Axion:

| Recurso | O que é | Serve pro Axion? |
|---|---|---|
| **affectui.com** | 338 itens de UI p/ agentes (árvores, traces, approvals, tool calls, contexto/custo) em 5 categorias; **75 free MIT** (2.5k★, `flohoeller/affectui`), Pro $249 única. Cada item = 1 .tsx auto-contido, shadcn CLI + MCP | **O mais alinhado do lote.** O catálogo inteiro é o vocabulário do harness. Approvals com countdown/morph e Tool Call Card são os padrões que já re-implementamos à mão no ApprovalCard (v1.3.2) — sem código copiado,MIT como referência de padrão |
| **beautifului.dev** | ~27 primitivos p/ "AI-native apps" (Thinking, Streaming, Approval Card com TODOS os estados, Tool Chips, Task Plan, Prompt Bar) num demo "Ice Cream Harness". MIT, copy-paste via newsletter | **Padrão-ouro de referência** p/ o feel de harness. Os estados de approval (Waiting/Expired/Timed out/Failed/Approved) viraram o spec mental do nosso card |
| **boardui.com** | 105 componentes + 19 charts + 21 templates de dashboard (React 19, Tailwind v4, React Aria, TanStack). Free = MIT no GitHub + CLI `npx boardui@latest`; Pro $179/$249/$449 única | **Só se o Axion ganhar telas de produto.** O bloco Agentic (Agent limits, Composer loader) é bom, mas dashboard completo é outro produto — não é o DNA Axion |
| **uiarc.dev** | 226 componentes + 110 blocks "calm motion", v2 recém-saída. Free: 124 componentes; Pro $249 única. shadcn CLI (`@uiarc/button`) + MCP (`claude mcp add ... arc`) + skill/llms.txt | **Concorrente do beui no nicho motion.** O Revenue globe/Customer galaxy são parentes do `dotted-globe` anotado pro OpenCode Look. Fica como opção paga se um dia valer comprar em vez de construir |
| **beui.dev** | 247 componentes React + 100 RN com Motion+Tailwind. Free MIT; Pro $199 (promo) única. shadcn CLI + MCP + skill + RN via `beui-native` | **Candidato a "próxima lib instalada"** — MIT, mesma stack de animação que o site já usa (`motion`), instala estilo shadcn. Mas pelo Contract: nada entra sem re-vestir; o valor aqui é micro-interação (Magnetic Button, OTP Input) p/ polir o composer |
| **kobra.systems** | 120+ componentes drop-in shadcn c/ motion e a11y, seções Agents/Generative UI (Reasoning Steps, Trace Waterfall, Plan/Question Card). MIT + 11 free; Pro $199 única | **Referência** — os componentes de agente são literalmente o que construímos à mão (CodeLog, planos, streaming). Não instalar; estudar os padrões de a11y deles |
| **rewampui.com** | Showcase de componentes Framer Motion + Three.js. CLI próprio MIT (`rewampui` v0.1.1 no npm, repo `palakonweb/Rewamp-UI`) | **Baixa prioridade.** SPA que nem renderiza sem JS, CLI v0.1.1 (jovem), e Three.js o site já domina (KurageField, wallpaper). Curiosidade, não ferramenta |
| **shadcnblocks.com** | 3.500+ blocks/templates shadcn. Free tier existe; Premium $299 (Standard) / $399 (Team) — licença própria (não MIT) | **Não.** Bloco pronto de marketing/landing é o oposto do DNA Axion (anti-genérico do Contract). Licença restritiva em cima disso |

### Padrões pagos que viraram componente Axion (engenharia reversa, sem código copiado)
1. **ApprovalCard** (v1.3.2, `components/chat/ApprovalCard.tsx`) — reversa dos
   approval cards do affectui/beautifului/kobra, aplicada sobre a fila REAL do
   axiond (`RUN:`/`MCP:`, SSE `{"type":"approval"}`): chips de risco POR COMANDO
   espelhando o blocklist `DANGER[]` do servidor, MCP como chip próprio,
   cronômetro de espera, badge geral, morph de saída. Decisão continua em lote
   (`/api/step`) — o card é 100% client-side, zero mudança no servidor.
2. **Próximos na fila** (quando a feature real existir): Tool Call Card com
   timer/fold (affectui), Task Plan (beautifului — depende de o axiond expor
   planos), Trace Waterfall (kobra/affectui — depende de telemetria de run).

## Como isso conecta no que já foi feito (v1.3.x)
- **Kurage Dashboard (HorizonX)**: integrado no site v1.3.0 (KurageField +
  Ctrl K + Blur). Nota completa em `docs/horizonx.md`.
- **OpenCode Look**: direção anotada (mono + pontos; `dotted-globe`,
  `cursor-grid`, `mono-code-field` do catálogo HorizonX) — ver `docs/horizonx.md`.
- **A2UI**: já é dependência do site (`@a2ui/react`) — mesma turma do
  "harness feel".

## Princípio que decide tudo (do AI UI Context Contract, HorizonX)
Fonte da verdade única → tokens visuais → contrato de componente → estados
completos → responsivo → a11y → anti-genérico → evidência de aceite.
Traduzido pro Axion: **nada entra de fora sem re-vestir com a identidade**
(ASCII/Kurage/mono/paleta Ctrl K). Componente genérico que "funciona em
qualquer site" é exatamente o que o Contract chama de falha de identidade.
