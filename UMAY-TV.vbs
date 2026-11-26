' UMAY TV - laptop icin canli TV programi baslaticisi
' 1) Yerel uygulama sunucusunu gizli baslatir (server.py: statik dosyalar + resmi yayin cozucu)
' 2) Ayri bir uygulama penceresinde (adres cubugu yok) acar

Option Explicit

Dim fso, sh, appDir, chrome, serverCmd, chromeCmd

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh  = CreateObject("WScript.Shell")

appDir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = appDir

chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
If Not fso.FileExists(chrome) Then
  chrome = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
End If

serverCmd = "cmd /c python """ & appDir & "\server.py"" 8797"
sh.Run serverCmd, 0, False
WScript.Sleep 1800

chromeCmd = """" & chrome & """ --app=http://127.0.0.1:8797/renderer/index.html " & _
            "--window-size=1500,940 --window-position=60,40 " & _
            "--disable-web-security --autoplay-policy=no-user-gesture-required " & _
            "--user-data-dir=""" & sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\UMAYTV"""
sh.Run chromeCmd, 1, False
