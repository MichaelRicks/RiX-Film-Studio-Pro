' Starts the dev copy of RiX with no console window. The work is in the .ps1 beside this file.
Dim folder
folder = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -File """ & folder & "\launch-fork-dev-hidden.ps1""", 0, False
