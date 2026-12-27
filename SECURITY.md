# Política de segurança

## Reportando uma vulnerabilidade

Use o **Security advisory privado** deste repositório (aba **Security →
Report a vulnerability**): o relatório fica confidencial até a correção
sair. Não abra issue pública com detalhes de exploit.

**Escopo de interesse:**

- `axiond` — binding de portas, autenticação de usuário, PTY do terminal
  web (`/term`), execução de comandos do modo agente (fluxo de aprovação)
- keystore local — leitura/escrita das chaves de API dos provedores
- Edição Portátil — permissões dos scripts `.cmd`/`.sh` e do `data/`
- Playground (GitHub Pages) — vazamento de credenciais no modo "sua chave"
  (a chave deve sair do navegador apenas para o endpoint que você escolher)

**Não é vulnerabilidade (abre issue/Q&A normal):** portas ocupadas, modelo
não carrega, erro de compilação, dúvidas de uso.

## Modelos de ameaça aceitos

Axion roda **local** e é feito para o dono do aparelho: quem tem acesso à
máquina já tem acesso aos dados. O que protegemos de verdade é a superfície
de rede — por isso o daemon escuta em loopback por padrão e o acesso do
agente a comandos passa por aprovação explícita. Relatos de shell escape
do agente **sem** aprovação do usuário são bem-vindos e tratados como
correção prioritária.
