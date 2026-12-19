$ErrorActionPreference = "Stop"

$cliDir = $PSScriptRoot
$cliEntry = Join-Path $cliDir "bebas.mjs"
$binDir = Join-Path $env:LOCALAPPDATA "bebas-ai\bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null

$cmdPath = Join-Path $binDir "bebas.cmd"
"@echo off`r`nnode `"$cliEntry`" %*" | Set-Content -Path $cmdPath -Encoding Ascii

$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if (-not ($userPath -split ";" | Where-Object { $_.TrimEnd("\") -ieq $binDir })) {
  $newPath = if ([string]::IsNullOrWhiteSpace($userPath)) { $binDir } else { "$userPath;$binDir" }
  [Environment]::SetEnvironmentVariable("Path", $newPath, "User")
  $env:Path = "$env:Path;$binDir"
  Write-Host "Menambahkan $binDir ke PATH user Windows." -ForegroundColor Green
} else {
  Write-Host "PATH user sudah berisi $binDir." -ForegroundColor Cyan
}

Write-Host "Perintah 'bebas' siap dipakai! Langkah berikutnya:" -ForegroundColor Green
Write-Host "  1. bebas setup --key sk-bebas-KEY_KAMU"
Write-Host "  2. bebas `"tes coding hello world`""
