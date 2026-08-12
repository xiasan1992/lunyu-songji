@echo off
chcp 65001 >nul
title 论语诵记 - 公网服务
cd /d "%~dp0"

powershell -ExecutionPolicy Bypass -File "%~dp0start-ngrok.ps1"

if errorlevel 1 (
    echo.
    echo 启动失败，请检查上方错误信息
    pause
)