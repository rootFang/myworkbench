# Second UI smoke run: quick add, theme toggle, new-task button.
param(
  [string]$Exe = 'D:\04project\workbench\src-tauri\target\release\workbench.exe',
  [string]$DataDir = 'D:\04project\workbench\.tmp\ui2',
  [string]$OutDir = 'D:\04project\workbench\.tmp\ui-shots2'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WbUi2 {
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

[WbUi2]::SetProcessDPIAware() | Out-Null
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$env:WORKBENCH_DATA_DIR = $DataDir
$env:WEBVIEW2_USER_DATA_FOLDER = 'D:\04project\workbench\.tmp\webview'

Get-Process workbench, msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400

$proc = Start-Process -FilePath $Exe -PassThru
$deadline = (Get-Date).AddSeconds(15)
do { Start-Sleep -Milliseconds 300; $proc.Refresh() } while ($proc.MainWindowHandle -eq 0 -and (Get-Date) -lt $deadline -and -not $proc.HasExited)
if ($proc.MainWindowHandle -eq 0) { throw 'window did not appear' }
$hwnd = $proc.MainWindowHandle
[WbUi2]::ShowWindow($hwnd, 9) | Out-Null
[WbUi2]::SetForegroundWindow($hwnd) | Out-Null

function Get-Rect {
  $r = New-Object WbUi2+RECT
  [WbUi2]::GetWindowRect($hwnd, [ref]$r) | Out-Null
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
  [WbUi2]::SetCursorPos($r.Left + $dx, $r.Top + $dy) | Out-Null
  Start-Sleep -Milliseconds 150
  [WbUi2]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)
  [WbUi2]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 700
}

Save-Shot '10-board'

# Quick add in the todo column (3 cards => trigger sits at ~y=385)
Invoke-Click 302 385
Start-Sleep -Milliseconds 300
[System.Windows.Forms.SendKeys]::SendWait('quick-add-check')
Start-Sleep -Milliseconds 250
Save-Shot '11-typing'
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Start-Sleep -Milliseconds 700
Save-Shot '12-added'

# Theme: system -> light -> dark
Invoke-Click 1257 58
Start-Sleep -Milliseconds 300
Invoke-Click 1257 58
Save-Shot '13-dark'

# New task button opens the drawer
Invoke-Click 1188 58
Save-Shot '14-new-task'
[System.Windows.Forms.SendKeys]::SendWait('{ESC}')
Start-Sleep -Milliseconds 400

[WbUi2]::PostMessage($hwnd, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
$proc.WaitForExit(8000) | Out-Null
Write-Host ("exited: " + $proc.HasExited + " code=" + $proc.ExitCode)
