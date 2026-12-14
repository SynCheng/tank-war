param(
  [switch]$Rebuild,
  [switch]$Stop,
  [switch]$NoBrowser,
  [int]$Port = 3001
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

function Get-ListeningPids([int]$TargetPort) {
  try {
    $conns = Get-NetTCPConnection -LocalPort $TargetPort -State Listen -ErrorAction SilentlyContinue
    if ($conns) {
      return @($conns | Select-Object -ExpandProperty OwningProcess -Unique)
    }
  } catch {}
  return @()
}

function Stop-ServerOnPort([int]$TargetPort) {
  $pids = Get-ListeningPids $TargetPort
  if ($pids.Count -eq 0) {
    Write-Host "当前没有运行中的 Tank War 服务（端口 $TargetPort 空闲）。" -ForegroundColor Yellow
    return
  }
  foreach ($procId in $pids) {
    try {
      Stop-Process -Id $procId -Force -ErrorAction Stop
      Write-Host "已停止进程 PID=$procId（端口 $TargetPort）。" -ForegroundColor Green
    } catch {
      Write-Host "无法停止进程 PID=$procId：$($_.Exception.Message)" -ForegroundColor Red
    }
  }
}

function Get-LanIps {
  try {
    return @(
      Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object {
          $_.IPAddress -notlike '127.*' -and
          $_.IPAddress -notlike '169.254.*' -and
          $_.PrefixOrigin -ne 'WellKnown'
        } |
        Select-Object -ExpandProperty IPAddress -Unique
    )
  } catch {
    return @()
  }
}

function Wait-ForServer([int]$TargetPort, $Process, [int]$TimeoutSec = 20) {
  $url = "http://127.0.0.1:$TargetPort/api/health"
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  $wc = New-Object System.Net.WebClient
  $wc.Proxy = $null
  try {
    while ((Get-Date) -lt $deadline) {
      if ($Process -and $Process.HasExited) {
        return $false
      }
      try {
        $body = $wc.DownloadString($url)
        if ($body -like '*"ok":true*') {
          return $true
        }
      } catch {}
      Start-Sleep -Milliseconds 200
    }
    return $false
  } finally {
    $wc.Dispose()
  }
}

Write-Host ""
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "        Tank War · 策略自走棋坦克大战 启动器" -ForegroundColor Yellow
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host ""

if ($Stop) {
  Stop-ServerOnPort $Port
  Write-Host ""
  Start-Sleep -Seconds 2
  exit 0
}

# 1. Check Node.js
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "[错误] 未检测到 Node.js，请先安装 Node.js (https://nodejs.org/)。" -ForegroundColor Red
  Read-Host "按回车键退出"
  exit 1
}

# 2. If Rebuild requested, stop any existing server first
if ($Rebuild) {
  $existing = Get-ListeningPids $Port
  if ($existing.Count -gt 0) {
    Write-Host "[重建] 正在停止旧服务..." -ForegroundColor Yellow
    Stop-ServerOnPort $Port
    Start-Sleep -Milliseconds 500
  }
}

# 3. Check if already running (not rebuilding)
$runningPids = Get-ListeningPids $Port
if (-not $Rebuild -and $runningPids.Count -gt 0) {
  Write-Host "[提示] 检测到游戏服务已在运行（端口 $Port），正在直接打开浏览器..." -ForegroundColor Green
  if (-not $NoBrowser) {
    Start-Process "http://localhost:$Port"
  }
  Start-Sleep -Seconds 2
  exit 0
}

# 4. Install dependencies if node_modules missing
if (-not (Test-Path (Join-Path $RootDir "node_modules"))) {
  Write-Host "[1/3] 首次启动，正在安装依赖..." -ForegroundColor Cyan
  npm install
  if ($LASTEXITCODE -ne 0) {
    Write-Host "[错误] 依赖安装失败。" -ForegroundColor Red
    Read-Host "按回车键退出"
    exit 1
  }
}

# 5. Build if dist missing or Rebuild flag set
$serverEntry = Join-Path $RootDir "server\dist\index.js"
$clientEntry = Join-Path $RootDir "client\dist\index.html"
if ($Rebuild -or -not (Test-Path $serverEntry) -or -not (Test-Path $clientEntry)) {
  Write-Host "[2/3] 正在编译构建游戏..." -ForegroundColor Cyan
  npm run build
  if ($LASTEXITCODE -ne 0) {
    Write-Host "[错误] 编译构建失败。" -ForegroundColor Red
    Read-Host "按回车键退出"
    exit 1
  }
}

# 6. Start server process
Write-Host "[启动] 正在启动 Tank War 服务端（端口 $Port）..." -ForegroundColor Cyan
$env:PORT = "$Port"
$serverProc = Start-Process -FilePath "node" -ArgumentList "`"$serverEntry`"" -WorkingDirectory $RootDir -PassThru -NoNewWindow

try {
  $ready = Wait-ForServer -TargetPort $Port -Process $serverProc -TimeoutSec 20
  if (-not $ready) {
    Write-Host "[错误] 服务端启动超时，请检查端口 $Port 是否被其他程序占用。" -ForegroundColor Red
    if (-not $serverProc.HasExited) { Stop-Process -Id $serverProc.Id -Force }
    Read-Host "按回车键退出"
    exit 1
  }

  $localUrl = "http://localhost:$Port"
  $lanIps = Get-LanIps

  Write-Host ""
  Write-Host "游戏服务已就绪！" -ForegroundColor Green
  Write-Host "  本机游玩地址：$localUrl" -ForegroundColor White
  foreach ($ip in $lanIps) {
    Write-Host "  局域网联机地址：http://${ip}:$Port" -ForegroundColor Yellow
  }
  Write-Host ""
  Write-Host "提示：保持此窗口开启即可游玩；关闭此窗口将自动停止游戏服务。" -ForegroundColor Gray
  Write-Host ""

  if (-not $NoBrowser) {
    Start-Process $localUrl
  }

  Wait-Process -Id $serverProc.Id
} finally {
  if ($serverProc -and -not $serverProc.HasExited) {
    Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
  }
}
