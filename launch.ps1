param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$ExtraArgs
)

$ErrorActionPreference = 'Stop'
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeDir = Join-Path $env:LOCALAPPDATA 'AntigravityIslandJoule\runtime\electron'
$ElectronExe = Join-Path $RuntimeDir 'electron.exe'

if (-not (Test-Path $ElectronExe)) {
  & (Join-Path $ProjectDir 'install.ps1') -NoLaunch
}

if (-not (Test-Path $ElectronExe)) {
  Write-Error "Electron 运行时准备失败：$ElectronExe"
  exit 1
}

$argList = @("`"$ProjectDir`"")
if ($ExtraArgs) {
  $argList += $ExtraArgs
}

Start-Process -FilePath $ElectronExe -ArgumentList $argList -WorkingDirectory $ProjectDir
