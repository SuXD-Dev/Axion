# promo/ — divulgação do Axion

Material oficial de divulgação. Tudo editável — os assets não são caixa-preta.

## `axion-tiktok/` — vídeo de 30s (composição Hyperframes)

O vídeo promocional (1080×1920, 30 fps, 5 cenas: gancho → Termux →
Playground → Edição Portátil → CTA) é uma **composição HTML + GSAP**
feita com o [Hyperframes](https://hyperframes.heygen.com) — o MP4 final
não está no git (binário); o código da composição sim.

### Re-renderizar

```bash
# 1. CLI do Hyperframes (Node >= 22.19 + FFmpeg no PATH)
npx hyperframes init meu-video            # scaffold novo
cp promo/axion-tiktok/index.html meu-video/
cp -r promo/axion-tiktok/assets meu-video/

# 2. conferir + pré-visualizar + renderar
cd meu-video
npx hyperframes check
npx hyperframes snapshot --at 0,2,8,15,22,29   # frames pra olhar
npx hyperframes render --quality delivery -o axion.mp4
```

O render baixa um chrome-headless-shell na primeira vez e usa o FFmpeg do
sistema (~1m45s num notebook médio). A composição é 100% determinística:
sem `Date.now()`, sem `Math.random()`, sem fetch de rede — o GSAP está
vendido em `assets/gsap.min.js` (licença GSAP Standard, GreenSock).

### Editar

Tudo no `index.html`: tempos em `data-start`/`data-duration` nos elementos
`.clip`, animação na timeline GSAP pausada (`window.__timelines`), textos
de legendas direto no HTML. Padrões da plataforma: 1080×1920, textos
essenciais acima de y≈1300 e dentro de x≈110–970 (safe zones do TikTok —
o `npx hyperframes check` valida isso).

## `card.png` — thumbnail 1080×1920

Card estático pra capa/stories (tema Kurage + átomo). Gerado por PIL:
script fonte em uso interno, paleta igual ao site (`--a2ui-*`/Kurage blue).

## Linha editorial

- Gancho: "IA rodando no SEU celular, sem nuvem" — o diferencial é local-first.
- CTA: Playground no navegador (sem instalar) + zip portátil (2 cliques).
- Legendas prontas:

> Sua IA pessoal rodando NO SEU CELULAR, sem nuvem e sem assinatura.
> C++17 + llama.cpp num único binário — roda no Termux, no Windows
> (agora PORTÁTIL: extrair e rodar!) e no Linux. Testa pelo navegador,
> sem instalar nada → suxd-dev.github.io/Axion/playground/
