Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
projDir = fso.GetParentFolderName(WScript.ScriptFullName)
localApp = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%")
exePath = localApp & "\AntigravityIslandJoule\runtime\electron\electron.exe"

If fso.FileExists(exePath) Then
  shell.CurrentDirectory = projDir
  shell.Run """" & exePath & """ """ & projDir & """", 0, False
Else
  ' 首次无运行时则弹出可见窗口下载 Electron，完成后自动拉起灵动岛
  shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & projDir & "\install.ps1""", 1, False
End If
