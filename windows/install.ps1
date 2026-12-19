# Reeisawake for Windows: installer. By Reema A A Awad (github.com/wavesree). MIT License.
# Run in PowerShell from the reeisawake folder:   powershell -ExecutionPolicy Bypass -File windows\install.ps1
# No admin rights needed: the lid setting is changed for your own user only, and put back when Reeisawake stops.
param([switch]$Quiet)
$ErrorActionPreference = "Stop"
$Src  = Split-Path -Parent $PSScriptRoot
$Base = Join-Path $env:USERPROFILE ".reeisawake"
$Bin  = Join-Path $Base "bin"
function Ok($m)   { Write-Host "  [ok] $m" -ForegroundColor Green }
function Say($m)  { Write-Host "`n$m" -ForegroundColor Cyan }

Say "Reeisawake for Windows"
$py = (Get-Command python -ErrorAction SilentlyContinue)
if (-not $py) { $py = (Get-Command py -ErrorAction SilentlyContinue) }
if (-not $py) { throw "Python 3 is needed. Install it from the Microsoft Store (search 'Python 3.12') and run this again." }
$Python = $py.Source
# Reject the Microsoft Store stub (python.exe that only opens the Store)
$pyCheck = & $Python -c "import sys; print(sys.executable)" 2>$null
if (-not $pyCheck -or $LASTEXITCODE -ne 0) { throw "That python is the Microsoft Store stub. Install Python 3.12 from python.org or the Store, then run this again." }
$PythonW = Join-Path (Split-Path $Python) "pythonw.exe"
if (-not (Test-Path $PythonW)) { $PythonW = $Python }

# Stop an old daemon/tray before replacing files (reinstall/update)
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like "*\.reeisawake\bin\*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Force -Path $Bin, (Join-Path $Base "state"), (Join-Path $Base "logs") | Out-Null
Copy-Item (Join-Path $Src "reeisawake") (Join-Path $Bin "reeisawake") -Force
Copy-Item (Join-Path $PSScriptRoot "tray.ps1") (Join-Path $Bin "tray.ps1") -Force
# a small "reeisawake" command for Terminal / PowerShell
Set-Content -Path (Join-Path $Bin "reeisawake.cmd") -Value "@`"$Python`" `"%USERPROFILE%\.reeisawake\bin\reeisawake`" %*" -Encoding ASCII
Ok "Program copied to $Bin"

& $Python (Join-Path $Bin "reeisawake") init | Out-Null
& $Python (Join-Path $Bin "reeisawake") config source_dir $Src | Out-Null

# Start at login, hidden (Startup folder, no admin rights needed)
$Startup = [Environment]::GetFolderPath("Startup")
$vbs = @"
Set sh = CreateObject("WScript.Shell")
sh.Run """$PythonW"" ""$Bin\reeisawake"" daemon", 0, False
sh.Run "powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ""$Bin\tray.ps1""", 0, False
"@
Set-Content -Path (Join-Path $Startup "Reeisawake.vbs") -Value $vbs -Encoding ASCII
Ok "Starts by itself when you sign in"

if (-not $env:CI) {
  Start-Process wscript.exe -ArgumentList "`"$(Join-Path $Startup 'Reeisawake.vbs')`""
  Ok "Started: look for the eyes in the system tray (bottom right, maybe under the ^ arrow)"
}

$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($userPath -notlike "*\.reeisawake\bin*") {
  [Environment]::SetEnvironmentVariable("Path", "$userPath;$Bin", "User")
  Ok "Added the 'reeisawake' command (open a new terminal to use it)"
}

& $Python (Join-Path $Bin "reeisawake") setup-hooks
& $Python (Join-Path $Bin "reeisawake") agent-apps on | Out-Null
Ok "Agent hooks set up (Claude, Codex, Grok, Muse where installed)"
& $Python (Join-Path $Bin "reeisawake") integrity record | Out-Null
Say "Done! Open Claude, Codex, Grok or Muse, close the lid, and keep using your agents from your phone."
Write-Host "Phone alerts: reeisawake pair   (or reeisawake setup telegram)"
