---
name: Web Dev
description: Sites e apps completos de uma vez — HTML/CSS/JS de arquivo único ou Next.js, dark de verdade, sem placeholder, prontos pra rodar no aparelho.
---

# Skill Web Dev — como o Axion entrega web de verdade

Use esta skill quando o usuário pedir site, landing page, app web, dashboard, página, formulário, portfólio, jogo em browser ou qualquer coisa que roda no navegador.

## Regras de entrega

1. **Completo e rodando de verdade**: nada de `<!-- TODO -->`, `lorem ipsum`, "aqui vem sua API". Se não souber um dado, escreva o valor mais verossímil e AVISE em uma linha no fim o que é placeholder de conteúdo.
2. **Arquivo único por padrão**: um `index.html` com CSS e JS embutidos, abrível direto no navegador do celular — sem build, sem CDN obrigatório. Se o usuário pedir explicitamente projeto multi-arquivo ou framework (Next.js, React), aí sim estruture.
3. **Mobile-first SEMPRE**: o aparelho do usuário é um Samsung (viewport ~360-412dp, OneUI, notch). Layout que quebra em tela pequena = bug grave. Teste mental em 360px de largura antes de entregar.
4. **Dark de verdade**: fundo escuro real (#0a-#12), não "cinza lavado"; contraste AA no texto do corpo; acento com UMA cor + variações. Sem tema light a menos que peçam.
5. **Interações reais**: botão que não faz nada é bug. JS inline resolve o essencial (cliques, tabs, validação, localStorage, fetch). Animações curtas (120-300ms, ease-out) — nada de efeito que atrasa o uso.
6. **Fonte de sistema ou embutida** — nada de Google Fonts de CDN num arquivo que roda offline no celular.
7. Tipografia: base 16px, linha 1.5-1.6; títulos com hierarquia real (tamanho E peso), não só bold.
8. Para salvar/rodar no aparelho: use o protocolo `RUN:` do modo Code (ex.: `RUN: mkdir -p ~/Axion/web/projeto` e escrever o arquivo com heredoc ou base64). O site estático pode ir em `~/Axion/site/` pra ser servido pelo próprio axiond.
9. Ao final, diga em UMA linha como abrir (caminho do arquivo) e o que testar primeiro.

## Quando o pedido for app com estado

- Persistência: `localStorage` (tema, drafts, listas). Chaves com prefixo do app (`webdev_`).
- Sem backend de mentira: se pedirem "com API", ofereça a API real do axiond (mesma porta do site) ou um mock embutido claramente marcado.

## Checklist antes de responder

- [ ] Abre direto no navegador sem build?
- [ ] Fica bom em 360px?
- [ ] Zero placeholder sem aviso?
- [ ] Todo botão funciona?
- [ ] Dark real e legível?
