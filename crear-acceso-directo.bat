@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   BullakKayn Coach - Acceso Directo
echo ============================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$root = (Get-Location).Path; " ^
  "$desktop = [Environment]::GetFolderPath('Desktop'); " ^
  "$lnkPath = Join-Path $desktop 'BullakKayn Coach.lnk'; " ^
  "$shell = New-Object -ComObject WScript.Shell; " ^
  "$sc = $shell.CreateShortcut($lnkPath); " ^
  "$sc.TargetPath = Join-Path $root 'start-coach.bat'; " ^
  "$sc.WorkingDirectory = $root; " ^
  "$sc.IconLocation = (Join-Path $root 'public\bullakkayn.ico') + ',0'; " ^
  "$sc.Description = 'BullakKayn Coach - Asistente tactico de Kayn'; " ^
  "$sc.Save(); " ^
  "if (-not (Test-Path $lnkPath)) { exit 1 }"

if errorlevel 1 (
  echo [ERROR] No se pudo crear el acceso directo en el Escritorio.
  echo.
  pause
  exit /b 1
)

echo ¡Listo! Ya tenes el acceso directo de BullakKayn Coach con su icono en tu Escritorio.
echo.
pause
