@echo off
setlocal
cd /d "%~dp0"
title SpotDown

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [ERRO] Node.js nao encontrado. Instale o Node.js 18+ em https://nodejs.org
  echo.
  pause
  exit /b 1
)

where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo [AVISO] ffmpeg nao encontrado no PATH. Instale o ffmpeg ou defina SPOTDOWN_FFMPEG.
)

echo.
echo  SpotDown - servidor em http://127.0.0.1:3000
echo  Para parar: feche esta janela ou aperte Ctrl+C.
echo.

start "" /min powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 1200; Start-Process 'http://127.0.0.1:3000'" 2>nul

node server.js

echo.
echo O servidor do SpotDown parou.
pause
