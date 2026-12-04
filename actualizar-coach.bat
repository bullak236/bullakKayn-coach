@echo off
setlocal
title BullakKayn Coach - Actualizador Automatico
cd /d "%~dp0"

echo ============================================================
echo   BULLAKKAYN COACH - Actualizador en 1 Clic
echo ============================================================
echo.
echo IMPORTANTE: Si tenes BullakKayn Coach abierto, cerra su ventana antes de continuar.
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ATENCION] No se encontro Node.js instalado en esta PC.
  echo Descarga e instala la version LTS desde https://nodejs.org y volve a intentar.
  echo.
  pause
  exit /b 1
)

REM Bloque parentizado en memoria para evitar re-lectura del .bat si el archivo se actualiza a si mismo
(
  if exist ".git\" (
    echo [1/3] Repositorio Git detectado: descargando cambios desde GitHub...
    git pull origin main
    if errorlevel 1 (
      echo.
      echo [ERROR] No se pudo ejecutar git pull. Verifica que no tengas cambios locales sin guardar o tu conexion.
      pause
      exit /b 1
    )
  ) else (
    echo [1/3] Descargando ultima version desde GitHub ^(conservando tu configuracion y cache local^)...
    powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = 'Stop'; [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $destRoot = (Get-Location).Path; $tmpDir = Join-Path $env:TEMP ('bullakkayn-upd-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null; try { $zipPath = Join-Path $tmpDir 'main.zip'; Invoke-WebRequest -Uri 'https://github.com/bullak236/bullakKayn-coach/archive/refs/heads/main.zip' -OutFile $zipPath -UseBasicParsing; Expand-Archive -Path $zipPath -DestinationPath $tmpDir -Force; $extracted = Get-ChildItem -Path $tmpDir -Directory | Select-Object -First 1; if (-not $extracted) { throw 'No se pudo extraer el paquete ZIP.' }; foreach ($item in Get-ChildItem -Path $extracted.FullName -Force) { if ($item.Name -in @('.env', '.env.local', 'node_modules', '.next')) { continue }; if ($item.Name -eq 'data') { New-Item -ItemType Directory -Path (Join-Path $destRoot 'data') -Force | Out-Null; foreach ($dItem in Get-ChildItem -Path $item.FullName -Force) { if ($dItem.Name -in @('cache', 'lcu-config.json')) { continue }; Copy-Item -Path $dItem.FullName -Destination (Join-Path $destRoot 'data') -Recurse -Force } } else { Copy-Item -Path $item.FullName -Destination $destRoot -Recurse -Force } } } finally { Remove-Item -Path $tmpDir -Recurse -Force -ErrorAction SilentlyContinue }"
    if errorlevel 1 (
      echo.
      echo [ERROR] Fallo la descarga del paquete desde GitHub. Verifica tu conexion a internet.
      pause
      exit /b 1
    )
  )

  echo.
  echo [2/3] Verificando librerias...
  call npm install
  if errorlevel 1 (
    echo.
    echo [ERROR] Fallo npm install durante la actualizacion.
    pause
    exit /b 1
  )

  echo.
  echo [3/3] Recompilando version optimizada standalone...
  call npm run build
  if errorlevel 1 (
    echo.
    echo [ERROR] Fallo npm run build durante la actualizacion.
    pause
    exit /b 1
  )

  echo.
  echo ============================================================
  echo   ¡BullakKayn Coach actualizado! Ya podes abrir start-coach.bat
  echo ============================================================
  echo.
  pause
  exit /b 0
)
