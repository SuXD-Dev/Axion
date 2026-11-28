#!/usr/bin/env bash
# fetch_deps.sh — baixa as dependências vendored que não vão no repo (pesadas):
#   · nlohmann/json.hpp (single header, ~920KB)
#   · xterm.js + xterm.css 5.5.0 (o /term usa)
# Roda na raiz do repo. As fontes .woff2 vêm do scripts/fetch_fonts.sh.
set -e
cd "$(dirname "$0")/.."

echo "→ nlohmann/json.hpp"
mkdir -p axion-cpp/deps/nlohmann
curl -sL -o axion-cpp/deps/nlohmann/json.hpp \
  "https://raw.githubusercontent.com/nlohmann/json/v3.11.3/single_include/nlohmann/json.hpp"

echo "→ xterm.js + xterm.css (@xterm/xterm 5.5.0)"
mkdir -p axion-site/public/term
curl -sL -o axion-site/public/term/xterm.js  "https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.js"
curl -sL -o axion-site/public/term/xterm.css "https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.css"

echo "✓ deps prontas — fontes: bash scripts/fetch_fonts.sh"
