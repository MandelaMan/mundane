@echo off
setlocal
set "LINK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\MundaneSignalCopier.bat"
if exist "%LINK%" (
  del "%LINK%"
  echo [mundane] Removed auto-start: %LINK%
) else (
  echo [mundane] No startup entry found.
)
pause
endlocal
