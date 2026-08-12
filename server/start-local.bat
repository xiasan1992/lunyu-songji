@echo off
chcp 65001 >nul
title 论语诵记 - 本地服务
cd /d "%~dp0"

echo ========================================
echo   论语诵记 - 本地服务启动中...
echo ========================================

if not exist node_modules (
    echo 首次运行，正在安装依赖...
    call npm install
    if errorlevel 1 (
        echo 依赖安装失败！请确保已安装 Node.js
        pause
        exit /b 1
    )
)

echo.
echo 启动服务器...
echo 本机访问: http://localhost:3002
echo.
node server.js
pause