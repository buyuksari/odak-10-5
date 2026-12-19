Option Explicit
Dim shell, files, mode, logPath, quote, command, exitCode
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
shell.CurrentDirectory = files.GetParentFolderName(WScript.ScriptFullName)
mode = ""
If WScript.Arguments.Count > 0 Then
  If WScript.Arguments(0) = "--open" Then mode = " --open"
End If
logPath = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Odak105\persistent-demo\launcher.log"
quote = Chr(34)
command = "cmd.exe /d /c node --env-file=.env.gemini.local backend\persistent-demo.mjs" & mode & " >> " & quote & logPath & quote & " 2>&1"
exitCode = shell.Run(command, 0, True)
WScript.Quit exitCode
