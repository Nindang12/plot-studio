@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PLOT_STUDIO_ROOT=%~dp0.."
echo Starting draw_outlayer Plot Studio at http://127.0.0.1:8765 ...
start "" "http://127.0.0.1:8765"
python backend\main.py
pause
