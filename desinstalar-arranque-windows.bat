@echo off
setlocal
powershell -NoProfile -Command "$startup = [Environment]::GetFolderPath('Startup'); $lnk = Join-Path $startup 'BullakKayn Coach.lnk'; if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host 'Listo: se quito el inicio automatico de Windows.' } else { Write-Host 'No habia acceso directo de inicio instalado.' }"
pause
