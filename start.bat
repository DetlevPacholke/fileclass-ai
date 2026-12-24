@echo off
chcp 65001 >nul
cd /d "%~dp0"
title FileClassAI
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js fehlt. Bitte Version 22.13 oder neuer von https://nodejs.org installieren.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Pakete werden einmalig geladen ...
  call npm ci --ignore-scripts
  if errorlevel 1 goto fehler
)
if not exist dist\index.html (
  echo Oberfläche wird erstellt ...
  call npm run build
  if errorlevel 1 goto fehler
)
echo Beenden mit Strg+C oder durch Schließen dieses Fensters.
call npm start
if errorlevel 1 goto fehler
exit /b 0
:fehler
echo.
echo FileClassAI wurde beendet oder konnte nicht starten. Hinweise stehen oben.
pause
exit /b 1
