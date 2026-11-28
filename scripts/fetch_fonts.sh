#!/bin/bash
# fetch_fonts.sh — baixa as fontes variáveis (subconjunto latin) do Google Fonts
# para axion-site/public/fonts. Todas são SIL OFL ( catálogo aberto do Google Fonts ).
#   Manrope (UI/corpo) · Geist (display/UI) · Geist Mono (código)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DL="$ROOT/research/fonts-src"
OUT="$ROOT/axion-site/public/fonts"
mkdir -p "$DL" "$OUT"
UA="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"

fetch() { # fetch "Family:wght@100..900" arquivo
  css="$(curl -fsSL -A "$UA" "https://fonts.googleapis.com/css2?family=$1&display=swap")"
  url="$(printf '%s\n' "$css" | sed -n '/\/\* latin \*\//,/^}/p' | grep -o 'https://[^)]*' | head -1)"
  [ -n "$url" ] || { echo "FONT_FAIL $2 (sem url latin)"; return 1; }
  curl -fsSL -o "$DL/$2" "$url"
  cp "$DL/$2" "$OUT/$2"
  printf 'FONT_OK %s %s bytes\n' "$2" "$(stat -c%s "$OUT/$2")"
}

fetch "Manrope:wght@200..800" Manrope.woff2
fetch "Geist:wght@100..900" Geist.woff2
fetch "Geist+Mono:wght@100..900" GeistMono.woff2
ls -la "$OUT" | awk 'NR>1{print "  " $NF, $5}'
