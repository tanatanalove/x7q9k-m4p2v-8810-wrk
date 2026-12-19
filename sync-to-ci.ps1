param(
  [switch]$Push,
  [string]$Message = "chore: sync local edits to CI"
)

$ErrorActionPreference = "Stop"
$CiRoot = $PSScriptRoot
$WorkspaceRoot = Split-Path -Parent $CiRoot

function Copy-CleanTree {
  param(
    [string]$Source,
    [string]$Dest,
    [string[]]$ExcludeDirs = @("node_modules", "out", "dist", "build", ".wrangler", ".cloudflare", ".git"),
    [string[]]$ExcludeFiles = @("*.vsix", "*.apk", "*.idsig", "*.aab", "*.keystore", "*.jks", "*.pem", "*.key", ".env", ".env.*", ".dev.vars", ".dev.vars.*")
  )
  if (-not (Test-Path $Source)) {
    throw "Source folder not found: $Source"
  }
  if (Test-Path $Dest) {
    Remove-Item -Recurse -Force $Dest
  }
  New-Item -ItemType Directory -Path $Dest -Force | Out-Null
  $argsList = @($Source, $Dest, "/E", "/NFL", "/NDL", "/NJH", "/NJS", "/NC", "/NS", "/XD") + $ExcludeDirs + @("/XF") + $ExcludeFiles
  & robocopy @argsList | Out-Null
  if ($LASTEXITCODE -ge 8) {
    throw "robocopy failed for $Source (code $LASTEXITCODE)"
  }
}

Write-Host "[1/4] Syncing clean project copies..." -ForegroundColor Cyan
Copy-CleanTree -Source (Join-Path $WorkspaceRoot "bebas-agent-ext") -Dest (Join-Path $CiRoot "bebas-agent-ext")
Copy-CleanTree -Source (Join-Path $WorkspaceRoot "bebas-ai") -Dest (Join-Path $CiRoot "bebas-ai")
Copy-CleanTree -Source (Join-Path $WorkspaceRoot "ad-skip") -Dest (Join-Path $CiRoot "ad-skip")

Write-Host "[2/4] Sanitizing notebook API key placeholder..." -ForegroundColor Cyan
$nbPath = Join-Path $CiRoot "bebas-ai\notebooks\bebas_ai_colab_ollama.ipynb"
if (Test-Path $nbPath) {
  $nb = Get-Content -Raw $nbPath
  $nb = [regex]::Replace($nb, "sk-bebas-[A-Za-z0-9]{16,}", "sk-bebas-ISI_API_KEY_ANDA")
  Set-Content -Path $nbPath -Value $nb -NoNewline -Encoding UTF8
}

Write-Host "[3/4] Scanning for real secrets before commit..." -ForegroundColor Cyan
$secretPattern = 'sk-bebas-(?!ISI_API_KEY_ANDA|YOUR|xxxx)[A-Za-z0-9_-]{16,}|sk-or-v1-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|MR-[A-F0-9]{16,}'
$hits = @()
foreach ($sub in @("bebas-agent-ext", "bebas-ai", "ad-skip")) {
  Get-ChildItem (Join-Path $CiRoot $sub) -Recurse -File | ForEach-Object {
    $m = Select-String -Path $_.FullName -Pattern $secretPattern -ErrorAction SilentlyContinue
    if ($m) {
      foreach ($hit in $m) {
        $hits += "$($_.FullName):$($hit.LineNumber)"
      }
    }
  }
}
if ($hits.Count -gt 0) {
  Write-Error "ABORTED: Possible secret detected in:`n$($hits -join "`n")"
  exit 1
}
Write-Host "[OK] Clean - no secrets found." -ForegroundColor Green

if ($Push) {
  Write-Host "[4/4] Committing and pushing to GitHub Actions..." -ForegroundColor Cyan
  $git = "C:\Program Files\Git\cmd\git.exe"
  if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    if (-not (Test-Path $git)) { throw "git.exe not found" }
  } else {
    $git = "git"
  }
  & $git -C $CiRoot add -A
  $status = & $git -C $CiRoot status --porcelain
  if (-not $status) {
    Write-Host "Tidak ada perubahan baru untuk di-push." -ForegroundColor Yellow
    exit 0
  }
  & $git -C $CiRoot commit -m $Message
  $tokFile = "C:\Users\dewac\Desktop\tokendll.txt"
  if (Test-Path $tokFile) {
    $rawTok = Get-Content -Raw $tokFile
    $tokMatch = [regex]::Match($rawTok, 'ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}')
    if ($tokMatch.Success) {
      $b64 = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("x-access-token:$($tokMatch.Value)"))
      & $git -C $CiRoot -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $b64" push origin main
      exit $LASTEXITCODE
    }
  }
  & $git -C $CiRoot push origin main
} else {
  Write-Host "[4/4] Sync selesai (tambahkan -Push untuk commit dan trigger GitHub Actions)." -ForegroundColor Yellow
}
