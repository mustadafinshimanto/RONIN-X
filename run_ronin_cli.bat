@echo off
title RONIN-X CLI Agent
cd /d "%~dp0cli"
powershell -NoProfile -ExecutionPolicy Bypass -File "engine.ps1"
rem pause removed to avoid double prompt
