@echo off
rem ===========================================================================
rem  start_services.bat - start Masthishq on Windows (double-clicking works too)
rem
rem  Starts Qdrant in Docker if .env points at a local one, then the backend
rem  (http://127.0.0.1:7860) and the frontend (http://localhost:5173), each in
rem  its own window, and opens the browser. Installs Python and npm packages
rem  the first time and whenever requirements.txt or package-lock.json change.
rem
rem  Options:
rem    -Restart        stop what is running from this folder, then start again
rem    -BackendOnly    only the backend          -FrontendOnly   only the frontend
rem    -Setup          reinstall Python and npm packages
rem    -NoReload       backend without auto-reload
rem    -NoBrowser      do not open the browser
rem
rem  Python: %MASTHISHQ_PYTHON% if set, else .venv\ or venv\ here, else a new .venv
rem  Stop everything with stop_services.bat
rem ===========================================================================
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start_services.ps1" %*
set "CODE=%ERRORLEVEL%"
rem Keep the window open when started by double-click, so the summary can be read.
echo %CMDCMDLINE% | "%SystemRoot%\System32\find.exe" /i "%~nx0" >nul && pause
exit /b %CODE%
