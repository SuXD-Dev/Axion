@echo off
REM Axion for Windows — dois cliques e abre.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0axion.ps1" %*
