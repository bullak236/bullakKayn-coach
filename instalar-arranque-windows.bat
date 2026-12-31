@echo off
setlocal
powershell -NoProfile -Command "$startup = [Environment]::GetFolderPath('Startup'); $lnk = Join-Path $startup 'BullakKayn Coach.lnk'; $ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut($lnk); $s.TargetPath = '%~dp0start-coach.bat'; $s.Arguments = '--minimized'; $s.WorkingDirectory = '%~dp0'; $s.WindowStyle = 7; $s.IconLocation = '%~dp0public\bullakkayn.ico,0'; $s.Description = 'BullakKayn Coach (modo captura silenciosa)'; $s.Save(); Write-Host 'Listo: BullakKayn Coach se iniciara minimizado con Windows.'"
pause
