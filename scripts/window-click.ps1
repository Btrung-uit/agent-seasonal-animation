<#
.SYNOPSIS
  Click at a window-relative coordinate in a window (optionally moving the window
  to a known position first so the coordinates are predictable).

.EXAMPLE
  powershell -File scripts/window-click.ps1 -ProcessName "DeepSeek Harness" -X 188 -Y 166
#>
param(
  [Parameter(Mandatory = $true)][string]$ProcessName,
  [int]$X = 0,
  [int]$Y = 0,
  [int]$MoveX = 40,
  [int]$MoveY = 40,
  [switch]$NoMove
)

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinClick {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, IntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
}
"@

# Physical pixels from here on, so coordinates taken from a DPI-aware capture map 1:1.
[WinClick]::SetProcessDPIAware() | Out-Null

$proc = Get-Process -Name $ProcessName -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) { throw "no window for '$ProcessName'" }
$h = $proc.MainWindowHandle

$rect = New-Object WinClick+RECT
[WinClick]::GetWindowRect($h, [ref]$rect) | Out-Null
$w = $rect.Right - $rect.Left
$hh = $rect.Bottom - $rect.Top

if (-not $NoMove) {
  [WinClick]::ShowWindow($h, 9) | Out-Null   # SW_RESTORE
  [WinClick]::MoveWindow($h, $MoveX, $MoveY, $w, $hh, $true) | Out-Null
  Start-Sleep -Milliseconds 400
  [WinClick]::GetWindowRect($h, [ref]$rect) | Out-Null
}

[WinClick]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 400

$sx = $rect.Left + $X
$sy = $rect.Top + $Y
[WinClick]::SetCursorPos($sx, $sy) | Out-Null
Start-Sleep -Milliseconds 200
[WinClick]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)   # LEFTDOWN
[WinClick]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)   # LEFTUP
Write-Output "clicked ($X,$Y) in $($proc.ProcessName) -> screen ($sx,$sy); window at ($($rect.Left),$($rect.Top)) ${w}x${hh}"
