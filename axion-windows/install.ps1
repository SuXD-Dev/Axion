# ============================================================================
#  Axion for Windows — instalador de um clique (backend WSL2 + app nativa)
#  ----------------------------------------------------------------------------
#  O que ele faz, na ordem:
#    1. ativa o WSL2 (Windows 10 2004+ / Windows 11) e instala o Ubuntu;
#    2. copia esta pasta pra dentro do Linux (~/axion-src);
#    3. compila o axiond (C++17 + llama.cpp) e instala o site;
#    4. baixa o modelo Qwen2.5 1.5B (ou 0.5B com -Turbo);
#    5. cria seu usuário/senha e sobe o servidor;
#    6. abre o Axion numa janela própria (Edge --app) e cria o atalho.
#
#  Uso (PowerShell, como administrador):
#    Set-ExecutionPolicy -Scope Process Bypass -Force
#    .\install.ps1 -User seuNome
#    .\install.ps1 -User seuNome -Turbo     # modelo 0.5B (mais leve)
# ============================================================================
[CmdletBinding()]
param(
  [string]$User = "suxd",
  [string]$Password = "",
  [switch]$Turbo,
  [string]$Distro = "Ubuntu"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Split-Path -Parent $root          # pasta do repo (contém start.sh, axion-cpp, axion-site)

function Say($m)  { Write-Host "  $m" -ForegroundColor Cyan }
function Ok($m)   { Write-Host "  [OK] $m" -ForegroundColor Green }
function Warn($m) { Write-Host "  [!] $m" -ForegroundColor Yellow }
function Die($m)  { Write-Host "  [X] $m" -ForegroundColor Red; exit 1 }

# ---- 1. WSL2 ----------------------------------------------------------------
Say "checando WSL2..."
$wsl = Get-Command wsl.exe -ErrorAction SilentlyContinue
if (-not $wsl) { Die "WSL não encontrado. Ative o 'Subsistema do Windows para Linux' em Recursos do Windows e reinicie." }

$distros = (& wsl.exe -l -q 2>$null) -join "`n"
if ($distros -notmatch [regex]::Escape($Distro)) {
  Say "instalando o $Distro (uma vez só)..."
  & wsl.exe --install -d $Distro --no-launch | Out-Null
  if ($LASTEXITCODE -ne 0) { Die "não consegui instalar o $Distro — rode 'wsl --install -d $Distro' e tente de novo" }
}
& wsl.exe --set-default-version 2 | Out-Null
Ok "WSL2 pronto"

# ---- 2. copia o repo pra dentro do Linux ------------------------------------
Say "copiando o Axion pra dentro do Linux..."
& wsl.exe -d $Distro -- bash -lc "mkdir -p ~/axion-src"
# tar pelo stdin: preserva permissões e é rápido mesmo com muitos arquivos
$tar = Get-Command tar.exe -ErrorAction SilentlyContinue
if ($tar) {
  & tar.exe -C $repo -cf - --exclude=.git --exclude=node_modules --exclude=axion-site/.next . |
    & wsl.exe -d $Distro -- bash -lc "tar -C ~/axion-src -xf -"
} else {
  Copy-Item -Path $repo\* -Destination "\\wsl$\$Distro\home\*\axion-src\" -Recurse -Force
}
Ok "arquivos copiados"

# ---- 3. build do axiond + site ---------------------------------------------
Say "compilando o axiond (5-15 min na primeira vez)..."
& wsl.exe -d $Distro -- bash -lc "cd ~/axion-src && bash install.sh"
if ($LASTEXITCODE -ne 0) { Die "a compilação falhou — veja o log acima" }
Ok "axiond compilado"

# ---- 4. modelo --------------------------------------------------------------
$model = if ($Turbo) { "0.5B" } else { "1.5B" }
Say "baixando o modelo Qwen2.5 $model (uma vez só)..."
$mu = if ($Turbo) { "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf" } else { "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf" }
$mf = if ($Turbo) { "qwen2.5-0.5b-instruct-q4_k_m.gguf" } else { "qwen2.5-1.5b-instruct-q4_k_m.gguf" }
$mb = if ($Turbo) { "360000000" } else { "900000000" }
& wsl.exe -d $Distro -- bash -lc "cd ~/axion-src && AXION_MODEL_URL='$mu' AXION_MODEL_FILE='$mf' AXION_MODEL_MIN_BYTES='$mb' bash start.sh --setup"
if ($LASTEXITCODE -ne 0) { Die "o setup falhou — veja o log acima" }
Ok "modelo baixado"

# ---- 5. usuário -------------------------------------------------------------
if (-not $Password) {
  $sec = Read-Host "senha do usuario '$User'" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  $Password = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
}
if ($Password.Length -lt 4) { Die "senha precisa de pelo menos 4 caracteres" }
& wsl.exe -d $Distro -- bash -lc "cd ~/axion-src && AXION_PASS='$Password' bash start.sh --add-user $User"
Ok "usuario '$User' criado"

# ---- 6. atalho + janela -----------------------------------------------------
Say "criando o atalho..."
$desk = [Environment]::GetFolderPath("Desktop")
$lnk = Join-Path $desk "Axion.lnk"
$ws = New-Object -ComObject WScript.Shell
$s = $ws.CreateShortcut($lnk)
$s.TargetPath = Join-Path $root "Axion.cmd"
$s.WorkingDirectory = $root
$s.IconLocation = "shell32.dll,13"
$s.Save()
Ok "atalho na área de trabalho"

Say "abrindo o Axion..."
Start-Process (Join-Path $root "Axion.cmd") -ArgumentList "open"
Write-Host ""
Write-Host "  Axion instalado. Na próxima vez: dois cliques no atalho." -ForegroundColor Green
