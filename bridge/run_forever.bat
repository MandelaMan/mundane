@echo off
REM Restart a Python script forever until this window is closed.
REM Usage: run_forever.bat "Window Title" script.py

setlocal
set "TITLE=%~1"
set "SCRIPT=%~2"
set "ROOT=%~dp0"
set "VENV_PY=%ROOT%.venv\Scripts\python.exe"

if "%SCRIPT%"=="" (
  echo Usage: run_forever.bat "Title" script.py
  exit /b 1
)

title %TITLE%
:loop
echo [%DATE% %TIME%] starting %SCRIPT%
"%VENV_PY%" -u "%ROOT%%SCRIPT%"
set "EC=%ERRORLEVEL%"
echo [%DATE% %TIME%] %SCRIPT% exited code=%EC% — restarting in 5s…
timeout /t 5 /nobreak >nul
goto loop
