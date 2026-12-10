@echo off
cd /d "%~dp0"
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npm run dist
echo.
echo Instalador pronto na pasta dist.
pause
