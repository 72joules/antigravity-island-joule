param(
  [switch]$Detached,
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

if ($Detached) {
  # 升级或重装时先温和结束旧实例，避免单实例锁拦截新版代码
  Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -like '*AntigravityIslandJoule*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 400

  # 供 AI Agent 非交互子进程会话脱离拉起桌面 GUI（无需管理员权限，执行后自动删除临时任务）
  $taskName = "TempLaunch_AIJ_$PID"
  $vbs = Join-Path $ProjectDir 'launch-silent.vbs'
  if (-not $ExtraArgs -and (Test-Path $vbs)) {
    $tr = "wscript.exe `"$vbs`""
  } else {
    $extraJoined = if ($ExtraArgs) { ' ' + ($ExtraArgs -join ' ') } else { '' }
    $tr = "`"$ElectronExe`" `"$ProjectDir`"$extraJoined"
  }
  schtasks /Create /TN $taskName /TR $tr /SC ONCE /ST 23:59 /RL LIMITED /IT /F | Out-Null
  schtasks /Run /TN $taskName | Out-Null
  Start-Sleep -Seconds 2
  schtasks /Delete /TN $taskName /F | Out-Null
  exit 0
}

$argList = @("`"$ProjectDir`"")
if ($ExtraArgs) {
  $argList += $ExtraArgs
}

Start-Process -FilePath $ElectronExe -ArgumentList $argList -WorkingDirectory $ProjectDir
