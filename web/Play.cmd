@echo off
setlocal
cd /d "%~dp0"
if exist "%LOCALAPPDATA%\mise\installs\node\22.22.0\node.exe" (
  "%LOCALAPPDATA%\mise\installs\node\22.22.0\node.exe" play.mjs
) else (
  node play.mjs
)
if errorlevel 1 pause
