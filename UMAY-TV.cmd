@echo off
rem UMAY TV - laptop icin canli TV programi
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo Electron bulunamadi. Klasorde "npm install" calistirin.
  pause
  exit /b 1
)
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0"
exit
