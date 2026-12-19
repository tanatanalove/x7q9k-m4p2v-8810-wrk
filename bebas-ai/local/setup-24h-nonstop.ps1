param(
  [string]$Model = "qwen2.5-coder:3b",
  [int]$GatewayPort = 8788
)

$ErrorActionPreference = "Stop"
Write-Host "=== Setup 24 Jam Nonstop (Ollama Lokal + Bridge + Cloudflared) ===" -ForegroundColor Cyan

# 1. Cek / Install Ollama
$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
$ollamaExe = if ($ollamaCmd) { $ollamaCmd.Source } else { "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" }
if (-not (Test-Path $ollamaExe)) {
  Write-Host "Menginstal Ollama lewat winget..." -ForegroundColor Yellow
  winget install --id Ollama.Ollama -e --accept-package-agreements --accept-source-agreements
}
if (-not (Test-Path $ollamaExe)) {
  Write-Host "Ollama belum terdeteksi. Buka ulang terminal setelah install selesai lalu jalankan lagi." -ForegroundColor Red
  exit 1
}

# 2. Jalankan Ollama server di background jika belum aktif
try {
  Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 2 | Out-Null
  Write-Host "Ollama server sudah berjalan di port 11434." -ForegroundColor Green
} catch {
  Write-Host "Menyalakan Ollama server..." -ForegroundColor Yellow
  Start-Process -FilePath $ollamaExe -ArgumentList "serve" -WindowStyle Hidden
  Start-Sleep -Seconds 3
}

# 3. Pastikan model coding ringan tersedia
Write-Host "Memastikan model $Model tersedia..." -ForegroundColor Cyan
& $ollamaExe pull $Model

# 4. Nyalakan local-gateway.mjs
$root = Split-Path -Parent $PSScriptRoot
Start-Process -FilePath "node" -ArgumentList "`"$root\local\local-gateway.mjs`"" -WorkingDirectory $root -WindowStyle Minimized
Write-Host "Bridge lokal berjalan di http://127.0.0.1:$GatewayPort/v1" -ForegroundColor Green

# 5. Buka Quick Tunnel Cloudflared
$cfCmd = Get-Command cloudflared -ErrorAction SilentlyContinue
if (-not $cfCmd) {
  Write-Host "cloudflared tidak ditemukan di PATH; pakai localhost:8788/v1 saja di PC ini." -ForegroundColor Yellow
  exit 0
}
Write-Host "Menghubungkan tunnel Cloudflared ke http://127.0.0.1:$GatewayPort ..." -ForegroundColor Cyan
Write-Host "Tambahkan URL https://xxx.trycloudflare.com/v1 ke https://ai.falahw.my.id/ -> Provider Hub (Custom/Ollama)!" -ForegroundColor Green
& $cfCmd.Source tunnel --url "http://127.0.0.1:$GatewayPort"
