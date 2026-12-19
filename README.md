# Build & Test Workspace (CI)

Repo khusus untuk compile, test, dan packaging di GitHub Actions agar beban CPU PC lokal tetap ringan.

## Struktur
- `bebas-agent-ext/` — Build, test, dan package `.vsix` (`ci-bebas-agent.yml`)
- `bebas-ai/` — Typecheck, Vitest, dan build bundle Cloudflare Workers (`ci-bebas-ai.yml`)
- `ad-skip/` — Compile Java/DEX, align, dan sign `AdSkip.apk` (`ci-ad-skip.yml`)

## Cara Pakai Harian
1. Edit kode seperti biasa di folder asli lokal (`bebas-agent-ext/`, `bebas-ai/`, `ad-skip/`).
2. Jalankan:
   ```powershell
   powershell -ExecutionPolicy Bypass -File "c:\Users\dewac\Desktop\ujich\bebas-ci-workspace\sync-to-ci.ps1" -Push -Message "update: deskripsi singkat"
   ```
3. Buka tab **Actions** di GitHub untuk melihat log test/compile dan mengunduh artifact:
   - `bebas-agent-vsix` (file `.vsix`)
   - `ad-skip-apk` (file `AdSkip.apk`)

> Catatan keamanan: script `sync-to-ci.ps1` otomatis mengecualikan `node_modules/`, `build/`, `*.keystore`, `.env*`, dan menyanitasi placeholder API key sebelum commit.
