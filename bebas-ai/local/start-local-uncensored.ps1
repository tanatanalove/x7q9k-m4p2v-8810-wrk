param(
  [string]$NodeId = "local-pc-1",
  [string]$NodeLabel = "PC Lokal Ringan (Abliterated)",
  [int]$ProxyPort = 11435
)

$ErrorActionPreference = "Stop"
Write-Host "=== Bebas AI Local Uncensored Node (Ringan & Auto-Sync ke ai.falahw.my.id) ===" -ForegroundColor Cyan

# 1. Cek Ollama & jalankan dengan batas RAM hemat
$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
$ollamaExe = if ($ollamaCmd) { $ollamaCmd.Source } else { "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" }
if (-not (Test-Path $ollamaExe)) {
  Write-Error "Ollama belum terpasang. Jalankan install terlebih dahulu."
  exit 1
}

$env:OLLAMA_HOST = "127.0.0.1:11434"
$env:OLLAMA_KEEP_ALIVE = "15m"
$env:OLLAMA_MAX_LOADED_MODELS = "1"
$logicalCores = [Environment]::ProcessorCount
$ollamaThreads = [Math]::Max(1, $logicalCores - 1)
$env:OLLAMA_NUM_THREAD = "$ollamaThreads"
$affinityMask = [IntPtr][int64]([Math]::Pow(2, $ollamaThreads) - 1)

try {
  Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 2 | Out-Null
  Write-Host "[OK] Ollama aktif di http://127.0.0.1:11434/v1" -ForegroundColor Green
} catch {
  Write-Host "Menyalakan Ollama (max $ollamaThreads/$logicalCores core, BelowNormal priority)..." -ForegroundColor Yellow
  $proc = Start-Process -FilePath $ollamaExe -ArgumentList "serve" -WindowStyle Hidden -PassThru
  Start-Sleep -Seconds 3
  try {
    $proc.PriorityClass = "BelowNormal"
    $proc.ProcessorAffinity = $affinityMask
  } catch {}
}
Get-Process -Name "ollama*" -ErrorAction SilentlyContinue | ForEach-Object {
  try {
    $_.PriorityClass = "BelowNormal"
    $_.ProcessorAffinity = $affinityMask
  } catch {}
}

# 2. Baca BEBAS_API_KEY otomatis dari ~/.bebas-ai.json
$cliPath = Join-Path $env:USERPROFILE ".bebas-ai.json"
$apiKey = ""
$gateway = "https://ai.falahw.my.id"
if (Test-Path $cliPath) {
  try {
    $cfg = Get-Content -Raw $cliPath | ConvertFrom-Json
    if ($cfg.apiKey) { $apiKey = [string]$cfg.apiKey }
    if ($cfg.baseUrl) { $gateway = ([string]$cfg.baseUrl).TrimEnd('/') }
  } catch {}
}

$env:BEBAS_NODE_ID = $NodeId
$env:BEBAS_NODE_LABEL = $NodeLabel
$env:BEBAS_GATEWAY = $gateway
$env:BEBAS_API_KEY = $apiKey
$env:PROXY_PORT = "$ProxyPort"

# 3. Jalankan Authenticated Proxy + Cloudflared Tunnel + Auto-Heartbeat
$proxyScript = Join-Path $PSScriptRoot "local-node-proxy.py"
python $proxyScript
