# 构建 Workbench：默认产出未打包的 exe，-Bundle 额外生成 NSIS 安装包
param(
  [switch]$Bundle
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$env:TMP = Join-Path $root '.tmp'
$env:TEMP = $env:TMP
New-Item -ItemType Directory -Force -Path $env:TMP | Out-Null

if ($Bundle) {
  npx tauri build
} else {
  npx tauri build --no-bundle
}

$exe = Join-Path $root 'src-tauri\target\release\workbench.exe'
if (Test-Path $exe) {
  $size = [math]::Round((Get-Item $exe).Length / 1MB, 1)
  Write-Host "OK: $exe ($size MB)"
} else {
  throw "未找到构建产物：$exe"
}
