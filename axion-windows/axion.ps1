# ============================================================================
#  Axion for Windows — launcher (start | stop | status | open | update | log)
#  O motor roda no WSL2 (Linux invisível); a janela é nativa do Windows.
# ============================================================================
[CmdletBinding()]
param(
  [Parameter(Position = 0)][ValidateSet("start", "stop", "status", "open", "update", "log", "restart")][string]$Cmd = "start",
  [string]$Distro = "Ubuntu",
  [int]$Port = 3001
)
$ErrorActionPreference = "Continue"
$base = "http://127.0.0.1:$Port"

function Say($m)  { Write-Host "  $m" -ForegroundColor Cyan }
function Ok($m)   { Write-Host "  [OK] $m" -ForegroundColor Green }
function Warn($m) { Write-Host "  [!] $m" -ForegroundColor Yellow }

function Wsl($cmd) { & wsl.exe -d $Distro -- bash -lc $cmd }

function Test-Axion {
  try {
    $r = Invoke-RestMethod -Uri "$base/api/health" -TimeoutSec 3
    return $null -ne $r
  } catch { return $false }
}

function Start-Axion {
  if (Test-Axion) { Ok "Axion já está rodando em $base"; return }
  Say "subindo o axiond no WSL2..."
  Wsl "cd ~/axion-src && mkdir -p ~/Axion && (setsid nohup bash start.sh --run > ~/Axion/axiond.log 2>&1 < /dev/null &) && sleep 1"
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Seconds 2
    if (Test-Axion) { Ok "Axion no ar em $base"; return }
    Write-Host -NoNewline "."
  }
  Write-Host ""
  Warn "ainda subindo (modelo grande na primeira carga). Abra o log: .\axion.ps1 log"
}

function Stop-Axion {
  Say "parando..."
  Wsl "pkill -f 'axiond --port' 2>/dev/null; true" | Out-Null
  Ok "parado"
}

function Open-Axion {
  if (-not (Test-Axion)) { Start-Axion }
  $edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
  if (Test-Path $edge) {
    Start-Process $edge -ArgumentList "--app=$base", "--window-size=1280,860"
  } else {
    Start-Process $base
  }
}

switch ($Cmd) {
  "start"   { Start-Axion }
  "stop"    { Stop-Axion }
  "restart" { Stop-Axion; Start-Sleep 1; Start-Axion }
  "status"  { if (Test-Axion) { Ok "online em $base" } else { Warn "offline" } }
  "open"    { Open-Axion }
  "log"     { Wsl "tail -n 80 ~/Axion/axiond.log 2>/dev/null || echo 'sem log ainda'" }
  "update"  {
    Say "atualizando o código e recompilando..."
    Wsl "cd ~/axion-src && git pull --ff-only 2>/dev/null || true"
    Wsl "cd ~/axion-src && bash install.sh && bash start.sh --setup"
    Ok "atualizado"
  }
}
