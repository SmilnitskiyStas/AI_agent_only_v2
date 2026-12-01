# Install / remove the Agent System tray app.
#   powershell -ExecutionPolicy Bypass -File tray\install-tray.ps1            # autostart + start now
#   powershell -ExecutionPolicy Bypass -File tray\install-tray.ps1 -Remove     # remove autostart and stop
param([switch]$Remove)

$tray = Join-Path $PSScriptRoot 'agent-system-tray.ps1'
$lnk = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\Agent System.lnk'
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

if ($Remove) {
    if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Output 'Автозапуск вимкнено.' }
    Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*agent-system-tray.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    Write-Output 'Застосунок у треї зупинено.'
    exit 0
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Error 'Node.js не знайдено в PATH — встановіть його і повторіть.'; exit 1 }

$sh = New-Object -ComObject WScript.Shell
$l = $sh.CreateShortcut($lnk)
$l.TargetPath = $ps
$l.Arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $tray + '"'
$l.WorkingDirectory = Split-Path -Parent $PSScriptRoot
$l.Description = 'Agent System tray'
$l.Save()
Write-Output "Автозапуск увімкнено: $lnk"

Start-Process -FilePath $ps -ArgumentList @('-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $tray + '"'))
Write-Output 'Застосунок запущено — шукайте круглу іконку біля годинника (може бути в прихованих значках ^).'
