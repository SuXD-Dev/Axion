# HorizonX — material de referência (pesquisa 2026-12-26)

## Kurage Dashboard (o visual que o usuário escolheu)
- Inspirou o KurageField do site v1.3.0 (commit b18e716) — refeito do zero,
  sem código copiado. Spec visual do original (análise da galeria pública)
  fica fora do repo, em `~/my-project/work/kurage-cover-analysis.json`.
- "kurage" (くらげ) = água-viva. As medusas do dashboard têm pulso de nado
  (contração → sobe → deriva) — o KurageField reproduz esse ciclo.

## Repos
- **Mdx2025/horizonx-drops** → `work/horizonx-drops/` — registry shadcn público
  (MIT-style "HorizonX Drops License 1.0"): plasma-orb, ember-sun,
  ember-eclipse, opal-loop, elastic-mesh. Só 5 drops; o site tem 402.
- **horizonx-so/ai-ui-context-contract** → `work/ai-ui-context-contract/` —
  checklist de 24 pontos (autor: Marcelo Cedeno, HorizonX) p/ briefings de UI
  com agentes de código (Figma/React/Tailwind/Cursor/Lovable/v0). Educacional.
  Útil como gabarito de PR review de UI: fonte da verdade, tokens visuais,
  contrato de componente, estados completos, responsivo, a11y, anti-genérico,
  evidência de aceite.

## Registry público (o que FUNCIONA no shadcn CLI)
- `npx shadcn@latest add https://horizonx.so/r/<slug>.json` — confirmado 200:
  plasma-orb. 404 p/ os demais slugs testados (kurage*, dots, glow-grid,
  points-scatter-dof…) → o resto do catálogo é só na plataforma paga.
- Tool pages: `https://horizonx.so/tools/<slug>` (49 listadas na /tools).

## "Dots" (o usuário citou p/ OpenCode Look futuro)
Não é um drop: é uma família de loaders/pontos no catálogo de 402
(escrape de `horizonx.so/tools/points-scatter-dof` — 402 `<option>`s):
- Loaders: pulse-dots, bounce-dots, liquid-dots, fade-dots, grid-dots,
  magnetic-dots, trailing-dots, crowd-dot-loader, dots-ring, drop-dot…
- Cenas de pontos (OpenCode Look = pontos + tipografia mono + cursor):
  **dotted-globe**, **cursor-grid**, **pointer-particles**, glow-grid,
  particle-galaxy, points-scatter-dof (tool page existe), particle-sphere.
- Loaders do jeito OpenCode: loader-spring-dot-matrix, pixel-rain,
  pixel-drift, pixel-scan, mono-code-field, glass-keys.
- Quando for fazer o OpenCode Look no AxionCode CLI: o caminho é tipografia
  mono (JetBrains/ Berkeley já no seletor v1.2) + uma dessas cenas de pontos
  como fundo do terminal web (/term). Sem código copiado — só o feel.

## Decisão Kurage vs Plasma Orb (usuário: "usa o que combina com o Axion")
Escolhido: **Kurage Dashboard** como direção visual do SITE (feito, v1.3.0) —
combina porque o Axion já é um "harness" de chat AI (composer de vidro,
paleta escura, modo Work) e água-viva em ASCII casa com o DNA ASCII do Axion
(AsciiAtom, AsciiWaves, CodeLog). Plasma Orb fica como referência futura p/
um estado de "pensando" mais orgânico (idle/listening/thinking/speaking) se
o usuário pedir — a engine WebGL2 dele está salva em work/plasma-orb/.
