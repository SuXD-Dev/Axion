# ============================================================================
#  Axion PORTÁVEL — roda de qualquer pasta (pendrive incluído), sem instalar.
#  Diferença do modo instalado (axion.ps1): TUDO fica dentro desta pasta —
#  dados em .\data, site em .\site, nada em %USERPROFILE% nem %APPDATA%.
#  Mudou de máquina? Copiou a pasta? Os dados vão junto.
#  Uso: .\axion-portable.ps1 start|stop|status|open|restart|log|user|model
#  (ou dois cliques no Axion-Portable.cmd)
# ============================================================================
[CmdletBinding()]
param(
  [Parameter(Position = 0)][ValidateSet("start", "stop", "status", "open", "restart", "log", "user", "model")][string]$Cmd = "start",
  [string]$Model = "",
  [int]$Port = 3001,
  [switch]$NoAuth
)
$ErrorActionPreference = "Continue"
$base  = "http://127.0.0.1:$Port"
$dir   = Split-Path -Parent $MyInvocation.MyCommand.Path   # pasta do portable
$exe   = Join-Path $dir "axiond.exe"
$axdir = Join-Path $dir "data"                             # dados DENTRO da pasta
$pidf  = Join-Path $axdir "axiond.pid"
$logf  = Join-Path $axdir "axiond.log"

function Say($m)  { Write-Host "  $m" -ForegroundColor Cyan }
function Ok($m)   { Write-Host "  [OK] $m" -ForegroundColor Green }
function Warn($m) { Write-Host "  [!] $m" -ForegroundColor Yellow }

function Test-Axion {
  try { $r = Invoke-RestMethod -Uri "$base/api/health" -TimeoutSec 3; return $null -ne $r }
  catch { return $false }
}

# 1º run: sem users.json → cadastra o usuário "axion" com senha gerada e
# salva em data/credenciais.txt (a senha nunca vai em argv — vai por AXION_PASS)
function New-FirstRunUser {
  New-Item -ItemType Directory -Force $axdir | Out-Null
  if (Test-Path (Join-Path $axdir "users.json")) { return }
  $pass = (-join ((48..57) + (97..122) | Get-Random -Count 8 | ForEach-Object { [char]$_ }))
  $env:AXION_PASS = $pass
  Say "primeiro run — criando usuário 'axion'..."
  & $exe --axion-dir $axdir --add-user axion | Out-Host
  Remove-Item Env:\AXION_PASS -ErrorAction SilentlyContinue
  "usuário: axion`nsenha : $pass`nsite  : $base" | Out-File (Join-Path $axdir "credenciais.txt") -Encoding utf8
  Ok "usuário 'axion' criado — senha salva em data\credenciais.txt (pode trocar: .\axion-portable.ps1 user <nome>)"
}

function Start-Axion {
  if (Test-Axion) { Ok "Axion já está rodando em $base"; Open-Axion; return }
  if (-not (Test-Path $exe)) {
    Warn "axiond.exe não achado em $exe"
    Say "baixe o zip 'Axion-portable-win64' em github.com/SuXD-Dev/Axion/releases/latest"
    return
  }
  New-Item -ItemType Directory -Force $axdir | Out-Null
  if (-not $NoAuth) { New-FirstRunUser }

  $env:AXION_DIR   = $axdir
  $env:AXION_SITE  = Join-Path $dir "site"
  $env:AXION_PORTS = "$Port"
  $env:AXION_GATEWAY = "1"          # sem modelo local: provedores via curl.exe
  if ($Model) { $env:AXION_MODEL = $Model }
  if ($NoAuth) { $env:AXION_AUTH = "0" }

  Say "subindo o axiond.exe (portátil — gateway sem GGUF)..."
  $p = Start-Process -FilePath $exe -WorkingDirectory $dir -WindowStyle Hidden -PassThru `
         -RedirectStandardOutput $logf -RedirectStandardError (Join-Path $axdir "axiond_err.log")
  $p.Id | Out-File $pidf -Encoding ascii
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    if ($p.HasExited) {
      Warn "axiond.exe morreu no boot (exit $($p.ExitCode)) — veja data\axiond_err.log"
      return
    }
    if (Test-Axion) {
      Ok "Axion no ar em $base (PID $($p.Id)) — dados em data\"
      if (-not $NoAuth) { Say "login: axion · senha em data\credenciais.txt" }
      Open-Axion
      return
    }
    Write-Host -NoNewline "."
  }
  Write-Host ""
  Warn "ainda não respondeu — log: .\axion-portable.ps1 log"
}

function Stop-Axion {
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
  "status"  { if (Test-Axion) { Ok "online em $base (dados em data\)" } else { Warn "offline" } }
  "open"    { if (-not (Test-Axion)) { Start-Axion } else { Open-Axion } }
  "log"     {
    if (Test-Path $logf) { Get-Content $logf -Tail 80 } else { Say "sem log ainda — data\axiond.log nasce no start" }
    $errf = Join-Path $axdir "axiond_err.log"
    if ((Test-Path $errf) -and ((Get-Item $errf).Length -gt 0)) { Warn "data\axiond_err.log:"; Get-Content $errf -Tail 30 }
  }
  "model"   {
    # modelo local opcional: .\axion-portable.ps1 model C:\caminho\modelo.gguf
    if (-not $Model) { Warn "use: .\axion-portable.ps1 model <caminho do .gguf>"; return }
    if (-not (Test-Path $Model)) { Warn "arquivo não existe: $Model"; return }
    Stop-Axion
    Start-Sleep 1
    Start-Axion   # $Model vira AXION_MODEL (llama.dll vem no zip do portable)
  }
  "user"    {
    # cadastrar usuário: .\axion-portable.ps1 user <nome>  (senha pedida, sem eco)
    $name = $args[0]
    if (-not $name) { Warn "use: .\axion-portable.ps1 user <nome>"; return }
    & $exe --axion-dir $axdir --add-user $name
  }
}
