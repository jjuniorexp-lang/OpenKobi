# Extrai o Electron 33.2.1 do cache local (o install.js do pacote falha no Node 26).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'node_modules\electron\dist'
if (Test-Path (Join-Path $dist 'electron.exe')) { Write-Host 'electron.exe ja existe'; exit 0 }
$zip = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'electron\Cache') -Recurse -Filter 'electron-v33.2.1-win32-x64.zip' | Select-Object -First 1
if (-not $zip) { throw 'electron-v33.2.1-win32-x64.zip nao encontrado em %LOCALAPPDATA%\electron\Cache' }
New-Item -ItemType Directory -Force $dist | Out-Null
Expand-Archive -LiteralPath $zip.FullName -DestinationPath $dist -Force
[System.IO.File]::WriteAllText((Join-Path $root 'node_modules\electron\path.txt'), 'electron.exe')
Write-Host "Extraido de $($zip.FullName)"
