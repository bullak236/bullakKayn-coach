@echo off
setlocal
title BullakKayn Coach v2.0.0 (Local Server)
cd /d "%~dp0"

set "MINIMIZED=0"
if "%~1"=="--minimized" set "MINIMIZED=1"

echo ============================================================
echo   BULLAKKAYN COACH v2.0.0 - Asistente Local para Windows
echo ============================================================
echo.

REM 1. Verificar si Node.js esta instalado
where node >nul 2>nul
if errorlevel 1 (
  echo [ATENCION] No se encontro Node.js instalado en esta PC.
  echo.
  echo Para usar BullakKayn Coach segui estos pasos ^(solo se hace una vez^):
  echo   1. Entra a: https://nodejs.org
  echo   2. Descarga el boton verde que dice "LTS" ^(Recomendado^).
  echo   3. Abri el instalador y apreta "Siguiente -> Siguiente -> Instalar".
  echo   4. Cuando termine, volve a hacer doble clic en start-coach.bat.
  echo.
  pause
  exit /b 1
)

REM 2. Primera ejecucion: instalar dependencias si no existe node_modules
if not exist "node_modules\" (
  echo Primera instalacion detectada: descargando librerias ^(solo pasa una vez^)...
  echo Esto puede tardar entre 1 y 2 minutos segun tu internet.
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo [ERROR] No se pudieron descargar las librerias. Revisa tu conexion a internet e intenta de nuevo.
    pause
    exit /b 1
  )
  echo.
)

REM 3. Compilar modo produccion liviano si no existe .next\standalone\server.js
if not exist ".next\standalone\server.js" (
  echo Preparando la aplicacion por primera vez...
  echo.
  call npm run build
  if errorlevel 1 (
    echo.
    echo [ERROR] Fallo la preparacion inicial de la aplicacion.
    pause
    exit /b 1
  )
  echo.
)

set "PORT=3000"
set "HOSTNAME=127.0.0.1"
set "KAYN_PROJECT_ROOT=%~dp0"
set "KAYN_DATA_DIR=%~dp0data"

echo Iniciando BullakKayn Coach en http://127.0.0.1:3000 ...
echo IMPORTANTE: Al cerrar esta ventana ^(o presionar Ctrl+C^) se detiene
echo             el servidor inmediatamente y se libera toda la memoria RAM.
if not exist "%USERPROFILE%\Desktop\BullakKayn Coach.lnk" if not exist "%USERPROFILE%\OneDrive\Desktop\BullakKayn Coach.lnk" if not exist "%USERPROFILE%\OneDrive\Escritorio\BullakKayn Coach.lnk" (
  echo TIP: Ejecuta crear-acceso-directo.bat para tener el icono de BullakKayn en tu Escritorio.
)
echo.

REM Espera en segundo plano a que 127.0.0.1:3000 responda y abre ventana limpia estilo App (salvo --minimized)
if "%MINIMIZED%"=="0" (
  start "" /b powershell.exe -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 40; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/api/patch-data' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { break } } catch {}; Start-Sleep -Milliseconds 300 }; if (Get-Command msedge -ErrorAction SilentlyContinue) { Start-Process msedge '--app=http://127.0.0.1:3000' } elseif (Get-Command chrome -ErrorAction SilentlyContinue) { Start-Process chrome '--app=http://127.0.0.1:3000' } else { Start-Process 'http://127.0.0.1:3000' }"
) else (
  echo Modo minimizado activo: servidor listo para captura automatica sin abrir ventana.
)

REM Corre el servidor standalone en primer plano para liberar RAM al cerrar la consola
node ".next\standalone\server.js"
