# UI smoke test: drive the app with real mouse/keyboard input and capture screenshots.
param(
  [string]$Exe = 'D:\04project\workbench\src-tauri\target\release\workbench.exe',
  [string]$DataDir = 'D:\04project\workbench\.tmp\ui',
  [string]$OutDir = 'D:\04project\workbench\.tmp\ui-shots'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WbUi {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, int dx, int dy, int data, IntPtr extra);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr w, IntPtr l);
}
"@

[WbUi]::SetProcessDPIAware() | Out-Null
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$env:WORKBENCH_DATA_DIR = $DataDir
$env:WEBVIEW2_USER_DATA_FOLDER = 'D:\04project\workbench\.tmp\webview'

Get-Process workbench, msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400

$proc = Start-Process -FilePath $Exe -PassThru
$deadline = (Get-Date).AddSeconds(15)
do {
  Start-Sleep -Milliseconds 300
  $proc.Refresh()
} while ($proc.MainWindowHandle -eq 0 -and (Get-Date) -lt $deadline -and -not $proc.HasExited)
if ($proc.MainWindowHandle -eq 0) { throw 'window did not appear' }

$hwnd = $proc.MainWindowHandle
[WbUi]::ShowWindow($hwnd, 9) | Out-Null
[WbUi]::SetForegroundWindow($hwnd) | Out-Null

function Get-Rect {
  $r = New-Object WbUi+RECT
  [WbUi]::GetWindowRect($hwnd, [ref]$r) | Out-Null
  return $r
}

function Save-Shot([string]$name) {
  Start-Sleep -Milliseconds 500
  $r = Get-Rect
  $w = $r.Right - $r.Left
  $h = $r.Bottom - $r.Top
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.Left, $r.Top, 0, 0, $bmp.Size)
  $g.Dispose()
  $path = Join-Path $OutDir ($name + '.png')
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Host ("shot: " + $path)
}

function Invoke-Click([int]$dx, [int]$dy) {
  $r = Get-Rect
  [WbUi]::SetCursorPos($r.Left + $dx, $r.Top + $dy) | Out-Null
  Start-Sleep -Milliseconds 150
  [WbUi]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)
  [WbUi]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 700
}

function Invoke-Drag([int]$x1, [int]$y1, [int]$x2, [int]$y2) {
  $r = Get-Rect
  [WbUi]::SetCursorPos($r.Left + $x1, $r.Top + $y1) | Out-Null
  Start-Sleep -Milliseconds 150
  [WbUi]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 120
  for ($i = 1; $i -le 14; $i++) {
    $x = $x1 + [int](($x2 - $x1) * $i / 14)
    $y = $y1 + [int](($y2 - $y1) * $i / 14)
    [WbUi]::SetCursorPos($r.Left + $x, $r.Top + $y) | Out-Null
    Start-Sleep -Milliseconds 45
  }
  [WbUi]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 900
}

Save-Shot '01-board'

# Drag the third card from "todo" to "doing"
Invoke-Drag 390 334 700 300
Save-Shot '02-dragged'

# Quick add a task in the todo column
Invoke-Click 302 385
Start-Sleep -Milliseconds 300
[System.Windows.Forms.SendKeys]::SendWait('smoke-test-task')
Start-Sleep -Milliseconds 200
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Start-Sleep -Milliseconds 600
Save-Shot '03-quickadd'

# Switch to list view
Invoke-Click 456 58
Save-Shot '04-list'

# Switch to calendar view
Invoke-Click 494 58
Save-Shot '05-calendar'

# Back to board, open a task drawer
Invoke-Click 403 58
Start-Sleep -Milliseconds 300
Invoke-Click 390 190
Save-Shot '06-drawer'

[System.Windows.Forms.SendKeys]::SendWait('{ESC}')
Start-Sleep -Milliseconds 500

# Open settings
Invoke-Click 60 817
Save-Shot '07-settings'
[System.Windows.Forms.SendKeys]::SendWait('{ESC}')
Start-Sleep -Milliseconds 400

# Close gracefully
[WbUi]::PostMessage($hwnd, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
$proc.WaitForExit(8000) | Out-Null
Write-Host ("exited: " + $proc.HasExited + " code=" + $proc.ExitCode)
