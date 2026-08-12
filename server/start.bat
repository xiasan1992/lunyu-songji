@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ========================================
echo   论语诵记 - 同步服务启动中...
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
node server.js
pause