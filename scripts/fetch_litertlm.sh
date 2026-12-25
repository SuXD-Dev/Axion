#!/usr/bin/env bash
# fetch_litertlm.sh — traz o runtime LiteRT-LM (liblitert-lm.so) para o Axion.
#
# O runtime é distribuído pela Google como:
#   · Linux (glibc 2.27+, x86_64 / aarch64): wheel pip "litert-lm-api" — o .so
#     vem DENTRO do wheel (litert_lm/liblitert-lm.so, ~78MB). É o caminho mais
#     simples e oficial; wheels assinados no PyPI.
#   · Android (Termux é bionic, wheel não serve): o repo google-ai-edge/LiteRT-LM
#     tem AAR prebuilt em runtime_release/artifacts/…  (Android arm64-v8a).
#     O AAR é um zip; o .so está em jni/arm64-v8a/.
#   · macOS: wheel litert-lm-api tem variante macos (deixado de fora por ora).
#
# Saída: axion-cpp/litert/liblitert-lm.so (gitignored) — o axiond faz dlopen
# nele quando o modelo termina em .litertlm / .task.
#
# GPU: a engine LiteRT usa GPU delegate quando disponível (settings backend
# "gpu"); sem GPU o CPU/XNNPACK cobre. Nenhuma ação extra aqui.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/axion-cpp/litert"
mkdir -p "$OUT"

have() { [ -f "$OUT/liblitert-lm.so" ] && [ "$(stat -c%s "$OUT/liblitert-lm.so" 2>/dev/null || echo 0)" -gt 1000000 ]; }

if have; then echo "✓ liblitert-lm.so já presente ($(stat -c%s "$OUT/liblitert-lm.so") bytes)"; exit 0; fi

# ---- Termux/Android (bionic): AAR prebuilt do repo da Google ----
if [ "$(uname -o 2>/dev/null)" = "Android" ] || [ -n "${TERMUX_VERSION:-}" ]; then
  AAR_URL="https://github.com/google-ai-edge/LiteRT-LM/raw/main/runtime_release/artifacts/litert_lm_aar_release.aar"
  TMP="$(mktemp -d)"
  echo "▸ baixando AAR do LiteRT-LM (Android arm64)..."
  curl -fsSL --retry 5 --retry-all-errors --retry-delay 3 -o "$TMP/litertlm.aar" "$AAR_URL"
  unzip -o -q "$TMP/litertlm.aar" "jni/arm64-v8a/*" -d "$TMP/aar"
  cp "$TMP/aar/jni/arm64-v8a/"*.so "$OUT/" 2>/dev/null || true
  ls "$OUT"
  have && { echo "✓ liblitert-lm.so instalado via AAR"; exit 0; }
  echo "✗ AAR não trouxe o .so — verifique a URL/estrutura"; exit 1
fi

# ---- Linux/otros: wheel pip da plataforma certa ----
ARCH="$(uname -m)"
case "$ARCH" in
  x86_64)  PLAT="manylinux_2_27_x86_64" ;;
  aarch64) PLAT="manylinux_2_27_aarch64" ;;
  *) echo "✗ arquitetura $ARCH sem wheel prebuilt — compile do fonte (docs/litert.md)"; exit 1 ;;
esac

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
echo "▸ baixando wheel litert-lm-api ($PLAT)..."
pip download litert-lm-api --no-deps --platform "$PLAT" --python-version 3.11 \
  --only-binary :all: -d "$TMP" >/dev/null 2>&1 \
  || pip3 download litert-lm-api --no-deps --platform "$PLAT" --python-version 3.11 \
       --only-binary :all: -d "$TMP" >/dev/null 2>&1
WHEEL="$(ls "$TMP"/*.whl | head -1)"
[ -n "$WHEEL" ] || { echo "✗ download do wheel falhou"; exit 1; }
unzip -o -q "$WHEEL" "litert_lm/liblitert-lm.so" -d "$TMP/x"
cp "$TMP/x/litert_lm/liblitert-lm.so" "$OUT/"
have && echo "✓ liblitert-lm.so instalado via wheel ($(stat -c%s "$OUT/liblitert-lm.so") bytes)" \
  || { echo "✗ .so não veio no wheel"; exit 1; }
