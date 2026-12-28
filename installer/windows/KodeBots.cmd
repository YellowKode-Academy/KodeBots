@echo off
rem Starts the KodeBots of this folder, with the Node.js that came with it. For the copy that is
rem not installed: unpack the whole zip first, then open this file.
title KodeBots
if not exist "%~dp0runtime\node.exe" goto :packed
"%~dp0runtime\node.exe" "%~dp0bin\kodebots.mjs" --from-icon %*
if errorlevel 1 pause
exit /b
:packed
echo KodeBots is still inside the zip file. Unpack the whole zip first (right-click it, "Extract All"), then open KodeBots.cmd in the new folder.
echo KodeBots sigue dentro del archivo zip. Descomprime todo el zip primero (clic derecho, "Extraer todo") y abre KodeBots.cmd en la carpeta nueva.
echo O KodeBots ainda esta dentro do arquivo zip. Descompacte o zip inteiro primeiro (botao direito, "Extrair Tudo") e abra KodeBots.cmd na pasta nova.
pause
