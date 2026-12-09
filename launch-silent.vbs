Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
projDir = fso.GetParentFolderName(WScript.ScriptFullName)
localApp = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%")
exePath = localApp & "\AntigravityIslandJoule\runtime\electron\electron.exe"

If fso.FileExists(exePath) Then
  shell.CurrentDirectory = projDir
  shell.Run """" & exePath & """ """ & projDir & """", 0, False
Else
  shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & projDir & "\launch.ps1""", 0, False
End If
