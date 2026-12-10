@echo off
setlocal
cd /d "%~dp0"
title IdleHub

rem 1) Precisa do Node.js (so uma vez no computador).
where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo  O IdleHub precisa do Node.js, que nao esta instalado neste computador.
  echo  Vou abrir o site: baixe a versao "LTS", instale e depois abra o IdleHub.cmd de novo.
  echo.
  start "" "https://nodejs.org/pt"
  pause
  exit /b 1
)
node -e "process.exit(+process.versions.node.split('.')[0] < 22 ? 1 : 0)"
if errorlevel 1 (
  echo.
  echo  Seu Node.js e antigo demais. O IdleHub precisa do Node.js 22 ou mais novo.
  echo  Vou abrir o site: baixe a versao "LTS", instale por cima e abra o IdleHub.cmd de novo.
  echo.
  start "" "https://nodejs.org/pt"
  pause
  exit /b 1
)

rem 2) Na primeira vez, baixa o que falta (o Electron, uns 100 MB). Demora alguns minutos.
if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo  Primeira vez: baixando o que o IdleHub precisa. Isso leva alguns minutos, nao feche esta janela.
  echo.
  call npm install --no-fund --no-audit
  rem Plano B: em PCs sem o Visual C++ da Microsoft o npm nao baixa o Electron; este script baixa direto.
  if not exist "node_modules\electron\dist\electron.exe" node scripts\get-electron.js
  if not exist "node_modules\electron\dist\electron.exe" (
    echo.
    echo  Nao consegui baixar. Confira a internet e abra o IdleHub.cmd de novo.
    pause
    exit /b 1
  )
)

rem 3) Cria (uma vez) o IdleHub.exe com o icone do IdleHub; se der errado, abre pelo electron.exe mesmo.
node scripts\brand-exe.js >nul 2>&1
if exist "node_modules\electron\dist\IdleHub.exe" (
  start "" "node_modules\electron\dist\IdleHub.exe" .
) else (
  start "" "node_modules\electron\dist\electron.exe" .
)
