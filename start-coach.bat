@echo off
setlocal
title BullakKayn Coach (Local Server)
cd /d "%~dp0"

echo ============================================================
echo   BULLAKKAYN COACH — Modo Produccion Liviano (Windows)
echo ============================================================
echo.

if not exist ".next\standalone\server.js" (
  echo [1/2] Compilando version standalone por unica vez...
  call npm run build
  if errorlevel 1 (
    echo.
    echo [ERROR] Fallo la compilacion inicial. Revisa que Node.js este instalado.
    pause
    exit /b 1
  )
  echo.
)

set "PORT=3000"
set "HOSTNAME=127.0.0.1"
set "KAYN_DATA_DIR=%~dp0data"

echo Iniciando servidor local en http://127.0.0.1:3000 ...
echo IMPORTANTE: Al cerrar esta ventana (o presionar Ctrl+C) se detiene
echo             el servidor inmediatamente y se libera toda la memoria RAM.
echo.

REM Espera en segundo plano a que 127.0.0.1:3000 responda y abre ventana limpia estilo App
start "" /b powershell.exe -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 40; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/api/patch-data' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { break } } catch {}; Start-Sleep -Milliseconds 300 }; if (Get-Command msedge -ErrorAction SilentlyContinue) { Start-Process msedge '--app=http://127.0.0.1:3000' } elseif (Get-Command chrome -ErrorAction SilentlyContinue) { Start-Process chrome '--app=http://127.0.0.1:3000' } else { Start-Process 'http://127.0.0.1:3000' }"

REM Corre el servidor standalone en primer plano para liberar RAM al cerrar la consola
node ".next\standalone\server.js"
