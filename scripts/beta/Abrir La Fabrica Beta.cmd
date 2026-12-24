@echo off
title La Fabrica Beta
cd /d "%~dp0"
where node >nul 2>nul || (echo Falta Node.js: instalalo desde nodejs.org y vuelve a abrir esto. & pause & exit /b 1)
node servidor.mjs
if errorlevel 1 pause
