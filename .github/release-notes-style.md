# Como escrever as notas de release do Axion

Este guia é usado pela Action oficial `github/copilot-release-notes` para os
"Destaques" da GitHub Release (seção copiada para o corpo da release por
`scripts/release_body.sh`).

- Escreva em **português do Brasil**, tom direto e técnico, sem enrolação e sem emojis.
- Estruture em: um parágrafo curto de resumo do que esta versão entrega; depois as
  seções `### Novidades`, `### Correções` e, apenas se fizer sentido, `### Mudanças internas`.
- Uma linha por mudança relevante: o que mudou, em qual componente (**axiond**, site,
  AxionCode CLI, Axion for Windows, app Android) e por que importa para quem usa.
- Priorize o que afeta o dia a dia no celular (Termux): desempenho, RAM, build,
  stream, raciocínio, estabilidade. Detalhes internos de CI podem virar uma linha só.
- **Não invente recursos**: use apenas títulos, corpos e diffs dos PRs fornecidos.
  Se não houver PRs entre as duas refs, devolva texto vazio em vez de improvisar.
- Não repita instruções de instalação (o pipeline já monta essa seção) e não
  finalize com slogans — o changelog completo é adicionado automaticamente depois.
