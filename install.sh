#!/data/data/com.termux/files/usr/bin/bash
# ============================================================================
#  install.sh — Axion V1.0.1 "COLD EDITION" — prepara a COZINHA:
#
#  O start.sh já instala deps on-the-fly, mas ele faz ISSO no meio da subida.
#  Este script é o caminho "instala primeiro, usa depois":
#    · pacotes (clang, cmake, curl, git, libsqlite) via pkg OU apt (desktop)
#    · llama.cpp clonado NO PIN testado + libllama compilada (uma vez só)
#    · axiond.cpp compilado pro binário da SUA arquitetura (aarch64/x86_64)
#    · termux-wake-lock ligado (se existir) — Doze não congela o Termux
#
#  Depois disso a vida é:
#    bash start.sh        → sobe TUDO (site + app + CLI)
#    bash start.sh --app  → APP ONLY: só API/SSE pro AxionApp (sem web UI)
# ============================================================================
set -euo pipefail

B="\033[1m"; D="\033[2m"; G="\033[32m"; Y="\033[33m"; R="\033[31m"; N="\033[0m"
say()  { printf "${B}▸${N} %s\n" "$1"; }
ok()   { printf "  ${G}✓${N} %s\n" "$1"; }
warn() { printf "  ${Y}!${N} %s\n" "$1"; }
die()  { printf "  ${R}✗ %s${N}\n" "$1"; exit 1; }

SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

cat << 'BANNER'
     _    ____  __  __
    / \  |  _ \| \/  |     Axion V1.0.1 — install.sh
   / _ \ | | | | |\/| |     deps + llama.cpp + axiond, prontos pra o start.sh
  / ___ \| |_| | |  | |     bash install.sh uma vez · bash start.sh --app sempre
 /_/   \_\____/|_|  |_|     por A57 User ~ [suxd@sm-a576b]
BANNER

# ------------------------------- ambiente -----------------------------------
if [ -n "${TERMUX_VERSION:-}" ] || [ -d "/data/data/com.termux" ]; then
  IS_TERMUX=1
  say "ambiente: Termux (Android) — o Axion roda NO aparelho"
else
  IS_TERMUX=0
  warn "ambiente: desktop/PC — o axiond sobe como servidor da rede local"
fi

# ------------------------------- pacotes ------------------------------------
say "checando pacotes..."
need=""
for c in cmake curl git od; do command -v "$c" >/dev/null 2>&1 || need="$need $c"; done
CXX_BIN=""
for c in clang++ g++; do command -v "$c" >/dev/null 2>&1 && { CXX_BIN="$c"; break; }; done
[ -n "$CXX_BIN" ] || need="$need clang++"
if ! { [ -f "${PREFIX:-/nao-existe}/include/sqlite3.h" ] || [ -f /usr/include/sqlite3.h ] || [ -f /usr/local/include/sqlite3.h ]; }; then
  need="$need libsqlite"
fi
if [ -n "$need" ]; then
  say "instalando:$need"
  if [ "$IS_TERMUX" = "1" ]; then
    pkg install -y $need bash 2>/dev/null || die "pkg install falhou — instale manualmente:$need"
  else
    apt install -y ${need/libsqlite/libsqlite3-dev} || die "apt install falhou — instale manualmente:$need"
  fi
  for c in clang++ g++; do command -v "$c" >/dev/null 2>&1 && { CXX_BIN="$c"; break; }; done
else
  ok "pacotes já estavam prontos"
fi
[ -n "$CXX_BIN" ] || die "compilador C++17 não achado (clang++/g++)"

# ------------------------- build dir gravável ------------------------------
# Termux: /tmp é read-only; $HOME é o único lugar garantido.
BUILD_DIR=""
for d in "${TMPDIR:-/tmp}" "${PREFIX:+$PREFIX/tmp}" "$HOME/.axbuild"; do
  [ -n "$d" ] && [ -d "$d" ] && [ -w "$d" ] && { BUILD_DIR="$d/axbuild"; break; }
done
[ -n "$BUILD_DIR" ] || { mkdir -p "$HOME/.axbuild" && BUILD_DIR="$HOME/.axbuild/axbuild"; }
ok "build dir: $BUILD_DIR"

# ------------------------------- llama.cpp ----------------------------------
LLAMA_DIR="$SRC_DIR/llama.cpp"
if [ ! -f "$LLAMA_DIR/build/bin/libllama.so" ]; then
  say "llama.cpp: clonando no pin testado (9c003a9) e compilando libllama..."
  if [ ! -d "$LLAMA_DIR" ]; then
    git clone --depth 1 https://github.com/ggml-org/llama.cpp "$LLAMA_DIR" \
      || die "clone do llama.cpp falhou (sem internet?)"
    # GitHub SÓ aceita SHA COMPLETO em fetch de ref (o curto não resolve mais)
    git -C "$LLAMA_DIR" fetch --depth 1 origin 9c003a97ab34a69cc49243f9b02014038205ffae 2>/dev/null \
      && git -C "$LLAMA_DIR" checkout 9c003a97ab34a69cc49243f9b02014038205ffae 2>/dev/null \
      || warn "pin 9c003a9 falhou — seguindo no HEAD"
  fi
  cd "$LLAMA_DIR"
  cmake -B build -DCMAKE_BUILD_TYPE=Release -DGGML_CPU_ALL_VARIANTS=OFF \
        -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_SERVER=OFF \
    || die "cmake do llama.cpp falhou"
  cmake --build build -j"$(nproc)" --target llama || die "build da libllama falhou"
  cd "$SRC_DIR"
  ok "libllama pronta"
else
  ok "llama.cpp já compilado"
fi

# ------------------------------- axiond -------------------------------------
arch_ok=0
if [ -x "$SRC_DIR/axion-cpp/axiond" ]; then
  elf_machine=$(od -An -tx1 -j18 -N2 "$SRC_DIR/axion-cpp/axiond" 2>/dev/null | tr -d ' \n')
  case "$(uname -m)" in
    aarch64|armv8*) want="b700" ;;
    x86_64)         want="3e00" ;;
    *)              want="??" ;;
  esac
  [ "$elf_machine" = "$want" ] && arch_ok=1
fi
if [ "$arch_ok" = "1" ] && [ ! "$SRC_DIR/axion-cpp/axiond.cpp" -nt "$SRC_DIR/axion-cpp/axiond" ]; then
  ok "axiond já compilado pra $(uname -m) (fonte não mudou desde o último build)"
else
  say "compilando o axiond (C++17, $(uname -m))..."
  rm -rf "$BUILD_DIR"
  mkdir -p "$BUILD_DIR/deps/nlohmann"
  cp "$SRC_DIR/axion-cpp/axiond.cpp" "$BUILD_DIR/"
  # <stdfloat> é C++23 que a libc++ do Termux não tem (nem é usado) — some da CÓPIA
  sed -i '/#include[[:space:]]*<stdfloat>/d' "$BUILD_DIR/axiond.cpp" 2>/dev/null || true
  cp "$SRC_DIR/axion-cpp/deps/nlohmann/json.hpp" "$BUILD_DIR/deps/nlohmann/" 2>/dev/null || true
  if [ ! -s "$BUILD_DIR/deps/nlohmann/json.hpp" ]; then
    curl -fsSL -o "$BUILD_DIR/deps/nlohmann/json.hpp" \
      https://github.com/nlohmann/json/releases/download/v3.11.3/json.hpp \
      || die "sem internet e sem deps/nlohmann/json.hpp no pacote"
  fi
  # headers do LiteRT-LM (vendados em axion-cpp/litert/) — a CÓPIA de build
  # precisa deles pro #include "litert/engine.h" resolver (bug v1.2/v1.3:
  # 'litert/engine.h' not found). Sem headers: compila SEM LiteRT (só .gguf)
  LITERT_FLAGS=""
  if [ -f "$SRC_DIR/axion-cpp/litert/engine.h" ]; then
    mkdir -p "$BUILD_DIR/litert"
    cp "$SRC_DIR/axion-cpp/litert/"*.h "$BUILD_DIR/litert/"
    ok "headers LiteRT presentes (.litertlm/.task na ativa)"
  else
    LITERT_FLAGS="-DAXION_LITERT_DYNAMIC=0"
    warn "sem headers LiteRT no pacote — axiond só .gguf (git pull p/ .litertlm)"
  fi
  LINK_LIBS="-lsqlite3"
  for l in pthread dl util; do
    if echo 'int main(){return 0;}' | "$CXX_BIN" -x c++ - -l"$l" -o /dev/null 2>/dev/null; then
      LINK_LIBS="$LINK_LIBS -l$l"
    fi
  done
  "$CXX_BIN" -std=c++17 -O2 -o "$BUILD_DIR/axiond" "$BUILD_DIR/axiond.cpp" \
    -I"$BUILD_DIR" -I"$BUILD_DIR/deps" -I"$LLAMA_DIR/include" -I"$LLAMA_DIR/ggml/include" \
    $LITERT_FLAGS \
    "$LLAMA_DIR/build/bin/libllama.so" "$LLAMA_DIR/build/bin/libggml.so" \
    "$LLAMA_DIR/build/bin/libggml-base.so" "$LLAMA_DIR/build/bin/libggml-cpu.so" \
    $LINK_LIBS \
    || die "compile do axiond falhou (log acima)"
  cp "$BUILD_DIR/axiond" "$SRC_DIR/axion-cpp/axiond"
  ok "axiond compilado (C++ puro, $(uname -m))"
fi

# ------------------------------- wake-lock ----------------------------------
if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock >/dev/null 2>&1 && ok "wake-lock ativo (Doze/phantom-killer não congelam o Termux)"
else
  warn "termux-wake-lock indisponível — instale com: pkg install termux-api"
fi

# ------------------------------- próximo passo -------------------------------
printf "\n${B}cozinha pronta.${N} Agora é escolher o modo:${N}\n"
printf "  ${G}bash start.sh${N}        → completo: site web + /term + app + CLI\n"
printf "  ${G}bash start.sh --app${N}  → ${B}APP ONLY${N}: só API/SSE pro AxionApp, sem web UI\n"
printf "  ${D}(modelo GGUF e site baixam sozinhos no 1º start.sh, se faltarem)${N}\n\n"
