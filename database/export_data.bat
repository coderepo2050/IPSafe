@echo off
echo ContextCraft Database Data Export
echo =================================
echo.

:: Check if Node.js is available
node --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js not found. Please install Node.js first.
    echo Download from: https://nodejs.org/
    pause
    exit /b 1
)

:: Navigate to the database directory
cd /d "%~dp0"

:: Run the export
echo Running data export...
node export_data.js

echo.
echo Export completed! Check contextcraft_data_export.sql
echo.
pause