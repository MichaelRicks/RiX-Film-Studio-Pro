# Runs launch-fork-dev.cmd out of sight, with a small "starting" note until the RiX window appears.
# What the console would have shown goes to a log. RiX still stops everything itself when it is closed.
param(
    [string]$Launcher = (Join-Path $PSScriptRoot 'launch-fork-dev.cmd'),
    [string]$Log = (Join-Path $env:LOCALAPPDATA 'LTXDesktopMikeDev\logs\dev-launcher.log'),
    [int]$TimeoutSeconds = 240
)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
Add-Type -Namespace RiX -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
'@
$repo = Split-Path $PSScriptRoot -Parent

# The installed RiX has the same window title, so go by where the program runs from.
function Get-RixWindow {
    Get-Process electron -ErrorAction SilentlyContinue |
        Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -like "$repo\node_modules\*" } |
        Select-Object -First 1
}
function Show-Note([string]$text, [string]$icon = 'Information') {
    [void][System.Windows.Forms.MessageBox]::Show($text, 'RiX Film Studio Pro DEV', 'OK', $icon)
}

$open = Get-RixWindow
if ($open) {
    if ([RiX.Win]::IsIconic($open.MainWindowHandle)) { [void][RiX.Win]::ShowWindow($open.MainWindowHandle, 9) }
    [void][RiX.Win]::SetForegroundWindow($open.MainWindowHandle)
    exit
}
if (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue) {
    Show-Note 'RiX DEV is already starting. Give it a minute to appear.'
    exit
}

New-Item -ItemType Directory -Force (Split-Path $Log) | Out-Null
# Input from nul, so the "press any key" at the end of the launcher can't wait forever unseen.
$run = Start-Process cmd.exe -ArgumentList "/d /s /c `"`"$Launcher`" <nul >`"$Log`" 2>&1`"" -WindowStyle Hidden -PassThru

$form = New-Object System.Windows.Forms.Form -Property @{
    Text = 'RiX DEV'; FormBorderStyle = 'None'; StartPosition = 'CenterScreen'; TopMost = $true; ShowInTaskbar = $false
    ClientSize = New-Object System.Drawing.Size(340, 92); BackColor = [System.Drawing.Color]::FromArgb(22, 22, 27)
}
$label = New-Object System.Windows.Forms.Label -Property @{
    Text = "RiX is starting$([char]0x2026)"; Dock = 'Top'; Height = 58; TextAlign = 'MiddleCenter'
    ForeColor = [System.Drawing.Color]::White; Font = New-Object System.Drawing.Font('Segoe UI Semibold', 13)
}
$bar = New-Object System.Windows.Forms.ProgressBar -Property @{ Style = 'Marquee'; Left = 30; Top = 62; Width = 280; Height = 8; MarqueeAnimationSpeed = 30 }
$form.Controls.AddRange(@($bar, $label))

$script:result = 'timeout'
$started = Get-Date
$timer = New-Object System.Windows.Forms.Timer -Property @{ Interval = 500 }
$timer.Add_Tick({
    if (Get-RixWindow) { $script:result = 'open' }
    elseif ($run.HasExited) { $script:result = 'failed' }
    elseif (((Get-Date) - $started).TotalSeconds -lt $TimeoutSeconds) { return }
    $timer.Stop(); $form.Close()
})
$timer.Start()
[void]$form.ShowDialog()

if ($script:result -eq 'failed') {
    $tail = (Get-Content $Log -Tail 12 -ErrorAction SilentlyContinue | ForEach-Object { $_ -replace '\x1b\[[0-9;]*m', '' } | Where-Object { $_.Trim() }) -join "`n"
    Show-Note "RiX DEV could not start.`n`n$tail`n`nFull log:`n$Log" 'Error'
} elseif ($script:result -eq 'timeout') {
    Show-Note "RiX DEV is taking unusually long to start. It may still appear.`n`nLog:`n$Log" 'Warning'
}
