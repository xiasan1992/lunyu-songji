# ========== 论语诵记 - 服务器 + Ngrok 公网启动脚本 ==========
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ServerDir = $ScriptDir
Set-Location $ServerDir

Write-Host ""
Write-Host "  ===============================" -ForegroundColor Cyan
Write-Host "    论语诵记 - 公网服务启动" -ForegroundColor Cyan
Write-Host "  ===============================" -ForegroundColor Cyan
Write-Host ""

# ========== 1. 查找 ngrok ==========
$ngrokCandidates = @(
    "ngrok",
    "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe",
    "C:\Program Files\ngrok\ngrok.exe",
    "$env:LOCALAPPDATA\ngrok\ngrok.exe"
)
$ngrokExe = $null
foreach ($candidate in $ngrokCandidates) {
    $resolved = $null
    if ($candidate -eq "ngrok") {
        $cmd = Get-Command ngrok -ErrorAction SilentlyContinue
        if ($cmd) { $resolved = $cmd.Source }
    } else {
        $found = Get-Item $candidate -ErrorAction SilentlyContinue
        if ($found) { $resolved = $found.FullName }
    }
    if ($resolved) {
        # Test if it actually works
        try {
            $testResult = & $resolved "version" 2>&1
            if ($LASTEXITCODE -eq 0 -or $testResult -match "ngrok") {
                $ngrokExe = $resolved
                break
            }
        } catch {
            # Try next candidate
        }
    }
}

if (-not $ngrokExe) {
    Write-Host "[ERROR] 未找到 ngrok！" -ForegroundColor Red
    Write-Host ""
    Write-Host "请安装 ngrok:" -ForegroundColor Yellow
    Write-Host "  winget install ngrok.ngrok" -ForegroundColor White
    Write-Host ""
    Write-Host "安装后需要配置 authtoken (从 https://dashboard.ngrok.com 获取):" -ForegroundColor Yellow
    Write-Host '  ngrok config add-authtoken YOUR_TOKEN' -ForegroundColor White
    Write-Host ""
    Read-Host "按回车键退出"
    exit 1
}

Write-Host "[1/4] ngrok 已就绪: $ngrokExe" -ForegroundColor Green

# ========== 2. 安装依赖 ==========
if (-not (Test-Path "node_modules")) {
    Write-Host "[2/4] 首次运行，安装依赖..." -ForegroundColor Yellow
    npm install 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[ERROR] 依赖安装失败" -ForegroundColor Red
        Read-Host "按回车键退出"
        exit 1
    }
} else {
    Write-Host "[2/4] 依赖已就绪" -ForegroundColor Green
}

# ========== 3. 启动 Node 服务器 ==========
Write-Host "[3/4] 启动服务器 (端口 3002)..." -ForegroundColor Yellow

# 先停掉已有的 node server
Get-Process node -ErrorAction SilentlyContinue | Where-Object {
    $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($_.Id)").CommandLine
    $cmd -match "server.js" -and $cmd -match "论语"
} | ForEach-Object {
    Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
}

$serverProc = Start-Process -FilePath "node" -ArgumentList "server.js" -WindowStyle Hidden -PassThru
Start-Sleep -Seconds 2

# 验证服务器启动
try {
    $health = Invoke-RestMethod -Uri "http://localhost:3002/api/health" -TimeoutSec 5
    Write-Host "  服务器运行中: $($health.service)" -ForegroundColor Green
} catch {
    Write-Host "[ERROR] 服务器启动失败" -ForegroundColor Red
    Read-Host "按回车键退出"
    exit 1
}

# ========== 4. 启动 ngrok 隧道 ==========
Write-Host "[4/4] 启动 ngrok 公网隧道..." -ForegroundColor Yellow

# 先停掉已有的 ngrok
Get-Process ngrok -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1

# 启动 ngrok (http 隧道到 3002 端口)
$ngrokProc = Start-Process -FilePath $ngrokExe -ArgumentList "http", "3002", "--log=stdout" -WindowStyle Hidden -PassThru
Start-Sleep -Seconds 4

# 从 ngrok API 获取公网 URL
$publicUrl = $null
for ($i = 0; $i -lt 10; $i++) {
    try {
        $tunnels = Invoke-RestMethod -Uri "http://localhost:4040/api/tunnels" -TimeoutSec 3
        $httpTunnel = $tunnels.tunnels | Where-Object { $_.proto -eq "https" } | Select-Object -First 1
        if (-not $httpTunnel) {
            $httpTunnel = $tunnels.tunnels | Where-Object { $_.proto -eq "http" } | Select-Object -First 1
        }
        if ($httpTunnel) {
            $publicUrl = $httpTunnel.public_url
            break
        }
    } catch {}
    Start-Sleep -Seconds 1
}

if ($publicUrl) {
    Write-Host ""
    Write-Host "  ===============================" -ForegroundColor Green
    Write-Host "  ✅ 公网服务已启动！" -ForegroundColor Green
    Write-Host "  ===============================" -ForegroundColor Green
    Write-Host ""
    Write-Host "  公网地址: $publicUrl" -ForegroundColor Cyan -BackgroundColor DarkBlue
    Write-Host ""
    Write-Host "  本机访问: http://localhost:3002" -ForegroundColor White
    Write-Host ""
    Write-Host "  在任何设备的浏览器打开公网地址即可注册登录" -ForegroundColor Yellow
    Write-Host "  全球都可访问，无需额外配置" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "  按任意键停止服务..." -ForegroundColor Gray
    $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
} else {
    Write-Host "[WARNING] ngrok 隧道启动中，请稍后查看" -ForegroundColor Yellow
    Write-Host "  公网地址: https://console.ngrok.com/endpoints" -ForegroundColor White
    Write-Host ""
    Write-Host "  本机仍可访问: http://localhost:3002" -ForegroundColor White
    Write-Host ""
    Write-Host "  按任意键停止服务..." -ForegroundColor Gray
    $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
}

# 清理
Write-Host ""
Write-Host "正在停止服务..." -ForegroundColor Yellow
Stop-Process -Id $ngrokProc.Id -Force -ErrorAction SilentlyContinue
Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
Write-Host "已停止" -ForegroundColor Green