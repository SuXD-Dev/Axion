@echo off
REM Axion PORTÁVEL — dois cliques e abre. Dados ficam na própria pasta (data\),
REM nada em %USERPROFILE% nem %APPDATA%: pode carregar num pendrive.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0axion-portable.ps1" %*
