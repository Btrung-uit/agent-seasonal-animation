<#
.SYNOPSIS
  Invoke a named UI element in a window through UI Automation (no focus stealing,
  no coordinates).

.EXAMPLE
  powershell -File scripts/uia-invoke.ps1 -ProcessName "DeepSeek Harness" -ElementName "新会话"
#>
param(
  [Parameter(Mandatory = $true)][string]$ProcessName,
  [Parameter(Mandatory = $true)][string]$ElementName,
  [int]$TimeoutSec = 10
)

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

$proc = Get-Process -Name $ProcessName -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) { throw "no window for '$ProcessName'" }

$root = [System.Windows.Automation.AutomationElement]::FromHandle($proc.MainWindowHandle)
$deadline = (Get-Date).AddSeconds($TimeoutSec)
$el = $null
while (-not $el -and (Get-Date) -lt $deadline) {
  $cond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::NameProperty, $ElementName)
  $el = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
  if (-not $el) { Start-Sleep -Milliseconds 500 }
}
if (-not $el) { throw "element '$ElementName' not found" }

$pattern = $null
if ($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
  $pattern.Invoke()
  Write-Output "invoked '$ElementName' (InvokePattern)"
} elseif ($el.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pattern)) {
  $pattern.Select()
  Write-Output "selected '$ElementName' (SelectionItemPattern)"
} else {
  $r = $el.Current.BoundingRectangle
  Write-Output "found '$ElementName' but it has no invokable pattern; rect=$($r.X),$($r.Y) $($r.Width)x$($r.Height)"
  exit 1
}
