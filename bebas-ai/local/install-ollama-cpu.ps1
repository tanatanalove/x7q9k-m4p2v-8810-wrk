$ErrorActionPreference = "Stop"
Write-Host "=== Instalasi Ollama + Model Coding & Uncensored Ringan (CPU 16GB RAM) ===" -ForegroundColor Cyan

$ollama = Get-Command ollama -ErrorAction SilentlyContinue
if (-not $ollama) {
  Write-Host "Menginstal Ollama lewat winget..." -ForegroundColor Yellow
  winget install --id Ollama.Ollama -e --accept-package-agreements --accept-source-agreements
  Write-Host "Jika perintah ollama belum terbaca setelah install, tutup & buka kembali terminal ini lalu jalankan ulang script." -ForegroundColor Yellow
}

$ollamaAfter = Get-Command ollama -ErrorAction SilentlyContinue
if (-not $ollamaAfter) {
  $defaultExe = "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe"
  if (Test-Path $defaultExe) { $ollamaExe = $defaultExe } else { exit 0 }
} else {
  $ollamaExe = $ollamaAfter.Source
}

Write-Host "Mengunduh model coding ringan: qwen2.5-coder:3b (~2 GB)..." -ForegroundColor Green
& $ollamaExe pull qwen2.5-coder:3b

Write-Host "Mengunduh model open-weight uncensored ringan: dolphin-llama3:8b (~4.7 GB)..." -ForegroundColor Green
& $ollamaExe pull dolphin-llama3:8b

Write-Host "Selesai! Jalankan 'ollama serve' lalu hubungkan via local/start-cloudflared-tunnel.ps1" -ForegroundColor Cyan
