@echo off
setlocal
set "SCRIPT=%~dp0agy-hook.js"

if defined AIJ_NODE_EXE (
  if exist "%AIJ_NODE_EXE%" (
    "%AIJ_NODE_EXE%" "%SCRIPT%"
    exit /b 0
  )
)

where node >nul 2>nul
if %errorlevel%==0 (
  node "%SCRIPT%"
  exit /b 0
)

if exist "%ProgramFiles%\nodejs\node.exe" (
  "%ProgramFiles%\nodejs\node.exe" "%SCRIPT%"
  exit /b 0
)

if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" (
  "%LOCALAPPDATA%\Programs\nodejs\node.exe" "%SCRIPT%"
  exit /b 0
)

if exist "%~dp0runtime-electron.txt" (
  set /p "ELEC_EXE="<"%~dp0runtime-electron.txt"
)

if defined ELEC_EXE (
  if exist "%ELEC_EXE%" (
    set "ELECTRON_RUN_AS_NODE=1"
    "%ELEC_EXE%" "%SCRIPT%"
    exit /b 0
  )
)

if exist "%LOCALAPPDATA%\AntigravityIslandJoule\runtime\electron\electron.exe" (
  set "ELECTRON_RUN_AS_NODE=1"
  "%LOCALAPPDATA%\AntigravityIslandJoule\runtime\electron\electron.exe" "%SCRIPT%"
  exit /b 0
)

echo {}
exit /b 0
