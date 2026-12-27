@echo off
chcp 65001 >nul
cd /d "%~dp0"
python "星河漫游.py"
if errorlevel 1 pause
