#!/usr/bin/env bash
# ============================================================================
#  scripts/release_body.sh — monta o README (corpo) da GitHub Release do Axion.
#
#  Chamado pelo job "publish" do .github/workflows/release.yml:
#    TAG=v1.1.2 PREV=v1.1.1 COPILOT_NOTES="..." \
#      bash scripts/release_body.sh > release-body.md
#
#  · TAG            (obrigatório)  tag da release (ex.: v1.1.2)
#  · PREV           (opcional)     tag anterior, para o changelog comparado
#  · COPILOT_NOTES  (opcional)     notas escritas pela Action oficial
#                                 github/copilot-release-notes (IA do GitHub)
#
#  Sem COPILOT_NOTES o changelog sai dos commits entre PREV e TAG, agrupados
#  por prefixo conventional-commit (feat:/fix:/docs:/…). A release nunca
#  quebra por causa das notas.
# ============================================================================
set -euo pipefail

TAG="${TAG:?release_body.sh: falta \$TAG}"
PREV="${PREV:-}"
RANGE_T=""

# ---- commits entre as tags (ou os 40 mais recentes, na primeira release) ----
if [ -n "$PREV" ] && git rev-parse -q --verify "refs/tags/$PREV" >/dev/null 2>&1; then
  if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null 2>&1; then
    LOG="$(git log --pretty=format:'%s' "$PREV..$TAG")"
  else
    LOG="$(git log --pretty=format:'%s' "$PREV..HEAD")"
  fi
  RANGE_T=" (desde a $PREV)"
else
  LOG="$(git log -n 40 --pretty=format:'%s')"
fi

# ---- agrupa por prefixo conventional-commit ----
pick() {  # pick <prefixo>  →  "- subject" por linha
  printf '%s\n' "$LOG" | grep -Ei "^$1(\([^)]*\))?!?:" \
                   | sed -E "s/^$1(\([^)]*\))?!?:[[:space:]]*/- /I" || true
}
FEATS="$(pick feat)"
FIXES="$(pick fix)"
DOCS="$(pick docs)"
HOUSE="$(printf '%s\n' "$LOG" \
        | grep -Ei '^(chore|refactor|perf|test|style|ci|build|revert)(\([^)]*\))?!?:' \
        | sed -E 's/^[[:alnum:]]+(\([^)]*\))?!?:[[:space:]]*/- /I' || true)"
OTHER="$(printf '%s\n' "$LOG" \
        | grep -Ev '^(feat|fix|docs|chore|refactor|perf|test|style|ci|build|revert)(\([^)]*\))?!?:' \
        | grep -Ev '^(Merge |Revert )' \
        | grep -v '^[[:space:]]*$' \
        | sed -E 's/^/- /' || true)"

section() {  # section <título> <conteúdo>
  [ -n "${2:-}" ] || return 0
  printf '### %s\n%s\n\n' "$1" "$2"
}

# ---- cabeçalho + instalação ----
cat <<MD
# Axion ${TAG}

**Sua IA pessoal rodando no seu próprio celular.** Um binário C++17 (\`axiond\`)
com llama.cpp servindo site Next.js e API no mesmo origin — Android via Termux,
app nativo do Windows e AxionCode CLI.

## Instalação

**Android (Termux)** — baixe o \`Axion-latest.zip\` desta release:

\`\`\`bash
pkg install -y git unzip
curl -fsSL -o Axion.zip \\
  https://github.com/SuXD-Dev/Axion/releases/latest/download/Axion-latest.zip
unzip Axion.zip && cd Axion
bash start.sh                     # deps + build + modelo + site + sobe tudo
bash start.sh --add-user SEU-NOME # cria seu acesso (senha pedida no terminal)
\`\`\`

**Windows** — o jeito mais fácil é o **PORTÁTIL** (extrair e rodar, dados em `.\data`,
pendrive-friendly); os installers ficam pra quem prefere app gravado (Tauri 2, Mica/Acrylic, tray):

| Asset da release | Para quê |
| --- | --- |
| \`Axion-${TAG}-portable-win64.zip\` | **Edição portátil** — extrair → dois cliques em \`Axion-Portable.cmd\`. axiond.exe + TODAS as DLLs + runtime VC + site: a máquina não precisa de nada |
| \`Axion-${TAG}-win64-*x64-setup.exe\` | Windows 64 bits (installer NSIS) |
| \`Axion-${TAG}-win32-*x86-setup.exe\` | Windows 32 bits (installer NSIS) |
| \`Axion-${TAG}-*.msi\` | os mesmos installers em formato MSI (win64 e win32) |

Guia completo do portátil: [portable/PORTABLE.md](https://github.com/SuXD-Dev/Axion/blob/main/portable/PORTABLE.md).

**Linux (ARM64 e x86_64)** — tar.gz portátil: axiond + libllama + liblitert-lm + **site pré-compilado** + launcher (não compila nada, nada no home):

\`\`\`bash
curl -fsSL -o axion.tar.gz \\
  https://github.com/SuXD-Dev/Axion/releases/latest/download/Axion-latest-linux-x86_64.tar.gz
# (ARM64: troque x86_64 por aarch64)
mkdir axion && tar xzf axion.tar.gz -C axion && cd Axion-linux
bash axion-portable.sh             # sobe com dados em ./data e abre o navegador
\`\`\`

Ou do fonte (qualquer distro): \`git clone … && bash start.sh\` — o script detecta apt/dnf/pacman/apk.

**Modelos (novo)** — na UI: **Ajustes → Modelos** tem catálogo com download direto (barra de
progresso) e troca com um toque. Destaque pra \`gemma-4-E2B-it.litertlm\`: roda no **LiteRT-LM
da Google com GPU** — muito mais rápido que o GGUF no mesmo aparelho.

Guia completo (WSL2, CLI, API): [README do repo](https://github.com/SuXD-Dev/Axion#readme).

MD

# ---- destaques: Copilot quando configurado; senão, os commits ----
REST="$DOCS$HOUSE$OTHER"     # o que fica fora dos destaques

if [ -n "${COPILOT_NOTES:-}" ]; then
  printf '## Destaques (escritos pelo GitHub Copilot)\n\n%s\n\n' "$COPILOT_NOTES"
  if [ -n "$FEATS$FIXES$REST" ]; then
    printf '## Mudanças completas%s\n\n' "$RANGE_T"
    section "Novidades" "$FEATS"
    section "Correções" "$FIXES"
    section "Documentação" "$DOCS"
    section "Manutenção e CI" "$HOUSE"
    section "Outros commits" "$OTHER"
  fi
else
  if [ -n "$FEATS$FIXES" ]; then
    printf '## Destaques%s\n\n' "$RANGE_T"
    section "Novidades" "$FEATS"
    section "Correções" "$FIXES"
  fi
  if [ -n "$REST" ]; then
    printf '## Também mudou%s\n\n' "$RANGE_T"
    section "Documentação" "$DOCS"
    section "Manutenção e CI" "$HOUSE"
    section "Outros commits" "$OTHER"
  fi
fi

if [ -z "$FEATS$FIXES$DOCS$HOUSE$OTHER" ]; then
  printf -- '- (nenhuma mudança registrada por commit nesta faixa)\n\n'
fi
if [ -n "$PREV" ]; then
  printf '**Changelog completo**: https://github.com/SuXD-Dev/Axion/compare/%s...%s\n' "$PREV" "$TAG"
fi
