#!/data/data/com.termux/files/usr/bin/bash
# ============================================================================
#  COLD.sh — shim de compatibilidade (v1.1.3).
#
#  O COLD.sh original foi incorporado ao start.sh (mesma mágica: strip do
#  <stdfloat>, build no TMPDIR, fallback ~/.axbuild). Continua funcionando:
#
#    bash COLD.sh --run      →  executa o start.sh normal
#    bash COLD.sh --app      →  APP ONLY (só API/SSE pro AxionApp)
#    bash COLD.sh --site     →  sobe com o site na porta 3000
#
#  Qualquer flag cai direto no start.sh.
# ============================================================================
DIR="$(cd "$(dirname "$0")" && pwd)"
printf "\033[36m▸\033[0m COLD.sh agora é start.sh (Axion V1.1.3) — repassando: %s\n" "$*"
exec bash "$DIR/start.sh" "$@"
