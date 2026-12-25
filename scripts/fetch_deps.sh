#!/usr/bin/env bash
# fetch_deps.sh — dependências pesadas que NÃO vão no repo:
#   · xterm.js + xterm.css 5.5.0 (o /term usa)
# nlohmann/json.hpp agora é COMMITADO (a rede do CI corrompeu o download uma
# vez; single-header MIT de ~920KB — vale o commit).
set -e
cd "$(dirname "$0")/.."

# json.hpp válido (commitado)? senão baixa e valida
if [ ! -s axion-cpp/deps/nlohmann/json.hpp ] || ! head -c 200 axion-cpp/deps/nlohmann/json.hpp | grep -q "json"; then
  mkdir -p axion-cpp/deps/nlohmann
  curl -fsSL --retry 5 --retry-all-errors -o axion-cpp/deps/nlohmann/json.tmp \
    "https://raw.githubusercontent.com/nlohmann/json/v3.11.3/single_include/nlohmann/json.hpp"
  [ "$(stat -c%s axion-cpp/deps/nlohmann/json.tmp)" -gt 500000 ] || { echo "✗ json.hpp veio quebrado"; exit 1; }
  mv axion-cpp/deps/nlohmann/json.tmp axion-cpp/deps/nlohmann/json.hpp
fi

echo "→ xterm.js + xterm.css (@xterm/xterm 5.5.0)"
mkdir -p axion-site/public/term
for f in xterm.js xterm.css; do
  if [ ! -s "axion-site/public/term/$f" ]; then
    curl -fsSL --retry 5 --retry-all-errors -o "axion-site/public/term/$f.tmp" \
      "https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/$f"
    [ "$(stat -c%s "axion-site/public/term/$f.tmp")" -gt 1000 ] || { echo "✗ $f veio quebrado"; exit 1; }
    mv "axion-site/public/term/$f.tmp" "axion-site/public/term/$f"
  fi
done
echo "✓ deps prontas — fontes: bash scripts/fetch_fonts.sh"
