param([ValidateSet('Install','Watch','Uninstall','Restart')][string]$Action = 'Install')
$ErrorActionPreference = 'Stop'
$installRoot = Join-Path $env:LOCALAPPDATA 'CodexSeasonalTouches'
$codexProfile = Join-Path $env:APPDATA 'Codex\web\Codex'
$startupLink = Join-Path ([Environment]::GetFolderPath('Startup')) 'Codex Seasonal Touches.lnk'
$node = (Get-Command node.exe -ErrorAction Stop).Source
$installedScript = Join-Path $installRoot 'adapters\codex\startup.ps1'
$aliasPath = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\chatgpt-desktop.exe'
$log = Join-Path $installRoot 'startup.log'
function Write-Log($message) { Add-Content -LiteralPath $log -Value "$(Get-Date -Format o) $message" }
function Get-MainApps {
    Get-CimInstance Win32_Process -Filter "Name='ChatGPT.exe'" | Where-Object {
        $_.ExecutablePath -like '*\WindowsApps\OpenAI.Codex_*\app\ChatGPT.exe' -and $_.CommandLine -notmatch '(?:^|\s)--type='
    }
}
function Test-Endpoint {
    try {
        $lines = Get-Content -LiteralPath (Join-Path $codexProfile 'DevToolsActivePort') -ErrorAction Stop
        if ($lines[0] -notmatch '^\d+$' -or $lines[1] -notmatch '^/devtools/browser/[\w-]+$') { return $false }
        $port = [int]$lines[0]
        if ($port -lt 1 -or $port -gt 65535) { return $false }
        $version = Invoke-RestMethod -Uri "http://127.0.0.1:$port/json/version" -TimeoutSec 2
        return ([uri]$version.webSocketDebuggerUrl).AbsolutePath -eq $lines[1]
    } catch { return $false }
}
function Restart-App($app) {
    Write-Log "Restarting Codex PID $($app.ProcessId) with loopback debugging and its original profile"
    $process = Get-Process -Id $app.ProcessId -ErrorAction SilentlyContinue
    if ($process) { $null = $process.CloseMainWindow() }
    for ($i=0; $i -lt 8 -and (Get-Process -Id $app.ProcessId -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
    if (Get-Process -Id $app.ProcessId -ErrorAction SilentlyContinue) { Stop-Process -Id $app.ProcessId -Force }
    Start-Sleep -Milliseconds 500
    $launchArgs = @('--remote-debugging-port=0','--remote-debugging-address=127.0.0.1',('"--user-data-dir='+$codexProfile+'"'))
    try { Start-Process -FilePath $app.ExecutablePath -ArgumentList $launchArgs }
    catch { Start-Process -FilePath $aliasPath -ArgumentList $launchArgs }
}
function Stop-Monitor {
    $pidPath = Join-Path $installRoot 'monitor.pid'
    if (Test-Path -LiteralPath $pidPath) {
        $monitorId = [int](Get-Content -LiteralPath $pidPath)
        $process = Get-CimInstance Win32_Process -Filter "ProcessId=$monitorId" -ErrorAction SilentlyContinue
        if ($process -and $process.CommandLine -like "*$installedScript*" -and $process.CommandLine -like '*-Action Watch*') { Stop-Process -Id $monitorId -ErrorAction SilentlyContinue }
    }
    $watcherPath = Join-Path $installRoot 'watcher.pid'
    if (Test-Path -LiteralPath $watcherPath) {
        $watcherId = [int](Get-Content -LiteralPath $watcherPath)
        $process = Get-CimInstance Win32_Process -Filter "ProcessId=$watcherId" -ErrorAction SilentlyContinue
        if ($process -and $process.CommandLine -like '*adapters/codex/cli.mjs*' -and $process.CommandLine -like '*--respect-disabled*') { Stop-Process -Id $watcherId -ErrorAction SilentlyContinue }
    }
}
if ($Action -eq 'Install') {
    $repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
    New-Item -ItemType Directory -Path $installRoot -Force | Out-Null
    Stop-Monitor
    foreach ($file in @('adapters/codex/cli.mjs','adapters/codex/renderer.mjs','adapters/codex/snow-world.mjs','adapters/codex/snow-scene.mjs','adapters/codex/startup.ps1','tools/cdp.mjs','dist/seasonal-touches.iife.js')) {
        $destination = Join-Path $installRoot $file
        New-Item -ItemType Directory -Path (Split-Path $destination) -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $repo $file) -Destination $destination -Force
    }
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($startupLink)
    $shortcut.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$installedScript`" -Action Watch"
    $shortcut.WorkingDirectory = $installRoot
    $shortcut.Save()
    Start-Process -FilePath $shortcut.TargetPath -ArgumentList $shortcut.Arguments -WindowStyle Hidden
    Write-Output "Installed startup monitor: $startupLink"
    exit
}
if ($Action -eq 'Uninstall') {
    Stop-Monitor
    if (Test-Path -LiteralPath $startupLink) { Remove-Item -LiteralPath $startupLink }
    if (Test-Endpoint) { & $node (Join-Path $installRoot 'adapters\codex\cli.mjs') remove --user-data-dir $codexProfile }
    Write-Output 'Startup monitor disabled.'
    exit
}
if ($Action -eq 'Restart') {
    $app = Get-MainApps | Where-Object { $_.CommandLine -notmatch '--remote-debugging-port' } | Select-Object -First 1
    if ($app) { Restart-App $app }
    exit
}
$mutex = New-Object System.Threading.Mutex($false, 'Local\CodexSeasonalTouchesStartup')
if (-not $mutex.WaitOne(0)) { $mutex.Dispose(); exit }
$watcher = $null
$tried = @{}
$started = Get-Date
try {
    Set-Content -LiteralPath (Join-Path $installRoot 'monitor.pid') -Value $PID
    Write-Log 'Startup monitor running; waiting for Codex'
    while ($true) {
        if (Test-Endpoint) {
            if (-not $watcher -or $watcher.HasExited) {
                $watcher = Start-Process -FilePath $node -ArgumentList @('adapters/codex/cli.mjs','watch','--respect-disabled','--user-data-dir',('"'+$codexProfile+'"')) -WorkingDirectory $installRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $installRoot 'watcher.out.log') -RedirectStandardError (Join-Path $installRoot 'watcher.err.log') -PassThru
                Set-Content -LiteralPath (Join-Path $installRoot 'watcher.pid') -Value $watcher.Id
                Write-Log "Attached watcher PID $($watcher.Id)"
            }
        } else {
            if ($watcher -and -not $watcher.HasExited) { Stop-Process -Id $watcher.Id -ErrorAction SilentlyContinue; $watcher = $null }
            $app = Get-MainApps | Where-Object { $_.CommandLine -notmatch '--remote-debugging-port' -and $_.CreationDate -ge $started.AddSeconds(-45) -and -not $tried.ContainsKey($_.ProcessId) } | Select-Object -First 1
            if ($app) {
                $tried[$app.ProcessId] = $true
                try { Restart-App $app } catch { Write-Log "Restart failed: $($_.Exception.Message)" }
                Start-Sleep -Seconds 5
            }
        }
        Start-Sleep -Seconds 2
    }
} finally {
    if ($watcher -and -not $watcher.HasExited) { Stop-Process -Id $watcher.Id -ErrorAction SilentlyContinue }
    $mutex.ReleaseMutex(); $mutex.Dispose()
}
