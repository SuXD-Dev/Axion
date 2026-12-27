#!/usr/bin/env bash
# ============================================================================
#  Axion PORTÁVEL — Linux / Termux / macOS: roda de qualquer pasta, sem
#  instalar e sem tocar no home. Tudo fica DENTRO desta pasta: dados em
#  ./data, site em ./site, libs em ./lib. Muda de máquina? A pasta vai junto.
#
#  Uso: bash axion-portable.sh [start|stop|status|log|user|open] [args]
#  No tar.gz da Release o axiond já vem na raiz — só rodar.
# ============================================================================
set -eu

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AXD="$DIR/data"
LOG="$AXD/axiond.log"
PIDF="$AXD/axiond.pid"
PORT="${AXION_PORT:-3001}"
BASE="http://127.0.0.1:$PORT"

mkdir -p "$AXD"

# ---- binário: na raiz do tar.gz, ou no repo (src/) ----
BIN="$DIR/axiond"
if [ ! -x "$BIN" ]; then
  for c in "$DIR/src/axion-cpp/axiond" "$DIR/axion-cpp/axiond"; do
    [ -x "$c" ] && BIN="$c" && break
  done
fi
if [ ! -x "$BIN" ]; then
  echo "  [!] axiond não achado nesta pasta."
  echo "      Use o tar.gz da Release: github.com/SuXD-Dev/Axion/releases/latest"
  echo "      (ou compile: bash src/start.sh)"
  exit 1
fi

# ---- ambiente 100% na pasta ----
export AXION_DIR="$AXD"
export AXION_PORTS="$PORT"
export AXION_GATEWAY="1"                      # sem GGUF local: provedores (curl)
[ -d "$DIR/site" ] && export AXION_SITE="$DIR/site"
if [ -d "$DIR/lib" ]; then
  export LD_LIBRARY_PATH="$DIR/lib:$DIR/src/lib:${LD_LIBRARY_PATH:-}"
fi

health() { curl -s -m 3 "$BASE/api/health" >/dev/null 2>&1; }

first_run() {  # sem users.json → usuário "axion" com senha gerada em data/credenciais.txt
  [ -f "$AXD/users.json" ] && return 0
  PASS="$(head -c 64 /dev/urandom | tr -dc 'a-zA-Z0-9' | head -c 8)"
  AXION_PASS="$PASS" "$BIN" --axion-dir "$AXD" --add-user axion
  printf 'usuário: axion\nsenha : %s\nsite  : %s\n' "$PASS" "$BASE" > "$AXD/credenciais.txt"
  echo "  [OK] usuário 'axion' criado — senha em data/credenciais.txt"
}

open_browser() {
  ( xdg-open "$BASE" >/dev/null 2>&1 || termux-open-url "$BASE" >/dev/null 2>&1 || open "$BASE" >/dev/null 2>&1 ) || true
}

case "${1:-start}" in
  start)
    if health; then
      echo "  [OK] Axion já está no ar em $BASE"; open_browser; exit 0
    fi
    first_run
    echo "  ... subindo o axiond (portátil — dados em data/)"
    ( setsid nohup "$BIN" > "$LOG" 2>&1 < /dev/null & ) || ( nohup "$BIN" > "$LOG" 2>&1 < /dev/null & )
    for i in $(seq 1 30); do
      sleep 1
      if health; then
        echo "  [OK] Axion no ar em $BASE — dados em data/"
        [ -f "$AXD/credenciais.txt" ] && echo "       login: $(grep usuário "$AXD/credenciais.txt" | cut -d' ' -f3) · senha em data/credenciais.txt"
        open_browser
        exit 0
      fi
      printf '.'
    done
    echo
    echo "  [!] não respondeu — veja o log: bash axion-portable.sh log"
    tail -n 10 "$LOG" 2>/dev/null || true
    exit 1
    ;;
  stop)
    if [ -f "$PIDF" ]; then kill "$(cat "$PIDF")" 2>/dev/null || true; rm -f "$PIDF"; fi
    pkill -f 'axiond --port' 2>/dev/null || pkill -x axiond 2>/dev/null || true
    echo "  [OK] parado"
    ;;
  status)
    if health; then echo "  [OK] online em $BASE (dados em data/)"; else echo "  [!] offline"; exit 1; fi
    ;;
  log)
    [ -f "$LOG" ] && tail -n 80 "$LOG" || { echo "  sem log ainda — data/axiond.log nasce no start"; exit 0; }
    ;;
  user)
    shift; NAME="${1:-}"
    [ -n "$NAME" ] || { echo "  use: bash axion-portable.sh user <nome>"; exit 1; }
    "$BIN" --axion-dir "$AXD" --add-user "$NAME"
    ;;
  open)
    health || exit 1; open_browser
    ;;
  *)
    echo "  uso: bash axion-portable.sh [start|stop|status|log|user|open]"
    ;;
esac
