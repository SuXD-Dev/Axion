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
