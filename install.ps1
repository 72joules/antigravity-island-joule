param(
  [string]$ElectronVersion = '35.1.5',
  [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeDir = Join-Path $env:LOCALAPPDATA 'AntigravityIslandJoule\runtime\electron'
$ElectronExe = Join-Path $RuntimeDir 'electron.exe'

if (-not (Test-Path $ElectronExe)) {
  $cacheDir = Join-Path $env:LOCALAPPDATA 'electron\Cache'
  $cacheZip = Get-ChildItem -Path $cacheDir -Filter 'electron-*.zip' -ErrorAction SilentlyContinue |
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
        Invoke-WebRequest -Uri $u -OutFile $tmpZip -UseBasicParsing -TimeoutSec 20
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
if (-not $NoLaunch) {
  & (Join-Path $ProjectDir 'launch.ps1')
}
