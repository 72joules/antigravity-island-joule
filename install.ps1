param(
  [string]$ElectronVersion = '44.12.2',
  [switch]$NoLaunch,
  [switch]$ForceUpdate
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeDir = Join-Path $env:LOCALAPPDATA 'AntigravityIslandJoule\runtime\electron'
$ElectronExe = Join-Path $RuntimeDir 'electron.exe'
$VersionFile = Join-Path $RuntimeDir 'version'

$needsInstall = $ForceUpdate -or (-not (Test-Path $ElectronExe))
if (-not $needsInstall -and (Test-Path $VersionFile)) {
  $curVer = (Get-Content -Path $VersionFile -Raw -ErrorAction SilentlyContinue).Trim().TrimStart('v')
  $major = 0
  if ($curVer -match '^(\d+)\.') { $major = [int]$Matches[1] }
  # Electron 35.x 在 Windows 11 上存在透明无框窗口 DWM 边框回归，低于 44 自动升级
  if ($major -gt 0 -and $major -lt 44) {
    Write-Host "检测到旧版 Electron (v$curVer)，正在升级至 v$ElectronVersion 以修复 Windows 11 透明边框..." -ForegroundColor Yellow
    Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.ExecutablePath -like '*AntigravityIslandJoule*' } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 500
    Remove-Item -Path $RuntimeDir -Recurse -Force -ErrorAction SilentlyContinue
    $needsInstall = $true
  }
}

if ($needsInstall) {
  $cacheDir = Join-Path $env:LOCALAPPDATA 'electron\Cache'
  $cacheZip = Get-ChildItem -Path $cacheDir -Filter 'electron-v4*.zip' -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

  New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null

  if ($cacheZip) {
    Write-Host "复用本地 Electron 缓存：$($cacheZip.Name)" -ForegroundColor Cyan
    Expand-Archive -Path $cacheZip.FullName -DestinationPath $RuntimeDir -Force
  } else {
    $zipName = "electron-v$ElectronVersion-win32-x64.zip"
    $tmpZip = Join-Path $env:TEMP $zipName
    $urls = @(
      "https://github.com/electron/electron/releases/download/v$ElectronVersion/$zipName",
      "https://npmmirror.com/mirrors/electron/$ElectronVersion/$zipName"
    )
    $downloaded = $false
    foreach ($u in $urls) {
      try {
        Write-Host "正在下载 Electron v$ElectronVersion ($u) ..." -ForegroundColor Cyan
        Invoke-WebRequest -Uri $u -OutFile $tmpZip -UseBasicParsing -TimeoutSec 25
        if ((Test-Path $tmpZip) -and ((Get-Item $tmpZip).Length -gt 20MB)) {
          $downloaded = $true
          break
        }
      } catch {
        Write-Warning "从 $u 下载失败，切换备用镜像..."
        Remove-Item -Path $tmpZip -Force -ErrorAction SilentlyContinue
      }
    }
    if (-not $downloaded) {
      Write-Error "Electron 运行时下载失败，请检查网络或手动下载 $zipName 解压到 $RuntimeDir"
      exit 1
    }
    Write-Host "正在解压到 $RuntimeDir ..." -ForegroundColor Cyan
    Expand-Archive -Path $tmpZip -DestinationPath $RuntimeDir -Force
    Remove-Item -Path $tmpZip -Force -ErrorAction SilentlyContinue
  }
}

Write-Host "Antigravity Island Joule 环境就绪！" -ForegroundColor Green
Write-Host "[上手提示] 屏幕顶边 / Alt+Shift+I 唤出 · 左键展开 5h/7d 额度大卡 · 右键进入设置（可一键开「开机自启」）。" -ForegroundColor Cyan

# 静默检查 agy CLI：已安装则不啰嗦；未安装则温和提示并说明好处（不阻塞灵动岛运行）
$agyLocal = Join-Path $env:LOCALAPPDATA 'agy\bin\agy.exe'
$hasAgy = (Test-Path $agyLocal) -or ($null -ne (Get-Command 'agy' -ErrorAction SilentlyContinue))
if (-not $hasAgy) {
  Write-Host ""
  Write-Host "[提示] 未检测到 Antigravity CLI (agy)，当前实时任务进度与哈基米动画已可正常使用，但 5h / 7d 剩余额度暂无法同步。" -ForegroundColor Yellow
  Write-Host "       建议安装并登录 agy CLI，安装后可解锁 5h / 7d 实时剩余额度、重置倒计时与 <=20% 柔红预警。" -ForegroundColor Yellow
}

if (-not $NoLaunch) {
  & (Join-Path $ProjectDir 'launch.ps1')
}
