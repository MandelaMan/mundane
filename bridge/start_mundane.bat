@echo off
setlocal
REM Mundane — start MT5 + Telegram listener + MT5 bridge
REM Double-click this file, or let install_startup.bat register it for login.
REM Listener/bridge auto-restart if they crash (close their windows to stop).

set "ROOT=%~dp0"
set "VENV_PY=%ROOT%.venv\Scripts\python.exe"
set "MT5=C:\Program Files\Pepperstone KE MetaTrader 5 Terminal\terminal64.exe"
REM Point the Python API at the same terminal we launch (avoids IPC to wrong process)
set "MT5_PATH=%MT5%"

if not exist "%VENV_PY%" (
  echo [mundane] ERROR: venv not found at "%VENV_PY%"
  echo Run: cd bridge ^& python -m venv .venv ^& .venv\Scripts\activate ^& pip install -r requirements.txt
  pause
  exit /b 1
)

if not exist "%ROOT%.env" (
  echo [mundane] ERROR: missing "%ROOT%.env"
  pause
  exit /b 1
)

echo [mundane] Starting MetaTrader 5 (auto-login from .env)…
"%VENV_PY%" -u "%ROOT%launch_mt5.py"
if errorlevel 1 (
  echo [mundane] WARNING: could not launch MT5 — check MT5_PATH / credentials
)

REM Give MT5 time to finish booting + authorize before the bridge attaches
timeout /t 25 /nobreak >nul

echo [mundane] Starting Telegram listener (auto-restart)…
start "Mundane Telegram Listener" cmd /k ""%ROOT%run_forever.bat" "Mundane Telegram Listener" telegram_listener.py"

timeout /t 2 /nobreak >nul

echo [mundane] Starting MT5 bridge (auto-restart)…
start "Mundane MT5 Bridge" cmd /k ""%ROOT%run_forever.bat" "Mundane MT5 Bridge" mt5_bridge.py"

echo [mundane] Done. Two console windows should stay open.
echo Close those windows to stop listening / trading.
endlocal
