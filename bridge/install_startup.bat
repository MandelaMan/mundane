@echo off
setlocal
REM Registers start_mundane.bat to run when you log into Windows.

set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "TARGET=%~dp0start_mundane.bat"
set "LINK=%STARTUP%\MundaneSignalCopier.bat"

if not exist "%TARGET%" (
  echo [mundane] ERROR: start_mundane.bat not found next to this script.
  pause
  exit /b 1
)

copy /Y "%TARGET%" "%LINK%" >nul
if errorlevel 1 (
  echo [mundane] ERROR: could not copy to Startup folder:
  echo   %STARTUP%
  pause
  exit /b 1
)

echo [mundane] Installed. On next Windows login this will run:
echo   %LINK%
echo.
echo To remove auto-start, delete that file from the Startup folder.
echo Or press Win+R, type: shell:startup
echo.
pause
endlocal
