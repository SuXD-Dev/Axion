#!/usr/bin/env bash
# ============================================================================
#  start.sh — Axion V1.2.1 "COLD EDITION" — o script que faz TUDO
#
#  V1.2.0 (LiteRT-LM como engine raiz + Linux de verdade):
#         · modelos .litertlm (Gemma 4 E2B!) no LiteRT-LM da Google com GPU —
#           dlopen, sem .so o llama.cpp segue; download de modelo DIRETO na UI
#           (Ajustes → Modelos, /api/models, barra de progresso)
#         · start.sh portável: env bash + pkg/apt/dnf/pacman/apk — Linux
#           ARM64 e x86_64 nativos (tar.gz na Release com axiond pré-compilado)
#         · átomo do fundo v2: só partículas + RAIO no clique (onda de choque)
#           e mais forte no modo Work; 13 fontes no seletor (8 famílias novas)
#  (antes: COLD.sh — mesmo script, nome novo; o COLD continua sendo a EDIÇÃO)
#
#  V1.1.3 (hotfix do install no próprio ~/Axion):
#         · FIX "cp: cannot stat ~/Axion/axion-code": clonando o repo DIRETO
#           em ~/Axion (fonte == destino), o rm antes do cp apagava a fonte e
#           o script morria no meio do install — agora só copia se diferente
#         · clone git sem axion-site/out/: builda o site do fonte sozinho
#           (npm install + next build) em vez de morrer na mensagem
#         · .gitignore cobre models/, site/, llama.cpp/ e *.gguf (repo == ~/Axion)
#
#  V1.1.2 (pipeline de Release com notas do Copilot):
#         · tag v* no GitHub → Actions publica ZIP Termux + installers Windows
#           com README da release (instalação, destaques e changelog)
#         · destaques escritos pelo GitHub Copilot quando o secret
#           COPILOT_GITHUB_TOKEN existir; sem ele, changelog dos commits
#         · axiond ganha --version; versões coerentes (banner, /api/health, tag)
#
#  V1.0.1 (stream que não cai mais + modo APP ONLY):
#         · axiond 1.0.1: heartbeat SSE, Connection: close honesto, FIN gracioso,
#           try/catch em todo turno (exceção matava o DAEMON INTEIRO), TCP keepalive
#         · bash start.sh --app → APP ONLY: NÃO abre a versão web — soba SÓ a
#           API/SSE pro AxionApp (sem --site, menos RAM, menos superfície)
#         · termux-wake-lock quando existir: Doze/phantom-killer não congela
#           mais o Termux no meio da resposta (era a causa invisível do erro)
#
#  V1.0: CURSORES CUSTOM + SYNC DE VERDADE + /welcome + /term arrumado:
#         · Cursor custom: presets SVG (átomo, neon, mira…), envia PNG/JPEG/
#           WEBP/SVG/.ico/.cur/.ani (~/Axion/cursors, serve com ?key=), tamanho
#           e ponto quente na mão — Ajustes → Cursor
#         · SYNC por dispositivo: tema, wallpaper escolhido, cursor, persona,
#           gen prefs e NoThinking agora morrem em ~/Axion/prefs.json e viajam
#           por GET/PUT /api/prefs — logou no mesmo usuário, MESMO estado em
#           QUALQUER device (o reclamão da sync foi atendido)
#         · /welcome: página pública SEM login explicando o que é, como usar e
#           os recursos — localhost:porta/welcome
#         · /term ARUMADO: a página lia o token da chave errada (ax_key vs
#           ax_tok) e nunca logava; agora pega ax_tok e aplica tema/cursor das
#           prefs sincronizadas
#         · Blur de verdade em TUDO: cards de sugestão, bolha do usuário e erros
#           com vidro (estava sem — confessa)
#         · NoThinking virou MODO SEPARADO no composer, com pop-up avisando que
#           é avançado, come tokens e a IA pode errar (think:false REAL por
#           provider: Z.AI/NIM/OpenRouter)
#         · pacote Axion-V1.zip (a partir daqui, só sobe o sufixo quando mudar
#           algo de verdade)
#
#  v0.16: AXIONAI V1.0 + AXIONCODE CLI + vidro NA MÃO:
#         · AxionAI v1.0 (NoThinking = pensamento avançado): a IA pensa ESCREVENDO
#           e, se errar, APAGA o próprio texto (<axdel:N> → evento erase) e
#           reescreve — como uma pessoa de verdade. No site (a bolha apaga de
#           verdade) e no Axion local (motor nativo)
#         · AxionCode CLI v0.1: par de programação UNIVERSAL (estilo Claude Code/
#           Codex) — AXION.md (+CLAUDE.md como fallback), slash-commands .md,
#           plugins com marketplace (git), API keys universais (qualquer provedor
#           OpenAI-compatible ou o Axion local no axiond). Instalado pelo COLD.sh
#         · Identidade pelo usuário (Ajustes → Geral): nome da IA, como te chamam
#           e INSTRUÇÕES PERSONALIZADAS — vão no system prompt de cada mensagem
#         · Liquid Glass configurável: desfoque, refração, Depth, highlight,
#           DISPERSÃO cromática (split RGB), saturação e luminosidade na mão
#         · Modo Code virou WORK: átomo + logo do OS (Tux/maçã/janela/diabinho BSD)
#         · v0.15 continua: LOL grátis (Gemini+NIM), wallpapers, paleta por visão
#
#  v0.15: LOL-Mode com provedores GRÁTIS + wallpapers + paleta por IA:
#         · LOL-Mode roteado: Base=Gemini Flash · Coding=NIM (modelo favorito) ·
#           Search=Hydrogen com RESERVA no Flash (fallback automático em erro) ·
#           visão=Gemini — botão "⚡ Ativar LOL-Mode" no painel de Provedores
#         · NoThinking REAL: Think desligado manda thinkingBudget:0 (Gemini),
#           thinking:false (NIM) e reasoning:false (OpenRouter) — não é só
#           ignorar o raciocínio, é PEDIR pro modelo não raciocinar
#         · Wallpapers: PNG do aparelho OU enviado pra nuvem do Axion
#           (~/Axion/wallpapers; serve com ?key=; teto de 24 imagens)
#         · Paleta por visão: o modelo de vision (Gemini) lê o wallpaper e cria
#           uma paleta nova de 6 cores no seletor
#         · BUG do 1º run: a criação de usuário bugava na "entrega de terminal"
#           entre bash e axiond — agora o COLD.sh pergunta usuário E senha e
#           manda a senha por AXION_PASS (env; nunca em argv)
#         · COLD.sh mostra as chamadas de tudo (rede, build, API) enquanto roda
#         · Liquid Glass: celular modesto NÃO perde mais o blur (caía no "Plano")
#
#  v0.13: LIQUID GLASS REAL + os 5 bugs do celular:
#         · BUG 1+5: janelas fechavam ao CLICAR DENTRO — pointer-events-none no
#           wrapper da folha fazia todo toque atravessar pro fundo e fechar; fix
#         · BUG 6: Liquid Glass de verdade — fundo VIVO em WebGL atrás do vidro,
#           GlassEffectContainer (uma luz pro grupo), luz contínua no dedo e press
#           acendendo o vidro (.interactive() do iOS 26); shader GLSL puro
#         · BUG 2 ("ls -la root/Março"): saída real chega com cwd absoluto + regra
#           "só isso é verdade"; bash resolvido dinamicamente ($SHELL/$PREFIX);
#           prompt ensina Termux/Android (root e datas da ROM são normais)
#         · BUG 3: "oq é isso?" não vira busca (filtro de vaguidade); síntese
#           exigindo prosa antes de fontes; fallback extrativo em prosa
#         · v0.12 continua: acesso usuário+senha (CLI --add-user etc.)
#
#  v0.11: axiond novo — gateway de provedores (NIM/OpenAI/Anthropic/Z.AI/Gemini/
#         OpenRouter/together/fireworks/deepseek/mistral/groq/custom) com a chave
#         em ~/Axion/providers.json (0600), fora de argv/log/resposta; busca 2.0
#         (Bing RSS/Wikipedia → lê as páginas → responde com citação [n], guarda
#         anti-dump); raciocínio (reasoning) separado no SSE; /api/stop não mata
#         mais o servidor; dois use-after-scope latentes corrigidos
# ============================================================================
#  Uso (Termux, no diretório do axion):
#    bash start.sh              → setup completo + build + sobe tudo (site + app)
#    bash start.sh --app         → APP ONLY: só API/SSE pro AxionApp, SEM web UI
#    bash start.sh --run         → só sobe (se já está tudo instalado)
#    bash start.sh --tunnel      → também cria túnel público (cloudflared)
#    bash start.sh --stop        → para o axiond
#  Acesso (user/senha — o site pede isso pra entrar):
#    bash start.sh --add-user NOME  → cria acesso (senha pedida no terminal)
#    bash start.sh --passwd NOME    → troca a senha (revoga sessões abertas)
#    bash start.sh --del-user NOME  → remove o acesso
#    bash start.sh --list-users     → quem tem acesso
#
#  v0.10.4: remove <stdfloat> da CÓPIA de build antes de compilar — é header
#           C++23 que a libc++ do Termux NÃO tem (e nem é usado no código),
#           então o axiond.cpp velho (v0.10.2) também compila
#
#  v0.11.1 (corrige o "rodei e o site não mudou"):
#    · o site do pacote SOBRESCREVE ~/Axion/site sempre (v0.10.4 pularia a
#      instalação se o site antigo já existia — seu caso!)
#    · prompts de sistema (axion_web/axion_code.md) atualizam junto
#    · axiond manda Cache-Control: index/logo no-cache, _next/static immutable
#      (sem isso o navegador também mostrava o site velho por cache)
#
#  v0.10.3 (corrige o boot que morria no /tmp):
#    · build em dir GRAVÁVEL: $TMPDIR → $PREFIX/tmp → $HOME/.axbuild
#      (o /tmp do Termux é read-only; /Axion é a raiz do Android, também)
#    · -lutil/-lpthread/-ldl só entram no link se EXISTIREM (bionic não tem
#      libutil — forkpty já mora na libc do Android)
#    · site instala do out/ PRONTO do pacote (rebuild npm é opcional:
#      AXION_REBUILD_SITE=1 bash COLD.sh)
#    · llama.cpp com pin no commit testado (ABI da libllama)
#    · bash COLD.sh sempre reinicia o axiond limpo (mata o velho antes)
# ============================================================================
set -euo pipefail

# cada chamada de fora aparece na tela antes de rodar (v0.15: "calls de tudo")
CALLS=0
runv() {                                       # runv <descr> <cmd...>
  CALLS=$((CALLS + 1))
  printf "  ${D}⤷ #%02d${N} %s\n" "$CALLS" "$1"
  shift
  "$@"
}

# ------------------------------- config -----------------------------------
AXION_DIR="${AXION_DIR:-$HOME/Axion}"
PORTS="${AXION_PORTS:-3000,3001,8080}"      # ligado em todas
THREADS="${AXION_THREADS:-4}"               # A57 tem 8 cores → 4~6 é sweet spot
CTX="${AXION_CTX:-8192}"
# trocar de modelo: AXION_MODEL_URL=... AXION_MODEL_FILE=... bash COLD.sh
MODEL_URL="${AXION_MODEL_URL:-https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf}"
MODEL_FILE="${AXION_MODEL_FILE:-qwen2.5-1.5b-instruct-q4_k_m.gguf}"
MODEL_MIN_BYTES="${AXION_MODEL_MIN_BYTES:-900000000}"   # sane p/ Q4 de 1.5B; suba ao trocar
# v1.2 — a UI (Ajustes → Modelos) grava a escolha em ~/Axion/model_choice.txt;
# ela ganha do default. Trocar de modelo = baixar na UI e "usar".
if [ -z "${AXION_MODEL_FILE:-}" ] && [ -f "$AXION_DIR/model_choice.txt" ]; then
  _choice="$(head -n1 "$AXION_DIR/model_choice.txt" | tr -d '\r\n ')"
  case "$_choice" in
    */*|..*|"") : ;;                                  # nome inválido: ignora
    *) [ -f "$AXION_DIR/models/$_choice" ] && MODEL_FILE="$_choice" ;;
  esac
fi
MODEL="$AXION_DIR/models/$MODEL_FILE"       # resolvido AQUI — o --run também usa
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"    # pasta onde o start.sh mora
RUN_ONLY=0; WANT_TUNNEL=0; STOP=0; USER_CMD=""; APP_ONLY=0; SETUP_ONLY=0

while [ $# -gt 0 ]; do
  case "$1" in
    --run) RUN_ONLY=1 ;;
    --setup) SETUP_ONLY=1 ;;   # prepara tudo e sai (instalador do Windows)
    --app) APP_ONLY=1 ;;
    --tunnel) WANT_TUNNEL=1 ;;
    --stop) STOP=1 ;;
    --turbo)
      # modo turbo: Qwen2.5-0.5B (≈4x mais rápido, ~450MB de RAM) — ideal pra
      # aparelho com pouco fôlego ou pra conversa rápida. Sem --turbo = 1.5B.
      MODEL_URL="https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf"
      MODEL_FILE="qwen2.5-0.5b-instruct-q4_k_m.gguf"
      MODEL_MIN_BYTES="360000000"
      say "modo TURBO: modelo 0.5B (rápido e leve)"
      ;;
    --add-user)   USER_CMD="--add-user ${2:?falta o nome do usuário}"; shift ;;
    --passwd)     USER_CMD="--passwd ${2:?falta o nome do usuário}"; shift ;;
    --del-user)   USER_CMD="--del-user ${2:?falta o nome do usuário}"; shift ;;
    --list-users) USER_CMD="--list-users" ;;
  esac
  shift
done
[ -n "$USER_CMD" ] && RUN_ONLY=0    # cadastro precisa do binário: ignora --run

B="\\033[1;96m"; D="\\033[2;90m"; G="\\033[1;92m"; Y="\\033[1;93m"; R="\\033[1;91m"; N="\\033[0m"
say()  { printf "${B}▸${N} %s\n" "$1"; }
ok()   { printf "  ${G}✓${N} %s\n" "$1"; }
warn() { printf "  ${Y}!${N} %s\n" "$1"; }
die()  { printf "  ${R}✗ %s${N}\n" "$1"; exit 1; }

cat << 'BANNER'
     _    ____  __  __
    / \  |  _ \| \/  |     Axion V1.2.1 — start.sh
   / _ \ | | | | |\/| |     backend C++17 · llama.cpp · tudo num binário
  / ___ \| |_| | |  | |     AxionAI v1.0 (pensa escrevendo e APAGA) · AxionCode CLI
 /_/   \_\____/|_|  |_|     por A57 User ~ [suxd@sm-a576b]
BANNER

# ------------------------------- stop -------------------------------------
if [ "$STOP" = "1" ]; then
  say "parando o axiond..."
  if command -v pkill >/dev/null 2>&1; then
    pkill -f "axiond --port" 2>/dev/null && ok "parado" || warn "não estava rodando"
  else
    warn "pkill não instalado (procps/procps-ng) — mate o processo na mão"
  fi
  exit 0
fi

# ------------------------------- deps -------------------------------------
if [ "$RUN_ONLY" = "0" ]; then
  say "checando dependências..."
  need=""
  for c in cmake curl git od; do command -v "$c" >/dev/null 2>&1 || need="$need $c"; done
  # compilador C++17: clang++ OU g++ serve (Termux = clang, desktop = g++)
  CXX_BIN=""
  for c in clang++ g++; do command -v "$c" >/dev/null 2>&1 && { CXX_BIN="$c"; break; }; done
  [ -n "$CXX_BIN" ] || need="$need clang++"
  # axiond usa SQLite (memórias) — no Termux o header vem do pacote libsqlite
  if ! { [ -f "${PREFIX:-/nao-existe}/include/sqlite3.h" ] || [ -f /usr/include/sqlite3.h ] || [ -f /usr/local/include/sqlite3.h ]; }; then
    need="$need libsqlite"
  fi
  if [ -n "$need" ]; then
    say "instalando (pkg):$need"
    # v1.2 — Linux de verdade: detecta o gerenciador (Termux pkg → apt → dnf → pacman → apk → zypper)
    need3=${need/libsqlite/libsqlite3-dev}
    if command -v pkg >/dev/null 2>&1; then
      runv "pkg install$need" pkg install -y $need bash
    elif command -v apt-get >/dev/null 2>&1; then
      runv "apt install$need" bash -c 'sudo -n apt-get install -y "$@" 2>/dev/null || apt-get install -y "$@" || true' _ $need3
    elif command -v dnf >/dev/null 2>&1; then
      runv "dnf install$need" bash -c 'sudo -n dnf install -y "$@" 2>/dev/null || dnf install -y "$@" || true' _ $need3
    elif command -v pacman >/dev/null 2>&1; then
      runv "pacman -S$need" bash -c 'sudo -n pacman -S --noconfirm "$@" 2>/dev/null || pacman -S --noconfirm "$@" || true' _ $need3
    elif command -v apk >/dev/null 2>&1; then
      runv "apk add$need" bash -c 'sudo -n apk add "$@" 2>/dev/null || apk add "$@" || true' _ $need3
    else
      die "gerenciador de pacote desconhecido — instale manualmente:$need"
    fi
    # confere se o essencial entrou de verdade (sudo pode ter falhado silencioso)
    command -v clang++ >/dev/null 2>&1 || command -v g++ >/dev/null 2>&1 \
      || die "compilador não instalou — instale manualmente: $need"
    for c in clang++ g++; do command -v "$c" >/dev/null 2>&1 && { CXX_BIN="$c"; break; }; done
  fi
  ok "compilador pronto ($CXX_BIN)"

  # ---- dir de build GRAVÁVEL (Termux: /tmp é read-only!) ------------------
  BUILD_DIR=""
  for d in "${TMPDIR:-/tmp}" "${PREFIX:+$PREFIX/tmp}" "$HOME/.axbuild"; do
    [ -n "$d" ] && [ -d "$d" ] && [ -w "$d" ] && { BUILD_DIR="$d/axbuild"; break; }
  done
  [ -n "$BUILD_DIR" ] || { mkdir -p "$HOME/.axbuild" && BUILD_DIR="$HOME/.axbuild/axbuild"; }
  ok "build dir: $BUILD_DIR"

  # ------------------------- llama.cpp ------------------------------------
  LLAMA_DIR="$SRC_DIR/llama.cpp"
  if [ ! -f "$LLAMA_DIR/build/bin/libllama.so" ]; then
    say "compilando o llama.cpp (uma vez só — demora um pouco)..."
    if [ ! -d "$LLAMA_DIR" ]; then
      runv "git clone llama.cpp (github)" git clone --depth 1 https://github.com/ggml-org/llama.cpp "$LLAMA_DIR"
      # pin no commit em que o axiond desta versão foi testado (ABI da libllama).
      # GitHub SÓ aceita SHA COMPLETO em fetch de ref (o curto 9c003a9 parou de
      # resolver — era o "! pin falhou" silencioso; commit existe, era só o form
      git -C "$LLAMA_DIR" fetch --depth 1 origin 9c003a97ab34a69cc49243f9b02014038205ffae 2>/dev/null \
        && git -C "$LLAMA_DIR" checkout 9c003a97ab34a69cc49243f9b02014038205ffae 2>/dev/null \
        || warn "pin 9c003a9 falhou — seguindo no HEAD (deve funcionar)"
    fi
    cd "$LLAMA_DIR"
    runv "cmake -B build (Release)" cmake -B build -DCMAKE_BUILD_TYPE=Release -DGGML_CPU_ALL_VARIANTS=OFF \
          -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_SERVER=OFF
    runv "cmake --build (libllama)" cmake --build build -j"$(nproc)" --target llama
    ok "libllama pronta"
    cd "$SRC_DIR"
  else
    ok "llama.cpp já compilado"
  fi

  # ------------------------- axiond ---------------------------------------
  # REFUSA binário de outra arquitetura (o ZIP v0.10 vinha com x86_64 — em
  # aarch64 dava Exec format error) e recompila se o .cpp mudou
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
    ok "axiond já compilado (arquitetura conferida: $(uname -m))"
  else
    [ "$arch_ok" = "0" ] && [ -x "$SRC_DIR/axion-cpp/axiond" ] && \
      warn "axiond existente é de OUTRA arquitetura — recompilando pra $(uname -m)"
    say "compilando o axiond (C++17)..."
    rm -rf "$BUILD_DIR"
    mkdir -p "$BUILD_DIR/deps/nlohmann"
    cp "$SRC_DIR/axion-cpp/axiond.cpp" "$BUILD_DIR/"
    # <stdfloat> é header C++23 que a libc++ do Termux NÃO tem (g++ de desktop
    # tem) — e nem é usado no código. Remove da CÓPIA de build, nunca do fonte
    sed -i '/#include[[:space:]]*<stdfloat>/d' "$BUILD_DIR/axiond.cpp" 2>/dev/null || true
    cp "$SRC_DIR/axion-cpp/deps/nlohmann/json.hpp" "$BUILD_DIR/deps/nlohmann/" 2>/dev/null || true
    # deps/nlohmann/json.hpp (baixa se faltar — ex. ZIP antigo sem deps/)
    if [ ! -s "$BUILD_DIR/deps/nlohmann/json.hpp" ]; then
      curl -fsSL -o "$BUILD_DIR/deps/nlohmann/json.hpp" https://github.com/nlohmann/json/releases/download/v3.11.3/json.hpp \
        || die "sem internet e sem deps/nlohmann/json.hpp no pacote"
    fi
    # headers do LiteRT-LM (vendados em axion-cpp/litert/) — a CÓPIA de build
    # em $BUILD_DIR precisa deles pro #include "litert/engine.h" resolver
    # (bug real v1.2/v1.3: só o json.hpp ia junto → 'litert/engine.h' not found
    # no Termux). Sem os headers (pacote velho): compila SEM LiteRT (só .gguf)
    LITERT_FLAGS=""
    if [ -f "$SRC_DIR/axion-cpp/litert/engine.h" ]; then
      mkdir -p "$BUILD_DIR/litert"
      cp "$SRC_DIR/axion-cpp/litert/"*.h "$BUILD_DIR/litert/"
      ok "headers LiteRT presentes (.litertlm/.task na ativa)"
    else
      LITERT_FLAGS="-DAXION_LITERT_DYNAMIC=0"
      warn "sem headers LiteRT no pacote — axiond só .gguf (rebaixe o repo p/ .litertlm)"
    fi
    # libs opcionais: no Android/bionic -lutil não existe (forkpty já é libc)
    LINK_LIBS="-lsqlite3"
    for l in pthread dl util; do
      if echo 'int main(){return 0;}' | "$CXX_BIN" -x c++ - -l$l -o /dev/null 2>/dev/null; then
        LINK_LIBS="$LINK_LIBS -l$l"
      fi
    done
    runv "compile do axiond (C++17, $(uname -m))" "$CXX_BIN" -std=c++17 -O2 -Wno-deprecated-declarations -o "$BUILD_DIR/axiond" "$BUILD_DIR/axiond.cpp" \
      -I"$BUILD_DIR" -I"$BUILD_DIR/deps" -I"$LLAMA_DIR/include" -I"$LLAMA_DIR/ggml/include" \
      $LITERT_FLAGS \
      "$LLAMA_DIR/build/bin/libllama.so" "$LLAMA_DIR/build/bin/libggml.so" \
      "$LLAMA_DIR/build/bin/libggml-base.so" "$LLAMA_DIR/build/bin/libggml-cpu.so" \
      $LINK_LIBS \
      || die "compile do axiond falhou (log acima)"
    cp "$BUILD_DIR/axiond" "$SRC_DIR/axion-cpp/axiond"
    ok "axiond compilado (C++ puro, ~650KB, $(uname -m))"
  fi

# ------------------------------- acesso (user/senha pela CLI) --------------
# roda LOGO APÓS o compile (antes de baixar modelo/site) — sair aqui
if [ -n "$USER_CMD" ]; then
  [ -x "$SRC_DIR/axion-cpp/axiond" ] || die "axiond não compilado — o compile acima falhou?"
  runv "axiond $USER_CMD (sem tocar no modelo)" \
    env LD_LIBRARY_PATH="$LLAMA_DIR/build/bin:${LD_LIBRARY_PATH:-}" \
    "$SRC_DIR/axion-cpp/axiond" --axion-dir "$AXION_DIR" $USER_CMD
  exit 0
fi

  # ------------------------- runtime LiteRT (modelos .litertlm/.task) --------
  # v1.2 — Gemma 4 E2B e cia: o axiond faz dlopen do liblitert-lm.so. Sem ele,
  # modelos LiteRT não sobem (mas .gguf segue no llama.cpp normalmente).
  case "$MODEL_FILE" in
    *.litertlm|*.task)
      if [ ! -f "$SRC_DIR/axion-cpp/litert/liblitert-lm.so" ]; then
        say "modelo LiteRT detectado — trazendo o runtime (uma vez só)..."
        bash "$SRC_DIR/scripts/fetch_litertlm.sh" \
          || warn "fetch do LiteRT falhou — rode: bash scripts/fetch_litertlm.sh"
      fi
      [ -f "$SRC_DIR/axion-cpp/litert/liblitert-lm.so" ] \
        && ok "runtime LiteRT presente (GPU quando o aparelho tiver)" \
        || warn "SEM runtime LiteRT — o axiond NÃO vai subir com .litertlm"
      ;;
  esac

  # ------------------------- modelo ---------------------------------------
  mkdir -p "$AXION_DIR/models"
  if [ ! -f "$MODEL" ]; then
    say "baixando o modelo ($MODEL_FILE, ~$((MODEL_MIN_BYTES / 1000000))MB)..."
    runv "curl -C - (huggingface, retoma se cair)" curl -L -C - -o "$MODEL.part" "$MODEL_URL"
    # checa tamanho e magic
    SIZE=$(stat -c%s "$MODEL.part" 2>/dev/null || wc -c < "$MODEL.part")
    MAGIC=$(head -c 4 "$MODEL.part")
    if [ "$MAGIC" = "GGUF" ] && [ "$SIZE" -gt "$MODEL_MIN_BYTES" ]; then
      mv "$MODEL.part" "$MODEL"
      ok "modelo íntegro ($SIZE bytes)"
    else
      rm -f "$MODEL.part"; die "modelo veio corrompido — rode de novo (o -C - retoma)"
    fi
  else
    ok "modelo presente: $MODEL_FILE"
  fi

  # ------------------------- site ------------------------------------------
  # v0.11.1: o site do pacote SOBRESCREVE o instalado, SEMPRE (bug da v0.10.4:
  # se ~/Axion/site já existia de versão anterior, o site novo NUNCA era
  # instalado — era o "rodei e o site não mudou")
  # v1.1.3 — repo EM USO direto (clone git == ~/Axion): se as fontes do site
  # ficaram mais novas que a última instalação (git pull), rebuilda o out/
  # sozinho — antes o site servido ficava velho sem aviso. O stamp (.axion-
  # installed-at) evita rebuild injustificado no 1º run do ZIP recém-extraído.
  STAMP="$AXION_DIR/site/.axion-installed-at"
  if [ -f "$SRC_DIR/axion-site/out/index.html" ] && command -v npm >/dev/null 2>&1 \
     && [ -f "$STAMP" ] \
     && { find "$SRC_DIR/axion-site/app" "$SRC_DIR/axion-site/components" \
            "$SRC_DIR/axion-site/lib" -newer "$STAMP" -print 2>/dev/null || true; } | grep -q .; then
    say "fontes do site mudaram desde a última instalação — rebuildando (npm install + next build)..."
    ( cd "$SRC_DIR/axion-site" \
      && npm install --no-audit --no-fund >/dev/null 2>&1 \
      && npx next build ) \
      || warn "rebuild falhou — na mão: cd axion-site && npm install && npm run build"
  fi
  # v1.1.3 — clone git não tem out/ (é artifact de build): se não há site
  # instalado E o node existe, builda do fonte em vez de morrer na mensagem.
  if [ ! -f "$SRC_DIR/axion-site/out/index.html" ] && [ ! -f "$AXION_DIR/site/index.html" ] \
     && [ -f "$SRC_DIR/axion-site/package.json" ] && command -v npm >/dev/null 2>&1; then
    say "sem out/ no pacote — buildando o site do fonte (npm install + next build)..."
    ( cd "$SRC_DIR/axion-site" \
      && npm install --no-audit --no-fund >/dev/null 2>&1 \
      && npx next build ) \
      || warn "build do site falhou — na mão: cd axion-site && npm install && npm run build"
  fi
  if [ -f "$SRC_DIR/axion-site/out/index.html" ]; then
    mkdir -p "$AXION_DIR/site"
    # limpa o antigo, PRESERVANDO site/term/ (xterm.js baixado do CDN)
    find "$AXION_DIR/site" -mindepth 1 -maxdepth 1 -not -name term -exec rm -rf {} +
    cp -r "$SRC_DIR/axion-site/out/." "$AXION_DIR/site/"
    touch "$STAMP"
    ok "site atualizado pro build do pacote (out/)"
  elif [ ! -f "$AXION_DIR/site/index.html" ]; then
    die "sem site: instale nodejs (pkg install nodejs) e rode cd axion-site && npm install && npm run build — ou use o Axion-latest.zip da Release"
  else
    warn "pacote sem axion-site/out/ — mantendo o site já instalado"
  fi
  # rebuild opcional (desenvolvedor): AXION_REBUILD_SITE=1 bash COLD.sh
  if [ "${AXION_REBUILD_SITE:-0}" = "1" ] && command -v node >/dev/null 2>&1 \
     && [ -f "$SRC_DIR/axion-site/package.json" ]; then
    say "rebuildando o site (Next static export — opcional)..."
    if (cd "$SRC_DIR/axion-site" && npm install --no-audit --no-fund >/dev/null 2>&1 && npx next build); then
      find "$AXION_DIR/site" -mindepth 1 -maxdepth 1 -not -name term -exec rm -rf {} +
      cp -r "$SRC_DIR/axion-site/out/." "$AXION_DIR/site/"
      touch "$STAMP"
      ok "site rebuildado do fonte"
    else
      warn "rebuild do site falhou — mantendo o site que já estava instalado"
    fi
  fi

  # ------------------------- sistema ---------------------------------------
  mkdir -p "$AXION_DIR/system" "$AXION_DIR/sessions" "$AXION_DIR/web"
  # prompts do pacote COPIAM SEMPRE: o axiond usa o .md de ~/Axion/system quando
  # existe — um axion_web.md VELHO (v0.10) derruba os comportamentos novos
  # (busca 2.0, cards A2UI, Think...). axion.md é o NÚCLEO de identidade (arquitetura
  # OpenCode: núcleo curto + módulos por modo) — sem ele o fallback embutido assume.
  for f in axion.md axion_web.md axion_code.md; do
    [ -f "$SRC_DIR/axion/system/$f" ] && cp "$SRC_DIR/axion/system/$f" "$AXION_DIR/system/$f" || true
  done
  # skills (padrão SKILL.md à la OpenCode): o axiond lista ~/Axion/skills no prompt e
  # carrega o corpo sob demanda via protocolo "SKILL: <id>" (disclosure progressivo)
  mkdir -p "$AXION_DIR/skills"
  if [ -d "$SRC_DIR/axion/skills" ]; then
    for d in "$SRC_DIR"/axion/skills/*/; do
      n=$(basename "$d")
      [ -f "$d/SKILL.md" ] && mkdir -p "$AXION_DIR/skills/$n" && cp "$d/SKILL.md" "$AXION_DIR/skills/$n/SKILL.md" 2>/dev/null || true
    done
  fi
  # exemplo de MCP (não sobrescreve config real): copia só se NÃO existir mcp.json
  if [ ! -f "$AXION_DIR/mcp.json" ] && [ -f "$SRC_DIR/axion/mcp.example.json" ]; then
    cp "$SRC_DIR/axion/mcp.example.json" "$AXION_DIR/mcp.example.json" 2>/dev/null || true
  fi
  [ -f "$AXION_DIR/web/term.html" ] || cp "$SRC_DIR/axion-cpp/web/term.html" "$AXION_DIR/web/" 2>/dev/null || true
  # xterm pro /term
  mkdir -p "$AXION_DIR/site/term"
  for f in xterm.js xterm.css; do
    [ -f "$AXION_DIR/site/term/$f" ] || runv "curl xterm ($f, jsdelivr)" curl -sL -o "$AXION_DIR/site/term/$f" "https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/$([ "${f%.css}" != "$f" ] && echo css/)$f" 2>/dev/null || true
  done

  # ---- AxionCode CLI v0.1 (AxionAI v1.0) — npm i -g se node existir ----
  if [ -d "$SRC_DIR/axion-code" ]; then
    mkdir -p "$AXION_DIR"
    # v1.1.3 — FIX do "cp: cannot stat ~/Axion/axion-code": clonando o repo
    # DIRETO em ~/Axion (SRC_DIR == AXION_DIR), o rm antigo apagava a FONTE
    # antes do cp e o script morria. Só copia quando fonte ≠ destino.
    _SRC_CLI="$(cd "$SRC_DIR/axion-code" && pwd -P)"
    _DST_CLI="$(cd "$AXION_DIR" && pwd -P)/axion-code"
    if [ "$_SRC_CLI" != "$_DST_CLI" ]; then
      rm -rf "$AXION_DIR/axion-code"
      cp -r "$SRC_DIR/axion-code" "$AXION_DIR/axion-code"
    fi
    unset _SRC_CLI _DST_CLI
    if command -v npm >/dev/null 2>&1; then
      runv "npm i -g (AxionCode CLI → comando 'axioncode')" npm i -g "$AXION_DIR/axion-code" 2>/dev/null \
        && ok "axioncode no PATH (rode 'axioncode' em qualquer projeto)" \
        || warn "npm i -g falhou — rode na mão: npm i -g ~/Axion/axion-code"
    else
      warn "node/npm não instalados — pra usar o AxionCode CLI: pkg install nodejs && npm i -g ~/Axion/axion-code"
    fi
  fi
  # ---- primeiro acesso: o site pede USUÁRIO + SENHA ----
  # v0.15 — FIX do bug do 1º run: antes, o COLD.sh perguntava só o nome e passava a
  # mão pro axiond, que pedia a senha num OUTRO processo (termios recém-assumido) —
  # qualquer resquício de entrada no buffer do terminal virava senha errada/vazia e o
  # cadastro morria. Agora o COLD.sh pergunta usuário E senha AQUI (read -s, com
  # confirmação e validação) e entrega a senha por AXION_PASS (env — nunca em argv,
  # que o /proc mostra).
  NU=0
  [ -f "$AXION_DIR/users.json" ] && NU=$(grep -o '"name"' "$AXION_DIR/users.json" 2>/dev/null | wc -l)
  if [ "$NU" = "0" ] && [ -t 0 ]; then
    say "o site agora pede USUÁRIO + SENHA — criar o primeiro acesso agora?"
    printf "    nome de usuário (Enter pula): "
    read -r NEWU
    if [ -n "${NEWU:-}" ]; then
      NEWPASS=""; NEWPASS2="x"
      while [ "$NEWPASS" != "$NEWPASS2" ] || [ "${#NEWPASS}" -lt 4 ]; do
        printf "    senha (mínimo 4 caracteres): "
        read -rs NEWPASS
        printf "\n"
        if [ "${#NEWPASS}" -lt 4 ]; then
          printf "    ${Y}senha curta — 4+ caracteres${N}\n"
          continue
        fi
        printf "    de novo (confirma): "
        read -rs NEWPASS2
        printf "\n"
        [ "$NEWPASS" != "$NEWPASS2" ] && printf "    ${Y}as senhas não conferem — de novo${N}\n"
      done
      if runv "axiond --add-user $NEWU (senha via AXION_PASS, nunca em argv)" \
        env AXION_PASS="$NEWPASS" LD_LIBRARY_PATH="$LLAMA_DIR/build/bin:${LD_LIBRARY_PATH:-}" \
        "$SRC_DIR/axion-cpp/axiond" --axion-dir "$AXION_DIR" --add-user "$NEWU"; then
        ok "acesso pronto — no site: $NEWU + a senha que você digitou"
      else
        die "cadastro falhou — crie na mão: bash COLD.sh --add-user $NEWU (e digite a senha)"
      fi
      unset NEWPASS NEWPASS2
    else
      warn "sem usuário a API fica ABERTA na rede — crie depois: bash COLD.sh --add-user seu-nome"
    fi
  elif [ "$NU" = "0" ]; then
    warn "sem usuários — API aberta na rede. crie: bash COLD.sh --add-user seu-nome"
  fi
  ok "diretório $AXION_DIR pronto"
fi

# --setup: prepara tudo (deps, site, modelo) e sai — o instalador do Windows
# chama isto antes de subir o servidor em background.
if [ "$SETUP_ONLY" = "1" ]; then
  ok "setup concluído — rode: bash start.sh --run"
  exit 0
fi

# ------------------------------- run --------------------------------------
if [ ! -f "$MODEL" ]; then
  die "modelo $MODEL_FILE não achado em $AXION_DIR/models — rode sem --run (setup) primeiro"
fi
say "subindo o Axion nas portas: $PORTS (0.0.0.0 — todos os IPs)"
LLAMA_DIR="${LLAMA_DIR:-$SRC_DIR/llama.cpp}"
export LD_LIBRARY_PATH="$LLAMA_DIR/build/bin:${LD_LIBRARY_PATH:-}"

# se já tem um axiond rodando, reinicia (rodar o COLD.sh = sempre fresco)
if command -v pkill >/dev/null 2>&1; then
  pkill -f "axiond --port" 2>/dev/null && warn "axiond antigo parado (reiniciando fresco)" || true
  sleep 1
fi

# IPs sem depender de ip/ifconfig (Termux não tem nenhum dos dois):
# 1) `ip` se existir · 2) getprop Android · 3) socket UDP (não manda pacote)
my_ips() {
  if command -v ip >/dev/null 2>&1; then
    ip -4 addr show scope global 2>/dev/null | grep -oE 'inet [0-9.]+' | cut -d' ' -f2
    return
  fi
  if command -v getprop >/dev/null 2>&1; then
    getprop dhcp.wlan0.ipaddress 2>/dev/null
  fi
  python3 - <<'PYEOF2' 2>/dev/null || true
import socket
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
try:
    s.connect(("8.8.8.8", 80))
    print(s.getsockname()[0])
except Exception:
    pass
PYEOF2
}

# v1.0.1 — wake-lock quando existir: sem ele, o Doze/phantom-killer do OneUI
# congela o Termux em background NO MEIO da resposta e o stream cai silencioso
# (a causa invisível dos "unexpected end of stream" com tela apagada).
command -v termux-wake-lock >/dev/null 2>&1 && \
  { termux-wake-lock >/dev/null 2>&1 && ok "wake-lock ativo (Termux não dorme no meio da resposta)"; } || true

if [ "$APP_ONLY" = "1" ]; then
  printf "\n${B}APP ONLY — AxionApp:${N} web UI SUPRIMIDA${N}\n"
  MY_IPS=$(my_ips || true)
  FIRST_PORT="${PORTS//,*/}"
  if [ -n "${MY_IPS// /}" ]; then
    for ip_addr in $MY_IPS; do
      [ -n "$ip_addr" ] || continue
      printf "  ${G}▸${N} http://%s:%s   ${D}(ajustes → conexão no AxionApp)${N}\n" "$ip_addr" "$FIRST_PORT"
    done
  fi
  printf "  ${D}app no MESMO aparelho? http://127.0.0.1:%s direto${N}\n" "$FIRST_PORT"
  printf "  ${D}pra voltar ao modo completo (site + /term web): bash start.sh${N}\n\n"
else
printf "\n${B}URLs:${N}\n"
MY_IPS=$(my_ips || true)
FIRST_PORT="${PORTS//,*/}"
for p in ${PORTS//,/ }; do
  printf "  ${G}LAN (privado):${N}  http://<seu-ip>:${p}\n"
done
if [ -n "${MY_IPS// /}" ]; then
  for ip_addr in $MY_IPS; do
    [ -n "$ip_addr" ] || continue
    for p in ${PORTS//,/ }; do printf "  ${G}▸${N} http://%s:%s   ${D}(Xbox/PC/celular na mesma rede)${N}\n" "$ip_addr" "$p"; done
  done
else
  warn "não achei seu IP — abra http://SEU_IP:$FIRST_PORT (Config → Sobre o telefone → Status)"
fi
printf "  ${Y}terminal:${N}      http://<seu-ip>:$FIRST_PORT/term   ${D}(bash de verdade)${N}\n\n"
fi

# sobe em background com log — se o binário/porta falhar, a gente VÊ o erro
AXLOG="$AXION_DIR/axiond.log"
# v1.0.1 --app: NÃO serve o site — só a API/SSE pro AxionApp.
SITE_ARGS=()
[ "$APP_ONLY" = "1" ] || SITE_ARGS+=(--site "$AXION_DIR/site")
runv "axiond nas portas $PORTS (modelo: $MODEL_FILE)$([ "$APP_ONLY" = "1" ] && echo ' · APP ONLY')" \
  nohup "$SRC_DIR/axion-cpp/axiond" --port "$PORTS" --threads "$THREADS" --ctx "$CTX" \
  "${SITE_ARGS[@]}" --axion-dir "$AXION_DIR" --model "$MODEL" \
  >>"$AXLOG" 2>&1 &
AXPID=$!

# health-check: espera a API responder (carregar o modelo demora um pouco)
say "esperando a API (carregando o modelo — log: $AXLOG)"
up=0
for i in $(seq 1 90); do
  if ! kill -0 "$AXPID" 2>/dev/null; then
    printf "\n${R}✗ o axiond morreu ao subir. Últimas linhas do log:${N}\n"
    tail -25 "$AXLOG"
    die "log completo: cat $AXLOG"
  fi
  if curl -s -m 2 "http://127.0.0.1:$FIRST_PORT/api/health" >/dev/null 2>&1; then up=1; break; fi
  sleep 1
done
if [ "$up" = "1" ]; then
  ok "Axion NO AR: http://127.0.0.1:$FIRST_PORT (pid $AXPID)"
  printf "  ${D}pare com: bash start.sh --stop${N}\n"
  if [ "$APP_ONLY" = "1" ]; then
    printf "\n  ${B}APP ONLY${N} — API pronta pro AxionApp em http://<seu-ip>:%s${N}\n\n" "$FIRST_PORT"
  else
  # v0.15: as chamadas que a API responde — o mapa completo de quem escuta o quê
  printf "\n${B}CALLS ATIVAS (API):${N}\n"
  printf "  ${D}POST${N} /api/login ${D}· user+senha → token 30 dias${N}\n"
  printf "  ${D}POST${N} /api/chat ${D}· SSE (chat/work/lol + think + AxionAI erase + persona)${N}\n"
  printf "  ${D}GET ${N} /api/health ${D}· versão, modelo, threads, OS (logo do Work)${N}\n"
  printf "  ${D}GET ${N} /api/wallpapers ${D}· lista · POST /api/wallpaper envia · DELETE apaga${N}\n"
  printf "  ${D}GET ${N} /wallpapers/<arquivo>?key=… ${D}· a imagem (auth na query)${N}\n"
  printf "  ${D}POST${N} /api/vision/palette ${D}· visão (Gemini) extrai paleta do wallpaper${N}\n"
  printf "  ${D}POST${N} /api/providers/lol-preset ${D}· ⚡ roteia LOL: Base/Coding/Search/Fallback${N}\n"
  printf "  ${D}POST${N} /api/providers/routing ${D}· modelo por tarefa (base/código/pesquisa/visão)${N}\n"
  printf "  ${D}GET ${N} /api/prefs ${D}· prefs do usuário (PUT envia) — sync entre devices${N}\n"
  printf "  ${D}GET ${N} /api/cursors ${D}· cursores · POST /api/cursor envia · DELETE apaga${N}\n"
  printf "  ${D}GET ${N} /welcome ${D}· página pública sem login (como usar o Axion)${N}\n"
  printf "  ${D}GET ${N} /term ${D}· bash de verdade no navegador (xterm.js)${N}\n"
  printf "  ${D}CLI ${N} axioncode ${D}· AxionCode CLI (universal) — ${N}${D}~/Axion/axion-code${N}\n"
  printf "  ${D}———— ${N}${D}total de chamadas de rede/build feitas por este start.sh: %02d${N}\n" "$CALLS"
  fi
else
  warn "API não respondeu em 90s — modelo grande? log: $AXLOG"
fi

# ------------------------------- tunnel ------------------------------------
if [ "$WANT_TUNNEL" = "1" ]; then
  if command -v cloudflared >/dev/null 2>&1; then
    say "túnel público (cloudflared)..."
    cloudflared tunnel --url http://localhost:$FIRST_PORT &
    ok "URL pública vai aparecer acima (https://….trycloudflare.com)"
  else
    warn "cloudflared não instalado — instale (pkg/apt/dnf) ou baixe o binário"
    warn "sem túnel: pra acesso público, libere a porta $FIRST_PORT no roteador (port forward)"
  fi
fi

# fica vivo: Ctrl+C repassa o stop pro axiond (fechar o Termux NÃO mata — é um servidor)
trap 'kill "$AXPID" 2>/dev/null' INT TERM
say "Axion rodando em background — log ao vivo: tail -f $AXLOG"
wait "$AXPID" || true
