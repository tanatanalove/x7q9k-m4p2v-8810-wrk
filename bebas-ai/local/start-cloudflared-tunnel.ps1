param(
  [int]$Port = 11434
)

$ErrorActionPreference = "Stop"
$cfExe = Get-Command cloudflared -ErrorAction SilentlyContinue
if (-not $cfExe) {
  Write-Host "cloudflared belum ditemukan di PATH." -ForegroundColor Red
  exit 1
}

Write-Host "Membuka Quick Tunnel HTTPS ke http://127.0.0.1:$Port ..." -ForegroundColor Cyan
Write-Host "Setelah URL https://xxx.trycloudflare.com muncul, tempelkan sebagai Base URL + /v1 di Provider Hub Bebas AI!" -ForegroundColor Green
& $cfExe.Source tunnel --url "http://127.0.0.1:$Port"
