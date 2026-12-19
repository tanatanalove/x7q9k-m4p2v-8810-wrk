param(
  [switch]$PushFirst,
  [string]$Message = "chore: build AdSkip APK via GitHub Actions",
  [string]$Repo = "tanatanalove/x7q9k-m4p2v-8810-wrk",
  [string]$WorkflowName = "CI AdSkip Android APK",
  [string]$ArtifactName = "ad-skip-apk",
  [string]$PackageName = "com.adskip",
  [int]$WaitSeconds = 240,
  [switch]$NoInstall
)

$ErrorActionPreference = "Stop"
$CiRoot = $PSScriptRoot
$WorkspaceRoot = Split-Path -Parent $CiRoot
$Adb = Join-Path $WorkspaceRoot "platform-tools\adb.exe"
$DownloadsDir = Join-Path $CiRoot "downloads"

if ($PushFirst) {
  Write-Host "[1/5] Sync dan push perubahan ke GitHub Actions..." -ForegroundColor Cyan
  & powershell -ExecutionPolicy Bypass -File (Join-Path $CiRoot "sync-to-ci.ps1") -Push -Message $Message
  if ($LASTEXITCODE -ne 0) { throw "sync-to-ci.ps1 gagal (exit $LASTEXITCODE)" }
  Start-Sleep -Seconds 4
}

$tokFile = "C:\Users\dewac\Desktop\tokendll.txt"
if (-not (Test-Path $tokFile)) { throw "File token tidak ditemukan: $tokFile" }
$rawTok = Get-Content -Raw $tokFile
$tokMatch = [regex]::Match($rawTok, 'ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}')
if (-not $tokMatch.Success) { throw "Token GitHub tidak ditemukan di $tokFile" }
$headers = @{
  Authorization = "Bearer $($tokMatch.Value)"
  Accept = "application/vnd.github+json"
  "User-Agent" = "bebas-ci-pull"
}

Write-Host "[2/5] Mengecek status workflow '$WorkflowName' di $Repo..." -ForegroundColor Cyan
$deadline = (Get-Date).AddSeconds($WaitSeconds)
$targetRun = $null
while ($true) {
  $runs = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/actions/runs?per_page=15" -Headers $headers -TimeoutSec 20
  $targetRun = $runs.workflow_runs | Where-Object { $_.name -eq $WorkflowName } | Select-Object -First 1
  if (-not $targetRun) {
    throw "Workflow '$WorkflowName' belum pernah berjalan di $Repo."
  }
  Write-Host ("  Run #{0} ({1}): status={2}, conclusion={3}" -f $targetRun.run_number, $targetRun.id, $targetRun.status, $targetRun.conclusion)
  if ($targetRun.status -eq "completed") { break }
  if ((Get-Date) -gt $deadline) {
    throw "Timeout menunggu workflow selesai setelah ${WaitSeconds}s. Cek manual: $($targetRun.html_url)"
  }
  Start-Sleep -Seconds 5
}

if ($targetRun.conclusion -ne "success") {
  Write-Host "Build CI GAGAL ($($targetRun.conclusion)): $($targetRun.html_url)" -ForegroundColor Red
  $jobs = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/actions/runs/$($targetRun.id)/jobs" -Headers $headers -TimeoutSec 20
  foreach ($j in $jobs.jobs) {
    $failedSteps = $j.steps | Where-Object { $_.conclusion -eq "failure" }
    foreach ($s in $failedSteps) {
      Write-Host "  Step gagal: $($j.name) -> $($s.name)" -ForegroundColor Red
    }
  }
  exit 1
}

Write-Host "[3/5] Mengunduh artifact '$ArtifactName' dari Run #$($targetRun.run_number)..." -ForegroundColor Cyan
$arts = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/actions/runs/$($targetRun.id)/artifacts" -Headers $headers -TimeoutSec 20
$art = $arts.artifacts | Where-Object { $_.name -eq $ArtifactName -and -not $_.expired } | Select-Object -First 1
if (-not $art) {
  throw "Artifact '$ArtifactName' tidak ditemukan atau sudah expired pada run $($targetRun.id)."
}

New-Item -ItemType Directory -Path $DownloadsDir -Force | Out-Null
$zipPath = Join-Path $DownloadsDir "$ArtifactName.zip"
$extractDir = Join-Path $DownloadsDir $ArtifactName
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
if (Test-Path $extractDir) { Remove-Item -Recurse -Force $extractDir }

Invoke-WebRequest -Uri $art.archive_download_url -Headers $headers -OutFile $zipPath -TimeoutSec 60
Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
$apkFile = Get-ChildItem $extractDir -Recurse -Filter "*.apk" | Select-Object -First 1
if (-not $apkFile) { throw "File .apk tidak ditemukan di dalam artifact $ArtifactName." }
Write-Host "[OK] APK siap: $($apkFile.FullName) ($($apkFile.Length) bytes)" -ForegroundColor Green

if ($NoInstall) {
  Write-Host "[4/5] Mode -NoInstall aktif, selesai." -ForegroundColor Yellow
  exit 0
}

Write-Host "[4/5] Memeriksa HP USB Debug via ADB..." -ForegroundColor Cyan
if (-not (Test-Path $Adb)) { throw "adb.exe tidak ditemukan di $Adb" }
$devLines = & $Adb devices | Where-Object { $_ -match "\tdevice$" }
if (-not $devLines) {
  throw "Tidak ada HP USB Debug berstatus 'device'. Colok kabel USB dan izinkan USB Debugging di layar HP."
}
Write-Host "  Device aktif: $($devLines -join ', ')" -ForegroundColor Green

Write-Host "[5/5] Meng-install APK ke HP dan membuka aplikasi..." -ForegroundColor Cyan
$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$installOut = (& $Adb install -r $apkFile.FullName 2>&1 | Out-String).Trim()
$installCode = $LASTEXITCODE
Write-Host $installOut
if ($installCode -ne 0 -and $installOut -match "INSTALL_FAILED_UPDATE_INCOMPATIBLE") {
  Write-Host "  Signature debug CI berbeda dengan APK lama -> uninstall paket lama lalu install bersih..." -ForegroundColor Yellow
  & $Adb uninstall $PackageName 2>&1 | Out-Null
  $installOut = (& $Adb install $apkFile.FullName 2>&1 | Out-String).Trim()
  $installCode = $LASTEXITCODE
  Write-Host $installOut
  if ($installCode -ne 0) {
    $ErrorActionPreference = $prevEap
    throw "adb install gagal: $installOut"
  }
  Write-Host "  Catatan: jika ini aplikasi Accessibility ($PackageName), aktifkan ulang izinnya di Pengaturan HP." -ForegroundColor Yellow
} elseif ($installCode -ne 0) {
  $ErrorActionPreference = $prevEap
  throw "adb install gagal: $installOut"
}

& $Adb shell monkey -p $PackageName -c android.intent.category.LAUNCHER 1 2>&1 | Out-Null
$ErrorActionPreference = $prevEap
Write-Host "[SELESAI] $PackageName berhasil dipasang dari GitHub Actions dan dibuka di HP!" -ForegroundColor Green
