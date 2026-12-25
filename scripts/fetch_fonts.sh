#!/bin/bash
# fetch_fonts.sh — baixa as fontes variáveis (subconjunto latin) do Google Fonts
# para axion-site/public/fonts. Todas são SIL OFL (catálogo aberto do Google Fonts).
#   Manrope (UI/corpo) · Geist (display/UI) · Geist Mono (código)
# v1.1.4 — Material Symbols Rounded SUBCONJUNTO (só os ~50 ícones usados pelo
# site, via icon_names= do Google Fonts API): dezenas de KB em vez de MB, e a
# fonte agora é COMMITADA no repo (o clone git precisa dela — era o bug dos
# ícones em texto puro). As 7 famílias do globals.css ficam cobertas.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DL="$ROOT/research/fonts-src"
OUT="$ROOT/axion-site/public/fonts"
mkdir -p "$DL" "$OUT"
UA="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"

fetch() { # fetch "Family:wght@100..900" arquivo
  css="$(curl -fsSL --retry 5 --retry-delay 3 --retry-all-errors -A "$UA" "https://fonts.googleapis.com/css2?family=$1&display=swap")"
  url="$(printf '%s\n' "$css" | sed -n '/\/\* latin \*\//,/^}/p' | grep -o 'https://[^)]*' | head -1)"
  [ -n "$url" ] || { echo "FONT_FAIL $2 (sem url latin)"; return 1; }
  curl -fsSL --retry 5 --retry-delay 3 --retry-all-errors -o "$DL/$2" "$url"
  cp "$DL/$2" "$OUT/$2"
  printf 'FONT_OK %s %s bytes\n' "$2" "$(stat -c%s "$OUT/$2")"
}

# Material Symbols Rounded — SUBCONJUNTO com icon_names= (só os ícones que o
# site usa; fallback para a fonte cheia se a API recusar o subsetting)
fetch "Outfit:wght@100..900" Outfit.woff2
fetch "Plus+Jakarta+Sans:wght@200..800" PlusJakartaSans.woff2
fetch "DM+Sans:wght@100..1000" DMSans.woff2
fetch "Work+Sans:wght@100..900" WorkSans.woff2
fetch "Rubik:wght@300..900" Rubik.woff2
fetch "Nunito:wght@200..1000" Nunito.woff2
fetch "IBM+Plex+Sans:wght@100..700" IBMPlexSans.woff2
fetch "Archivo:wght@100..900" Archivo.woff2
fetch_msr() {
  NAMES="add,add_comment,blur_on,brightness_auto,casino,chat_bubble,check,check_circle,close,cloud_upload,computer,content_copy,dark_mode,delete,download,file_upload,functions,history_edu,hub,image,key,keyboard,light_mode,logout,menu,mood,mouse,network_check,open_in_new,palette,pointer,power_off,psychology,psychology_alt,restart_alt,route,science,search,send,sentiment_very_satisfied,settings,shield,smart_toy,speed,star,stop_circle,swap_horiz,sync,terminal,travel_explore,tune,wallpaper"
  css="$(curl -fsSL --retry 5 --retry-delay 3 --retry-all-errors -A "$UA" "https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&icon_names=$NAMES&display=block")" \
    || css="$(curl -fsSL --retry 5 --retry-delay 3 --retry-all-errors -A "$UA" "https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block")"
  url="$(printf '%s\n' "$css" | grep -o 'https://[^)]*\.woff2' | head -1)"
  [ -n "$url" ] || { echo "FONT_FAIL MaterialSymbolsRounded (sem url woff2)"; return 1; }
  curl -fsSL --retry 5 --retry-delay 3 --retry-all-errors -o "$OUT/MaterialSymbolsRounded.woff2" "$url"
  printf 'FONT_OK MaterialSymbolsRounded(subset) %s bytes\n' "$(stat -c%s "$OUT/MaterialSymbolsRounded.woff2")"
}

fetch "Manrope:wght@200..800" Manrope.woff2
fetch "Geist:wght@100..900" Geist.woff2
fetch "Geist+Mono:wght@100..900" GeistMono.woff2
fetch "Inter:wght@100..900" Inter.woff2
fetch "Space+Grotesk:wght@300..700" SpaceGrotesk.woff2
fetch "Sora:wght@100..800" Sora.woff2
fetch "JetBrains+Mono:wght@100..800" JetBrainsMono.woff2
fetch_msr
ls -la "$OUT" | awk 'NR>1{print "  " $NF, $5}'
