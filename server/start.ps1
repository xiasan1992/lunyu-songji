# 论语诵记 - 同步服务启动脚本
$ErrorActionPreference = "Stop"
$serverDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $serverDir

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  论语诵记 - 同步服务启动中..." -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

if (-not (Test-Path "node_modules")) {
    Write-Host "首次运行，正在安装依赖..." -ForegroundColor Yellow
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Host "依赖安装失败！请确保已安装 Node.js" -ForegroundColor Red
        Read-Host "按回车键退出"
        exit 1
    }
}

Write-Host ""
Write-Host "启动服务器..." -ForegroundColor Green
node server.js