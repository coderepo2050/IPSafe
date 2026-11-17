@echo off
rem Packages the frontend. Examples:
rem   package-release.bat                 source zip for audit review
rem   package-release.bat -Build          source zip + npm ci + npm run build + build zip
rem   package-release.bat -Build -SkipInstall -SkipSource
rem See scripts\package-release.ps1 for all options.
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\package-release.ps1" %*
set RC=%ERRORLEVEL%
if "%~1"=="" pause
exit /b %RC%
