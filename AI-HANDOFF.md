# AI-HANDOFF — Axion (site Next.js / Liquid Glass)

> Para qualquer IA (Claude Code, Codex, Gemini, Mistral, GLM, Kimi...) que continue este trabalho.
> **Leia `CLAUDE.md` primeiro — ele vence este arquivo em qualquer conflito.** Este aqui só registra
> o que foi feito, o que NÃO foi verificado e o que sobrou.

## 1. Estado desta entrega (v1.0, sem bump de versão)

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
