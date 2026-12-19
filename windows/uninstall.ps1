# Reeisawake for Windows: uninstall. Puts the lid setting back and removes everything.
$Base = Join-Path $env:USERPROFILE ".reeisawake"
$Bin  = Join-Path $Base "bin"
$py = (Get-Command python -ErrorAction SilentlyContinue); if (-not $py) { $py = Get-Command py }
if (Test-Path (Join-Path $Bin "reeisawake")) { & $py.Source (Join-Path $Bin "reeisawake") remove-hooks; & $py.Source (Join-Path $Bin "reeisawake") release | Out-Null }
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like "*\.reeisawake\bin\*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Remove-Item (Join-Path ([Environment]::GetFolderPath("Startup")) "Reeisawake.vbs") -ErrorAction SilentlyContinue
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
[Environment]::SetEnvironmentVariable("Path", (($userPath -split ";") | Where-Object { $_ -notlike "*\.reeisawake\bin*" }) -join ";", "User")
Remove-Item $Bin -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "Reeisawake removed. Your settings and audit log are still in $Base (delete the folder if you like)."
