# ============================================================================
#  Axion for Windows — launcher NATIVO (start | stop | status | open | log)
#  v1.4: o axiond.exe é Windows de verdade (ConPTY/Winsock) — ZERO WSL.
#  Modo padrão: GATEWAY (só provedores, sem GGUF). Modelo local é opcional:
#  baixe um .gguf e rode .\axion.ps1 model <caminho-do-gguf>.
# ============================================================================
[CmdletBinding()]
param(
  [Parameter(Position = 0)][ValidateSet("start", "stop", "status", "open", "restart", "log", "model", "user")][string]$Cmd = "start",
  [string]$Model = "",
  [int]$Port = 3001
)
$ErrorActionPreference = "Continue"
$base = "http://127.0.0.1:$Port"
$dir  = Split-Path -Parent $MyInvocation.MyCommand.Path   # pasta do launcher
$exe  = Join-Path $dir "axiond.exe"
$axdir = Join-Path $env:USERPROFILE "Axion"               # ~/Axion do Windows

function Say($m)  { Write-Host "  $m" -ForegroundColor Cyan }
function Ok($m)   { Write-Host "  [OK] $m" -ForegroundColor Green }
function Warn($m) { Write-Host "  [!] $m" -ForegroundColor Yellow }

function Test-Axion {
  try { $r = Invoke-RestMethod -Uri "$base/api/health" -TimeoutSec 3; return $null -ne $r }
  catch { return $false }
}

function Start-Axion {
  if (Test-Axion) { Ok "Axion já está rodando em $base"; return }
  if (-not (Test-Path $exe)) {
    Warn "axiond.exe não achado em $exe"
    Say "baixe o zip 'Axion-Windows-Native' em github.com/SuXD-Dev/Axion/actions"
    return
  }
  New-Item -ItemType Directory -Force $axdir | Out-Null
  Say "subindo o axiond.exe (nativo — modo gateway, sem GGUF)..."
  $env:AXION_GATEWAY = "1"
  $env:AXION_PORTS = "$Port"
  $env:AXION_DIR = $axdir
  if ($Model) { $env:AXION_MODEL = $Model }
  $p = Start-Process -FilePath $exe -WorkingDirectory $dir -WindowStyle Minimized -PassThru
  $p.Id | Out-File (Join-Path $axdir "axiond.pid") -Encoding ascii
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Axion) { Ok "Axion no ar em $base (PID $($p.Id))"; return }
    Write-Host -NoNewline "."
  }
  Write-Host ""
  Warn "ainda não respondeu — log: .\axion.ps1 log"
}

function Stop-Axion {
  $pidf = Join-Path $axdir "axiond.pid"
  if (Test-Path $pidf) {
    $tp = Get-Content $pidf
    try { Stop-Process -Id $tp -Force; Ok "parado (PID $tp)" } catch { Warn "processo $tp já era" }
    Remove-Item $pidf -ErrorAction SilentlyContinue
  } else {
    Get-Process -Name "axiond" -ErrorAction SilentlyContinue | Stop-Process -Force
    Ok "parado"
  }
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
  "log"     {
    $log = Join-Path $axdir "axiond.log"
    if (Test-Path $log) { Get-Content $log -Tail 80 } else { Say "o log do axiond fica no console minimizado" }
  }
  "model"   {
    # modelo local opcional: .\axion.ps1 model C:\caminho\modelo.gguf
    if (-not $Model) { Warn "use: .\axion.ps1 model <caminho do .gguf>"; return }
    if (-not (Test-Path $Model)) { Warn "arquivo não existe: $Model"; return }
    Stop-Axion
    Start-Sleep 1
    Start-Axion   # $Model vira AXION_MODEL (llama.cpp — precisa da libllama.dll, ver README)
  }
  "user"    {
    # cadastrar usuário: .\axion.ps1 user <nome>  (senha pedida, sem eco)
    $name = $args[0]
    if (-not $name) { Warn "use: .\axion.ps1 user <nome>"; return }
    & $exe --axion-dir $axdir --add-user $name
  }
}
