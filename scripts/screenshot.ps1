# Launch the app, wait for its window, capture a screenshot (smoke test).
param(
  [string]$Exe = 'D:\04project\workbench\src-tauri\target\release\workbench.exe',
  [string]$Out = 'D:\04project\workbench\.tmp\shot.png',
  [int]$WaitSeconds = 8
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WbWin32 {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@

[WbWin32]::SetProcessDPIAware() | Out-Null

$proc = Start-Process -FilePath $Exe -PassThru
$deadline = (Get-Date).AddSeconds($WaitSeconds)
do {
  Start-Sleep -Milliseconds 400
  $proc.Refresh()
} while ($proc.MainWindowHandle -eq 0 -and (Get-Date) -lt $deadline -and -not $proc.HasExited)

if ($proc.HasExited) { throw ("process exited, code=" + $proc.ExitCode) }
if ($proc.MainWindowHandle -eq 0) { throw "window did not appear" }

$handle = $proc.MainWindowHandle
[WbWin32]::ShowWindow($handle, 9) | Out-Null
[WbWin32]::SetForegroundWindow($handle) | Out-Null
Start-Sleep -Milliseconds 1500

$rect = New-Object WbWin32+RECT
[WbWin32]::GetWindowRect($handle, [ref]$rect) | Out-Null
$width = $rect.Right - $rect.Left
$height = $rect.Bottom - $rect.Top

$bitmap = New-Object System.Drawing.Bitmap $width, $height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size)
$graphics.Dispose()
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Out) | Out-Null
$bitmap.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bitmap.Dispose()

Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
Write-Host ("saved: {0} ({1}x{2})" -f $Out, $width, $height)
