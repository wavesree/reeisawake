# Reeisawake for Windows: the system tray icon (the eyes). By Reema A A Awad. MIT License.
# It runs the same 'reeisawake' program as the Mac app, so both always agree.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$Bin = Join-Path $env:USERPROFILE ".reeisawake\bin"
$py = (Get-Command pythonw -ErrorAction SilentlyContinue); if (-not $py) { $py = Get-Command python }
$Python = $py.Source

function Rw([string[]]$a) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo $Python
  $psi.Arguments = "`"$Bin\reeisawake`" " + (($a | ForEach-Object { "`"$_`"" }) -join " ")
  $psi.RedirectStandardOutput = $true; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
  $p = [System.Diagnostics.Process]::Start($psi); $out = $p.StandardOutput.ReadToEnd(); $p.WaitForExit(); return $out
}

# Draw the eyes: open (awake), heavy lids (low battery), closed (normal sleep), wide (alert)
function Eyes([string]$mood) {
  $bmp = New-Object System.Drawing.Bitmap 32, 32
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode = "AntiAlias"; $g.Clear([System.Drawing.Color]::Transparent)
  $ink = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), 2.2
  $fill = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
  foreach ($x in 2, 17) {
    if ($mood -eq "asleep" -or $mood -eq "paused") { $g.DrawArc($ink, $x, 10, 13, 10, 20, 140); continue }
    $h = if ($mood -eq "alert") { 24 } else { 20 }
    $g.DrawEllipse($ink, $x, (16 - $h / 2), 13, $h)
    $g.FillEllipse($fill, ($x + 4), 14, 6, 6)
    if ($mood -eq "sleepy") { $g.FillRectangle($fill, $x, 6, 13, 9) }
  }
  $g.Dispose(); return [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
}

$icon = New-Object System.Windows.Forms.NotifyIcon
$icon.Icon = Eyes "asleep"; $icon.Visible = $true; $icon.Text = "Reeisawake"
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$status = $menu.Items.Add("Reeisawake"); $status.Enabled = $false
[void]$menu.Items.Add("-")
function Item($label, [string[]]$cmd) {
  $i = $menu.Items.Add($label)
  $i.add_Click({ $o = Rw $cmd; $icon.ShowBalloonTip(3000, "Reeisawake", (($o -split "`n")[0]), "None"); Refresh }.GetNewClosure())
}
Item "Stay awake" @("stay")
Item "Stay awake for 2 hours" @("stay", "2")
Item "Stop staying awake" @("stopstay")
Item "Sleep now" @("sleep")
Item "Lock screen" @("lock")
Item "Ready for Claude?" @("ready")
Item "Pause / resume" @("pause")
Item "Security score" @("score")
Item "Send phone remote link to Telegram" @("remote")
Item "PANIC: deny all, lock, sleep" @("panic")
Item "Step-by-step guide" @("guide")
Item "Report a problem" @("support")
Item "Feedback (we're in user testing)" @("feedback")
Item "What's new" @("whats-new")
[void]$menu.Items.Add("-")
$quit = $menu.Items.Add("Quit"); $quit.add_Click({ $icon.Visible = $false; [System.Windows.Forms.Application]::Exit() })
$icon.ContextMenuStrip = $menu

function Refresh {
  try {
    $s = (Rw @("state")) | ConvertFrom-Json
    $icon.Icon = Eyes $s.mood
    $why = if ($s.holding) { "Staying awake ($($s.reason))" } else { "Normal sleep" }
    $status.Text = "$why · battery $($s.battery)%"
    $icon.Text = ("Reeisawake: " + $why).Substring(0, [Math]::Min(63, ("Reeisawake: " + $why).Length))
  } catch { $status.Text = "Reeisawake isn't running" }
}
$t = New-Object System.Windows.Forms.Timer; $t.Interval = 15000; $t.add_Tick({ Refresh }); $t.Start()
$w = New-Object System.Windows.Forms.Timer; $w.Interval = 60000; $w.add_Tick({ Rw @("watchdog") | Out-Null }); $w.Start()
Refresh
[System.Windows.Forms.Application]::Run()
