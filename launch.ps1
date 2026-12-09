param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$ExtraArgs
)

$ErrorActionPreference = 'Stop'
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeDir = Join-Path $env:LOCALAPPDATA 'AntigravityIslandJoule\runtime\electron'
$ElectronExe = Join-Path $RuntimeDir 'electron.exe'

if (-not (Test-Path $ElectronExe)) {
  $cacheDir = Join-Path $env:LOCALAPPDATA 'electron\Cache'
  $cacheZip = Get-ChildItem -Path $cacheDir -Filter 'electron-*.zip' -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

  if ($cacheZip) {
    New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null
    Expand-Archive -Path $cacheZip.FullName -DestinationPath $RuntimeDir -Force
  } else {
    Write-Error "未找到本地 Electron 运行时：$ElectronExe。请先运行 .\install.ps1 自动下载 Electron 运行时。"
    exit 1
  }
}

$argList = @("`"$ProjectDir`"")
if ($ExtraArgs) {
  $argList += $ExtraArgs
}

Start-Process -FilePath $ElectronExe -ArgumentList $argList -WorkingDirectory $ProjectDir
