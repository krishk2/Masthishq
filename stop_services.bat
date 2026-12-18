@echo off
rem ===========================================================================
rem  stop_services.bat - stop the Masthishq services started by start_services.bat
rem  from this folder: the backend and frontend windows, anything Python/Node still
rem  holding ports 7860/5173, and the Qdrant Docker container if the start script
rem  started it. Other programs on those ports are never killed.
rem
rem  Options: -BackendOnly, -FrontendOnly
rem ===========================================================================
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start_services.ps1" -Stop %*
set "CODE=%ERRORLEVEL%"
echo %CMDCMDLINE% | "%SystemRoot%\System32\find.exe" /i "%~nx0" >nul && pause
exit /b %CODE%
