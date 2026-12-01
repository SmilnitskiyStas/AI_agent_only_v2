# Agent System — tray app (Windows). Starts with Windows (see install-tray.ps1), checks every few hours
# whether registered projects are behind the library and whether a newer library release exists,
# and shows a notification. Click the icon / notification to open the management UI.
# Needs only Windows PowerShell 5.1 and Node.js. It never commits or publishes anything.
param([int]$CheckHours = 6, [switch]$Once)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$cli = Join-Path $root 'scripts\agent-system.mjs'
$stateDir = Join-Path $env:USERPROFILE '.agent-system'
$stateFile = Join-Path $stateDir 'tray-state.json'
$startupLnk = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\Agent System.lnk'
New-Item -ItemType Directory -Force -Path $stateDir | Out-Null

# one instance only
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\AgentSystemTray', [ref]$createdNew)
if (-not $createdNew -and -not $Once) { exit 0 }

function Invoke-Cli([string[]]$CliArgs) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'node'
    $psi.Arguments = (@('"' + $cli + '"') + $CliArgs) -join ' '
    $psi.WorkingDirectory = $root
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
    try {
        $p = [System.Diagnostics.Process]::Start($psi)
        $out = $p.StandardOutput.ReadToEnd()
        [void]$p.StandardError.ReadToEnd()
        [void]$p.WaitForExit(60000)
        return @{ Code = $p.ExitCode; Out = $out }
    } catch {
        return @{ Code = -1; Out = '' }
    }
}

function New-StatusIcon([string]$Color) {
    $bmp = New-Object System.Drawing.Bitmap 16, 16
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($Color))
    $g.FillEllipse($brush, 1, 1, 14, 14)
    $g.DrawEllipse((New-Object System.Drawing.Pen ([System.Drawing.Color]::White), 1), 1, 1, 13, 13)
    $g.Dispose(); $brush.Dispose()
    return [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
}

$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = New-StatusIcon '#9aa0a6'
$notify.Text = 'Agent System'
$notify.Visible = $true

$script:uiProc = $null
$script:last = $null

function Open-Ui {
    if ($script:uiProc -and -not $script:uiProc.HasExited) { try { $script:uiProc.Kill() } catch {} }
    $script:uiProc = Start-Process -FilePath 'node' -ArgumentList @('"' + $cli + '"', 'ui', '--port', '4777') -WorkingDirectory $root -WindowStyle Hidden -PassThru
}

function Get-State {
    if (Test-Path $stateFile) { try { return Get-Content $stateFile -Raw | ConvertFrom-Json } catch {} }
    return [pscustomobject]@{ signature = '' }
}

function Invoke-Check([bool]$Manual) {
    $r = Invoke-Cli @('check', '--json')
    $old = $notify.Icon
    if ($r.Code -ne 0 -or -not $r.Out) {
        $notify.Icon = New-StatusIcon '#9aa0a6'
        $notify.Text = 'Agent System: перевірка не вдалась'
        $script:statusItem.Text = 'Перевірка не вдалась (Node встановлено?)'
        if ($Manual) { $notify.ShowBalloonTip(5000, 'Agent System', 'Не вдалось виконати перевірку. Перевірте, що Node.js встановлено.', 'Warning') }
        return
    }
    $c = $r.Out | ConvertFrom-Json
    $script:last = $c
    $lines = @()
    if ($c.appUpdate) { $lines += "Вийшла нова версія застосунку: $($c.latestRemote) (у вас $($c.library))." }
    if ($c.outdated.Count -gt 0) { $lines += "Проєктів до оновлення: $($c.outdated.Count) — $((($c.outdated | ForEach-Object { $_.name }) -join ', '))." }
    $attention = $lines.Count -gt 0
    $notify.Icon = New-StatusIcon ($(if ($attention) { '#f59e0b' } else { '#22c55e' }))
    $short = if ($attention) { ($lines -join ' ') } else { "Усе актуально (v$($c.library), проєктів: $($c.total))" }
    $notify.Text = ('Agent System: ' + $short).Substring(0, [Math]::Min(63, ('Agent System: ' + $short).Length))
    $script:statusItem.Text = $short
    $script:updateAppItem.Visible = [bool]$c.appUpdate
    $script:updateAppItem.Text = "Оновити застосунок до v$($c.latestRemote)"
    if ($old) { $old.Dispose() }

    $signature = "app:$($c.latestRemote)|" + (($c.outdated | ForEach-Object { "$($_.name)@$($_.version)" }) -join ',') + "|lib:$($c.library)"
    $prev = (Get-State).signature
    if ($attention -and ($Manual -or $signature -ne $prev)) {
        $notify.ShowBalloonTip(15000, 'Agent System', ($lines -join "`n") + "`nНатисніть, щоб відкрити.", 'Info')
    } elseif ($Manual -and -not $attention) {
        $notify.ShowBalloonTip(5000, 'Agent System', $short, 'Info')
    }
    @{ signature = $signature; checked = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content -Path $stateFile -Encoding UTF8
}

function Test-Autostart { return (Test-Path $startupLnk) }
function Set-Autostart([bool]$On) {
    if ($On) {
        $sh = New-Object -ComObject WScript.Shell
        $l = $sh.CreateShortcut($startupLnk)
        $l.TargetPath = (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe')
        $l.Arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $PSCommandPath + '"'
        $l.WorkingDirectory = $root
        $l.Description = 'Agent System tray'
        $l.Save()
    } elseif (Test-Path $startupLnk) { Remove-Item $startupLnk -Force }
}

# menu
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$script:statusItem = $menu.Items.Add('Перевірка…'); $script:statusItem.Enabled = $false
[void]$menu.Items.Add('-')
$openItem = $menu.Items.Add('Відкрити інтерфейс'); $openItem.Font = New-Object System.Drawing.Font($menu.Font, [System.Drawing.FontStyle]::Bold)
$script:updateAppItem = $menu.Items.Add('Оновити застосунок'); $script:updateAppItem.Visible = $false
$checkItem = $menu.Items.Add('Перевірити зараз')
[void]$menu.Items.Add('-')
$autoItem = New-Object System.Windows.Forms.ToolStripMenuItem 'Запускати разом з Windows'
$autoItem.CheckOnClick = $true; $autoItem.Checked = (Test-Autostart)
[void]$menu.Items.Add($autoItem)
$exitItem = $menu.Items.Add('Вийти')
$notify.ContextMenuStrip = $menu

$openItem.add_Click({ Open-Ui })
$notify.add_DoubleClick({ Open-Ui })
$notify.add_BalloonTipClicked({ Open-Ui })
$checkItem.add_Click({ Invoke-Check $true })
$autoItem.add_Click({ Set-Autostart $autoItem.Checked })
$script:updateAppItem.add_Click({
    $r = Invoke-Cli @('self-update')
    if ($r.Code -eq 0) { $notify.ShowBalloonTip(8000, 'Agent System', 'Застосунок оновлено. Тепер оновіть проєкти в інтерфейсі.', 'Info') }
    else { $notify.ShowBalloonTip(10000, 'Agent System', "Не вдалось оновити (є незакомічені зміни в папці бібліотеки?).`n" + (($r.Out -split "`n" | Select-Object -Last 2) -join ' '), 'Warning') }
    Invoke-Check $false
})
$exitItem.add_Click({
    if ($script:uiProc -and -not $script:uiProc.HasExited) { try { $script:uiProc.Kill() } catch {} }
    $notify.Visible = $false; $notify.Dispose()
    [System.Windows.Forms.Application]::Exit()
})

if ($Once) { Invoke-Check $true; Write-Output $script:statusItem.Text; $notify.Visible = $false; $notify.Dispose(); exit 0 }

# first check shortly after login (network may not be up yet), then periodically
$first = New-Object System.Windows.Forms.Timer
$first.Interval = 20000
$first.add_Tick({ $first.Stop(); Invoke-Check $false })
$first.Start()
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = [int]([TimeSpan]::FromHours($CheckHours).TotalMilliseconds)
$timer.add_Tick({ Invoke-Check $false })
$timer.Start()

[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()
