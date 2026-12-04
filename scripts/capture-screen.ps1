<#
.SYNOPSIS
  Capture the desktop (or one window) to a PNG. Read-only: it copies what is
  already on screen and writes one image file.

.EXAMPLE
  powershell -File scripts/capture-screen.ps1 -Out docs/screenshots/dsh-client.png
  powershell -File scripts/capture-screen.ps1 -ProcessName "DeepSeek Harness" -Out shot.png
#>
param(
  [string]$Out = "docs/screenshots/screen.png",
  [string]$ProcessName = "",
  [switch]$Maximize,
  [switch]$PrintWindow,
  [int]$DelayMs = 900
)

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinCapture {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
}
"@

# Without this, coordinates and bitmaps are in logical (DPI-scaled) units.
[WinCapture]::SetProcessDPIAware() | Out-Null

if ($ProcessName) {
  $proc = Get-Process -Name $ProcessName -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($proc) {
    if ($PrintWindow) {
      # Render the window itself, even when another window is in front of it.
      $rect = New-Object WinCapture+RECT
      [WinCapture]::GetWindowRect($proc.MainWindowHandle, [ref]$rect) | Out-Null
      $w = $rect.Right - $rect.Left
      $h = $rect.Bottom - $rect.Top
      Start-Sleep -Milliseconds $DelayMs
      $bmp = New-Object System.Drawing.Bitmap($w, $h)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $hdc = $g.GetHdc()
      $ok = [WinCapture]::PrintWindow($proc.MainWindowHandle, $hdc, 2)   # PW_RENDERFULLCONTENT
      $g.ReleaseHdc($hdc)
      $dir = Split-Path -Parent $Out
      if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
      $full = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $Out))
      $bmp.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
      $g.Dispose(); $bmp.Dispose()
      Write-Output "saved $full ($w x $h, PrintWindow=$ok) from $($proc.ProcessName)"
      exit 0
    }
    if ($Maximize) {
      [WinCapture]::ShowWindow($proc.MainWindowHandle, 3) | Out-Null   # SW_MAXIMIZE
    } else {
      [WinCapture]::ShowWindow($proc.MainWindowHandle, 9) | Out-Null   # SW_RESTORE
    }
    [WinCapture]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null
    Write-Output "focused: $($proc.ProcessName) ($($proc.MainWindowTitle))"
  } else {
    Write-Output "no window found for '$ProcessName'; capturing the full screen"
  }
}

Start-Sleep -Milliseconds $DelayMs

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Left, $bounds.Top, 0, 0, $bmp.Size)

$dir = Split-Path -Parent $Out
if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$full = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $Out))
$bmp.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output "saved $full ($($bounds.Width) x $($bounds.Height))"
