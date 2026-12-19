export function renderStudioHtml(): string {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1" />
<title>Bebas AI — Gateway &amp; Studio Coding / Vision / Media</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='%230d9488'/><text x='50%25' y='54%25' text-anchor='middle' dominant-baseline='middle' font-size='34' font-family='sans-serif' font-weight='bold' fill='white'>B</text></svg>" />
<style>
:root{
  --bg:#090d14;--bg2:#101724;--bg3:#161f30;--border:#243047;
  --text:#e6edf7;--muted:#8ea1bd;--accent:#2dd4bf;--accent2:#38bdf8;
  --danger:#f87171;--warn:#fbbf24;--ok:#34d399;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;height:100%}
a{color:var(--accent2);text-decoration:none}
a:hover{text-decoration:underline}
button{font:inherit;cursor:pointer;border:0;border-radius:10px;padding:9px 14px;background:var(--bg3);color:var(--text);border:1px solid var(--border);transition:.15s}
button:hover{border-color:var(--accent)}
button.primary{background:linear-gradient(135deg,#0d9488,#0284c7);color:#fff;border:0;font-weight:600}
button.primary:hover{filter:brightness(1.1)}
button.danger{background:#3b1820;border-color:#7f1d1d;color:#fecaca}
button.sm{padding:6px 10px;font-size:12px;border-radius:8px}
button:disabled{opacity:.55;cursor:not-allowed}
input,select,textarea{width:100%;background:#0c121d;color:var(--text);border:1px solid var(--border);border-radius:10px;padding:10px 12px;font:inherit}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--accent)}
.hidden{display:none !important}
.app{display:flex;height:100vh;overflow:hidden}
.sidebar{width:260px;background:var(--bg2);border-right:1px solid var(--border);display:flex;flex-direction:column;padding:14px;gap:10px;flex-shrink:0}
.brand{display:flex;align-items:center;justify-content:space-between;padding:4px 4px 10px;border-bottom:1px solid var(--border)}
.brand h1{font-size:17px;margin:0;display:flex;align-items:center;gap:8px}
.dot{width:10px;height:10px;border-radius:50%;background:var(--ok);box-shadow:0 0 8px var(--ok)}
.nav{display:flex;flex-direction:column;gap:6px}
.nav button{text-align:left;display:flex;align-items:center;gap:10px;padding:11px 12px;background:transparent;border-color:transparent;color:var(--muted)}
.nav button.active{background:var(--bg3);color:var(--text);border-color:var(--border);font-weight:600}
.sidebar-foot{margin-top:auto;font-size:12px;color:var(--muted);border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:8px}
.main{flex:1;display:flex;flex-direction:column;min-width:0;height:100vh}
.topbar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px;background:var(--bg2);border-bottom:1px solid var(--border)}
.burger{display:none}
.badges{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px}
.pill{background:var(--bg3);border:1px solid var(--border);border-radius:999px;padding:4px 10px;color:var(--muted)}
.pill strong{color:var(--text)}
.content{flex:1;overflow-y:auto;padding:16px}
.card{background:var(--bg2);border:1px solid var(--border);border-radius:14px;padding:16px;margin-bottom:14px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.col{display:flex;flex-direction:column;gap:8px}
h2{margin:0 0 10px;font-size:18px}
h3{margin:0 0 8px;font-size:15px}
.muted{color:var(--muted);font-size:13px;line-height:1.45}
.auth-wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at top,#12243a,var(--bg))}
.auth-box{width:100%;max-width:420px;background:var(--bg2);border:1px solid var(--border);border-radius:16px;padding:24px;display:flex;flex-direction:column;gap:14px}
.chat-wrap{display:flex;flex-direction:column;height:calc(100vh - 90px);gap:10px}
.mode-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.mode-btn{font-size:13px;padding:7px 12px;border-radius:999px}
.mode-btn.active{background:#0f2e3a;border-color:var(--accent);color:var(--accent);font-weight:600}
.messages{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:12px;padding-right:4px}
.msg{max-width:92%;padding:12px 14px;border-radius:14px;border:1px solid var(--border);line-height:1.55;font-size:14px;white-space:pre-wrap;word-break:break-word}
.msg.user{align-self:flex-end;background:#132a3e;border-color:#1e496b}
.msg.assistant{align-self:flex-start;background:var(--bg2);width:100%;max-width:900px}
.msg-meta{font-size:11px;color:var(--muted);margin-bottom:6px;display:flex;justify-content:space-between;gap:8px}
.msg img.thumb{max-width:260px;max-height:180px;border-radius:8px;margin-top:8px;display:block;border:1px solid var(--border)}
.code-blk{background:#060a10;border:1px solid var(--border);border-radius:10px;margin:8px 0;overflow:hidden}
.code-hd{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:#0d1523;font-size:12px;color:var(--muted)}
.code-blk pre{margin:0;padding:12px;overflow-x:auto;font-family:ui-monospace,Consolas,monospace;font-size:13px;white-space:pre}
.composer{background:var(--bg2);border:1px solid var(--border);border-radius:14px;padding:10px;display:flex;flex-direction:column;gap:8px}
.attach-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.img-preview{position:relative;display:inline-block}
.img-preview img{height:64px;border-radius:8px;border:1px solid var(--accent)}
.img-preview button{position:absolute;top:-6px;right:-6px;padding:2px 6px;border-radius:999px;font-size:11px;background:#7f1d1d}
.snippet{background:#060a10;border:1px solid var(--border);border-radius:10px;padding:10px;font-family:ui-monospace,Consolas,monospace;font-size:12px;overflow-x:auto;white-space:pre;color:#cbd5e1}
.table-wrap{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{padding:10px 8px;border-bottom:1px solid var(--border);text-align:left}
th{color:var(--muted);font-weight:600}
.status-ok{color:var(--ok)}.status-warn{color:var(--warn)}.status-err{color:var(--danger)}
.media-preview{background:#060a10;border:1px solid var(--border);border-radius:12px;min-height:220px;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:8px}
.media-preview img,.media-preview video{max-width:100%;max-height:420px;border-radius:8px}
.toast{position:fixed;bottom:18px;right:18px;background:#0f2e3a;border:1px solid var(--accent);color:#fff;padding:10px 14px;border-radius:10px;z-index:99;font-size:13px}
@media(max-width:860px){
  .sidebar{position:fixed;left:-280px;top:0;bottom:0;z-index:50;transition:.2s}
  .sidebar.open{left:0}
  .burger{display:inline-flex}
  .chat-wrap{height:calc(100vh - 104px)}
}
</style>
</head>
<body>

<div id="authScreen" class="auth-wrap hidden">
  <form id="authForm" class="auth-box" onsubmit="return false">
    <div class="row" style="justify-content:space-between">
      <h2 style="margin:0">Bebas AI Gateway</h2>
      <span class="pill">ai.falahw.my.id</span>
    </div>
    <p id="authSubtitle" class="muted">Masuk untuk memakai Studio Coding, Vision Foto Error, Generate Gambar/Video, dan membuat API Key sendiri.</p>
    <div class="col">
      <label class="muted" for="authPassword">Password Admin</label>
      <input id="authPassword" type="password" placeholder="Masukkan password..." autocomplete="current-password" />
    </div>
    <button id="authSubmitBtn" type="submit" class="primary">Masuk ke Studio</button>
    <div id="authErr" class="muted status-err hidden"></div>
  </form>
</div>

<div id="appShell" class="app hidden">
  <aside id="sidebar" class="sidebar">
    <div class="brand">
      <h1><span class="dot"></span> Bebas AI</h1>
      <button id="closeDrawerBtn" class="sm burger">Tutup</button>
    </div>
    <nav class="nav">
      <button class="active" data-tab="chat">Chat Coding &amp; Foto</button>
      <button data-tab="media">Gambar &amp; Gambar-ke-Video</button>
      <button data-tab="keys">Buat API Key &amp; CLI</button>
      <button data-tab="providers">Provider Hub (24 Jam)</button>
      <button data-tab="local">Lokal + Cloudflared &amp; Info</button>
    </nav>
    <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:6px;flex:1;min-height:0">
      <div class="row" style="justify-content:space-between">
        <span class="muted" style="font-size:12px;font-weight:600">RIWAYAT CHAT</span>
        <button id="newChatBtn" class="sm primary">+ Baru</button>
      </div>
      <div id="chatHistoryList" style="overflow-y:auto;display:flex;flex-direction:column;gap:4px;flex:1;min-height:80px"></div>
    </div>
    <div class="sidebar-foot" style="margin-top:0">
      <div>Cloudflare Built-in: <strong>10.000 Neurons/hari</strong> (reset 07:00 WIB)</div>
      <div class="row">
        <button id="refreshStatusBtn" class="sm" style="flex:1">Refresh</button>
        <button id="logoutBtn" class="sm danger">Keluar</button>
      </div>
    </div>
  </aside>

  <main class="main">
    <header class="topbar">
      <div class="row">
        <button id="openDrawerBtn" class="sm burger">Menu</button>
        <strong id="pageTitle">Chat Coding &amp; Debug Foto</strong>
      </div>
      <div class="badges">
        <span class="pill">Req Hari Ini: <strong id="statReq">0</strong></span>
        <span class="pill">Pool Provider: <strong id="statPool">1 aktif</strong></span>
        <span class="pill">Failover: <strong id="statFailover">ON</strong></span>
      </div>
    </header>

    <div class="content">
      <!-- TAB 1: CHAT CODING + VISION + BEBAS -->
      <section id="tab-chat" class="tab-panel">
        <div class="chat-wrap">
          <div class="mode-bar">
            <button class="mode-btn active" data-mode="auto">Auto Pintar</button>
            <button class="mode-btn" data-mode="coding">Coding</button>
            <button class="mode-btn" data-mode="android">Android &amp; Logcat</button>
            <button class="mode-btn" data-mode="web">Website &amp; API</button>
            <button class="mode-btn" data-mode="security">Security Audit (OWASP)</button>
            <button class="mode-btn" data-mode="browse">Browsing Web</button>
            <button class="mode-btn" data-mode="vision">Foto / Screenshot</button>
            <button class="mode-btn" data-mode="image">Buat Gambar (FLUX)</button>
            <button class="mode-btn" data-mode="reasoning">Mikir (120B)</button>
            <button class="mode-btn" data-mode="bebas">Mode Bebas (Dolphin)</button>
            <select id="modelSelect" style="width:auto;min-width:240px;margin-left:auto"></select>
            <button id="clearChatBtn" class="sm">Bersihkan</button>
          </div>

          <div id="chatMessages" class="messages"></div>

          <div class="composer">
            <div id="quickChips" class="row" style="gap:6px"></div>
            <div class="attach-bar">
              <input id="chatImageInput" type="file" accept="image/*" class="hidden" />
              <button id="attachImageBtn" class="sm">+ Foto / Screenshot Error (bisa Ctrl+V)</button>
              <span class="muted" id="modeHint">Auto Pintar: otomatis pilihkan modul terbaik (Gambar FLUX, Browsing Live, Coding Pro, Mikir 120B, atau Dolphin Open-Weight).</span>
              <div id="chatImgPreview" class="img-preview hidden">
                <img id="chatImgEl" alt="Preview lampiran" />
                <button id="removeImgBtn" type="button">x</button>
              </div>
            </div>
            <div class="row" style="align-items:flex-end">
              <textarea id="chatInput" rows="3" placeholder="Tulis pertanyaan coding, tempel error, atau paste (Ctrl+V) screenshot error di sini..." style="flex:1;resize:vertical"></textarea>
              <button id="sendChatBtn" class="primary" style="min-width:110px;height:48px">Kirim</button>
            </div>
          </div>
        </div>
      </section>

      <!-- TAB 2: IMAGE & IMAGE-TO-VIDEO -->
      <section id="tab-media" class="tab-panel hidden">
        <div class="grid2">
          <div class="card col">
            <h3>1. Buat Gambar dari Prompt (Gratis Cloudflare FLUX.1)</h3>
            <label class="muted">Prompt Gambar (bahasa Inggris paling akurat)</label>
            <textarea id="imgPrompt" rows="3" placeholder="Cyberpunk programmer desk with neon hologram code, ultra detailed, 8k"></textarea>
            <div class="row">
              <div style="flex:1">
                <label class="muted">Steps (1-8, 4 = cepat)</label>
                <input id="imgSteps" type="number" min="1" max="8" value="4" />
              </div>
              <button id="genImgBtn" class="primary" style="margin-top:18px">Generate Gambar</button>
            </div>
            <div id="imgResultBox" class="media-preview"><span class="muted">Hasil gambar muncul di sini</span></div>
            <div class="row">
              <button id="dlImgBtn" class="sm hidden">Download Gambar</button>
              <button id="sendImgToVidBtn" class="sm primary hidden">Kirim ke Gambar-ke-Video -&gt;</button>
            </div>
          </div>

          <div class="card col">
            <h3>2. Gambar ke Video / Teks ke Video (ZeroGPU Cloud)</h3>
            <div class="row">
              <div style="flex:1">
                <label class="muted">Engine Video Gratis</label>
                <select id="vidEngine">
                  <option value="wan21">Wan 2.1 Fast (Gambar ke Video)</option>
                  <option value="ltx">LTX-Video Distilled (Gambar/Teks ke Video)</option>
                </select>
              </div>
              <div style="width:120px">
                <label class="muted">Durasi (dtk)</label>
                <select id="vidDuration">
                  <option value="2">2 detik</option>
                  <option value="3">3 detik</option>
                  <option value="4">4 detik</option>
                </select>
              </div>
            </div>
            <div class="row">
              <input id="vidImgInput" type="file" accept="image/*" class="hidden" />
              <button id="pickVidImgBtn" class="sm">Pilih Foto Input (Opsional untuk LTX)</button>
              <button id="clearVidImgBtn" class="sm hidden">Hapus Foto</button>
              <span id="vidImgLabel" class="muted">Belum ada gambar</span>
            </div>
            <textarea id="vidPrompt" rows="2" placeholder="Smooth camera orbit, subtle breathing motion, cinematic lighting"></textarea>
            <button id="genVidBtn" class="primary">Generate Video (Cloud GPU)</button>
            <div id="vidStatus" class="muted">Status: siap</div>
            <div id="vidResultBox" class="media-preview"><span class="muted">Video MP4 muncul di sini (estimasi 15-45 dtk via HF ZeroGPU)</span></div>
            <a id="dlVidBtn" class="hidden" download="bebas-ai-video.mp4"><button class="sm primary" type="button">Download Video MP4</button></a>
            <p class="muted" style="font-size:12px">Catatan: Generator video memakai GPU cloud gratis (Hugging Face Spaces ZeroGPU) karena CPU laptop i5-2500K tanpa NVIDIA akan sangat lambat. Jika antrean anonim terbatas, masukkan token Hugging Face gratis di tab Provider Hub.</p>
          </div>
        </div>
      </section>

      <!-- TAB 3: API KEY & CODING AGENT CONNECTIONS -->
      <section id="tab-keys" class="tab-panel hidden">
        <div class="card">
          <h3>Buat API Key Sendiri (OpenAI-Compatible)</h3>
          <p class="muted">Gunakan API key ini agar OpenCode, Cline, Roo Code, Aider, script Python/Node, atau tools CLI bisa memanggil gateway kita di <strong><span id="baseUrlLabel"></span>/v1</strong> dengan auto-failover.</p>
          <div class="row">
            <input id="newKeyName" placeholder="Nama Key (misal: Laptop CLI / OpenCode)" style="flex:1;min-width:200px" />
            <select id="newKeyScope" style="width:170px">
              <option value="all">Semua Fitur</option>
              <option value="coding">Khusus Coding</option>
              <option value="bebas">Mode Bebas</option>
            </select>
            <button id="createKeyBtn" class="primary">+ Buat API Key</button>
          </div>
          <div id="createdKeyAlert" class="card hidden" style="margin-top:12px;background:#0a2924;border-color:var(--ok)">
            <strong>API Key Baru Dibuat (simpan sekarang, hanya tampil penuh sekali):</strong>
            <div class="row" style="margin-top:8px">
              <code id="createdKeyValue" style="word-break:break-all;color:#a7f3d0"></code>
              <button id="copyCreatedKeyBtn" class="sm primary">Copy Key</button>
            </div>
          </div>
          <div class="table-wrap" style="margin-top:14px">
            <table>
              <thead><tr><th>Nama</th><th>Prefix</th><th>Scope</th><th>Pemakaian</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody id="keysTbody"></tbody>
            </table>
          </div>
        </div>

        <div class="grid2">
          <div class="card col">
            <h3>Konfigurasi CLI / OpenCode / Cline / Roo Code</h3>
            <pre id="snippetOpenCode" class="snippet"></pre>
            <button id="copySnippet1" class="sm">Copy Konfigurasi</button>
          </div>
          <div class="card col">
            <h3>Contoh Panggil via cURL / Terminal</h3>
            <pre id="snippetCurl" class="snippet"></pre>
            <button id="copySnippet2" class="sm">Copy cURL</button>
          </div>
          <div class="card col">
            <h3>Koneksi Antigravity MCP (<code>mcp_config.json</code>)</h3>
            <p class="muted">Simpan di <code>~/.gemini/config/mcp_config.json</code> agar agent Antigravity bisa langsung memanggil pool 24 jam + Dolphin Uncensored + FLUX milikmu via tool <code>bebas_chat</code>:</p>
            <pre id="snippetAntigravity" class="snippet"></pre>
            <button id="copySnippet3" class="sm">Copy Config Antigravity</button>
          </div>
          <div class="card col">
            <h3>Windows CLI (<code>bebas</code>) di Terminal / PowerShell</h3>
            <p class="muted">Jalankan perintah cepat di folder <code>c:\\Users\\dewac\\Desktop\\ujich\\bebas-ai</code>:</p>
            <pre id="snippetWinCli" class="snippet"></pre>
            <button id="copySnippet4" class="sm">Copy Perintah CLI</button>
          </div>
        </div>
      </section>

      <!-- TAB 4: PROVIDER HUB (FREE 24H POOL) -->
      <section id="tab-providers" class="tab-panel hidden">
        <div class="card">
          <h3>Apa arti 10.000 Neurons/hari &amp; Cara Pakai 24 Jam Full Gratis</h3>
          <p class="muted">
            <strong>10.000 Neurons/hari</strong> (reset 00:00 UTC / 07:00 WIB) adalah jatah komputasi GPU harian gratis dari Cloudflare: cukup untuk sekitar <strong>50.000-150.000 token coding 27B/32B</strong> atau <strong>25-50 gambar FLUX</strong> tiap hari.<br/>
            Agar bisa dipakai <strong>24 jam nonstop tanpa mentok</strong> dan tetap <strong>tanpa sensor / open-weight</strong>, tambahkan minimal 1-3 API Key gratis di bawah ini. Saat satu provider kena limit (429), gateway otomatis pindah ke key/provider lain!
          </p>
          <div class="row" style="margin-top:8px">
            <a class="pill" href="https://aistudio.google.com/api-keys" target="_blank" rel="noopener">Google AI Studio (Chrome sudah login!) -&gt;</a>
            <a class="pill" href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener">OpenRouter (:free + Dolphin Uncensored) -&gt;</a>
            <a class="pill" href="https://venice.ai/settings/api" target="_blank" rel="noopener">Venice AI (Dolphin Uncensored) -&gt;</a>
            <a class="pill" href="https://console.groq.com/keys" target="_blank" rel="noopener">Groq (Super Cepat) -&gt;</a>
            <a class="pill" href="https://cloud.cerebras.ai/" target="_blank" rel="noopener">Cerebras (1M tok/hari) -&gt;</a>
            <a class="pill" href="https://huggingface.co/settings/tokens" target="_blank" rel="noopener">Hugging Face (Kuota Video) -&gt;</a>
          </div>
        </div>

        <div class="card col">
          <h3>Tambah API Key Provider Gratis ke Pool Failover</h3>
          <div class="grid2">
            <div class="col">
              <label class="muted">Provider</label>
              <select id="prvType">
                <option value="gemini">Google AI Studio (Gemini - Coding &amp; Vision)</option>
                <option value="openrouter">OpenRouter (:free Auto Router)</option>
                <option value="venice">Venice AI (Dolphin Uncensored)</option>
                <option value="groq">Groq Cloud (Llama/Qwen Super Cepat)</option>
                <option value="cerebras">Cerebras Cloud (Qwen 32B 1M tok/hari)</option>
                <option value="huggingface">Hugging Face (ZeroGPU Video + Inference)</option>
                <option value="github">GitHub Models (Token GitHub Biasa)</option>
                <option value="custom">Ollama Lokal via Cloudflared / Custom URL</option>
              </select>
            </div>
            <div class="col">
              <label class="muted">Label Bebas</label>
              <input id="prvLabel" placeholder="Contoh: Gemini Key 1 / Ollama PC" />
            </div>
            <div class="col">
              <label class="muted">API Key (kosongkan jika Ollama lokal)</label>
              <input id="prvKey" type="password" placeholder="AIza... / sk-or-... / gsk_... / hf_..." />
            </div>
            <div class="col">
              <label class="muted">Model Default / Base URL Opsional</label>
              <input id="prvModel" placeholder="Opsional: nama model override" />
            </div>
          </div>
          <div id="prvBaseUrlRow" class="col hidden">
            <label class="muted">Base URL OpenAI-Compatible (wajib untuk Custom/Tunnel)</label>
            <input id="prvBaseUrl" placeholder="https://xxxx.trycloudflare.com/v1" />
          </div>
          <div class="row">
            <button id="addPrvBtn" class="primary">+ Simpan ke Pool Failover</button>
          </div>
        </div>

        <div class="card">
          <h3>Daftar Key Aktif (Cloudflare Built-in selalu siap sebagai cadangan)</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Provider</th><th>Label &amp; Key</th><th>Model</th><th>Pakai</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody id="providersTbody"></tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- TAB 5: LOCAL + CLOUDFLARED & SETTINGS -->
      <section id="tab-local" class="tab-panel hidden">
        <div class="grid2">
          <div class="card col">
            <h3>Ollama di Cloud GPU Gratis (Tanpa Membebani PC!)</h3>
            <p class="muted">
              Supaya PC tidak berat, jalankan <strong>Ollama + Dolphin Uncensored + Qwen2.5 Coder</strong> di GPU NVIDIA T4 gratis <strong>Google Colab</strong> (per sesi aktif) atau VM Linux gratis 24 jam nonstop (seperti Oracle Cloud Always Free):
            </p>
            <div class="row">
              <a href="/api/colab-notebook" download="bebas_ai_colab_ollama.ipynb"><button type="button" class="primary sm">Download Notebook Colab (.ipynb)</button></a>
              <a href="https://colab.research.google.com/" target="_blank" rel="noopener"><button type="button" class="sm">Buka Google Colab -&gt;</button></a>
              <a href="/api/cloud-vm-script" download="setup-cloud-vm-ollama.sh"><button type="button" class="sm">Download Script VPS/Oracle (.sh)</button></a>
            </div>
            <p class="muted">Di Google Colab: pilih <strong>Runtime -&gt; Change runtime type -&gt; T4 GPU</strong>, jalankan semua cell, lalu salin <strong>Base URL + API Key</strong> ke Tab <strong>Provider Hub -&gt; Custom/Ollama</strong>.</p>
            <hr style="border-color:var(--border);width:100%" />
            <h3>Opsional: Jalankan di PC Lokal + Cloudflared</h3>
            <p class="muted">
              Spek PC saat ini: <strong>Intel i5-2500K (4 core), RAM 16 GB, Intel HD Graphics 3000</strong>. Jika ingin menjalankan di PC ini:
            </p>
            <pre class="snippet">cd c:\\Users\\dewac\\Desktop\\ujich\\bebas-ai
# Opsi 1 (Otomatis instal Ollama jika belum ada + tarik model coding + nyalakan gateway &amp; tunnel):
powershell -ExecutionPolicy Bypass -File local/setup-24h-nonstop.ps1

# Opsi 2 (Manual bridge port 8788 + tunnel):
node local/local-gateway.mjs
powershell -ExecutionPolicy Bypass -File local/start-cloudflared-tunnel.ps1</pre>
            <p class="muted">Salin URL <code>https://...trycloudflare.com/v1</code> yang muncul lalu tambahkan di Tab <strong>Provider Hub -&gt; Custom/Ollama</strong>. Saat tunnel PC menyala, gateway memakai PC lokal dulu (0 kuota cloud) dan otomatis failover ke cloud saat PC dimatikan.</p>
          </div>

          <div class="card col">
            <h3>Pengaturan Gateway &amp; Password Admin</h3>
            <label class="muted row"><input id="setAutoFailover" type="checkbox" style="width:auto" /> Aktifkan Auto-Failover Otomatis saat limit 429 / habis</label>
            <label class="muted">System Prompt Mode Coding</label>
            <textarea id="setCodingPrompt" rows="2"></textarea>
            <label class="muted">System Prompt Mode Android</label>
            <textarea id="setAndroidPrompt" rows="2"></textarea>
            <label class="muted">System Prompt Mode Website</label>
            <textarea id="setWebPrompt" rows="2"></textarea>
            <label class="muted">System Prompt Mode Security Audit (OWASP Terotorisasi)</label>
            <textarea id="setSecurityPrompt" rows="2"></textarea>
            <label class="muted">System Prompt Mode Bebas</label>
            <textarea id="setBebasPrompt" rows="2"></textarea>
            <button id="saveSettingsBtn" class="primary">Simpan Pengaturan</button>
            <hr style="border-color:var(--border);width:100%" />
            <label class="muted">Ganti Password Admin</label>
            <div class="row">
              <input id="newAdminPw" type="password" placeholder="Password baru minimal 6 karakter" style="flex:1" />
              <button id="changePwBtn" class="sm primary">Ubah Password</button>
            </div>
            <hr style="border-color:var(--border);width:100%" />
            <h3>Backup Chat JSON ke Cloud Telegram</h3>
            <p class="muted" id="tgStatusText">Semua chat disimpan di database gateway + opsional auto-sync file JSON ke Channel Telegram pribadi kamu.</p>
            <label class="muted">Telegram Bot Token</label>
            <input id="tgBotToken" type="password" placeholder="Kosongkan jika sudah tersimpan (atau tempel token baru)" />
            <label class="muted">Telegram Channel ID</label>
            <input id="tgChannelId" placeholder="-100..." />
            <label class="muted row"><input id="tgAutoSync" type="checkbox" style="width:auto" /> Otomatis backup JSON ke Telegram setelah chat</label>
            <div class="row">
              <button id="saveTgBtn" class="sm primary">Simpan &amp; Tes Kirim JSON</button>
              <button id="syncNowTgBtn" class="sm">Backup Chat Ini</button>
            </div>
            <div class="row" style="margin-top:6px">
              <input id="tgRestoreFileId" placeholder="Restore dari Telegram file_id..." style="flex:1" />
              <button id="restoreTgBtn" class="sm">Restore</button>
            </div>
          </div>
        </div>
      </section>
    </div>
  </main>
</div>

<div id="toast" class="toast hidden"></div>

<script>
const state = {
  mode: "auto",
  threadId: null,
  chats: [],
  messages: [],
  models: [],
  keys: [],
  providers: [],
  imageAttachment: null,
  lastGeneratedImage: null,
  videoAttachment: null,
};

const $ = (id) => document.getElementById(id);
function showToast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._tm);
  t._tm = setTimeout(() => t.classList.add("hidden"), 3200);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  return res;
}

function crc32Bytes(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBlob(files) {
  const enc = new TextEncoder();
  const parts = [];
  const centrals = [];
  let offset = 0;
  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = enc.encode(f.content);
    const crc = crc32Bytes(data);
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);
    parts.push(lfh, data);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);
    centrals.push(cdh);
    offset += lfh.length + data.length;
  }
  const cdSize = centrals.reduce((s, a) => s + a.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...parts, ...centrals, eocd], { type: "application/zip" });
}

function detectExplicitFileHeader(prevText) {
  const lines = String(prevText || "").split("\\n");
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 4); i -= 1) {
    const ln = lines[i].trim();
    const m = ln.match(/(?:FILE:\\s*|\\*\\*|\\\`|^#{1,4}\\s+)([a-zA-Z0-9_./-]+\\.[a-zA-Z0-9]{1,8})/);
    if (m && m[1]) return m[1].replace(/^\\/+/, "");
  }
  return "";
}

function guessFileName(prevText, lang, idx) {
  const explicit = detectExplicitFileHeader(prevText);
  if (explicit) return explicit;
  const extMap = { html: "index.html", css: "style.css", js: "app.js", mjs: "server.mjs", ts: "index.ts", json: "package.json", py: "app.py", kt: "MainActivity.kt", java: "MainActivity.java", sql: "schema.sql" };
  const ext = extMap[lang.toLowerCase()] || (lang.toLowerCase() === "code" ? "txt" : lang.toLowerCase());
  return "file_" + idx + "." + ext;
}

const SHELL_OR_NOTE_LANGS = new Set(["bash", "sh", "shell", "zsh", "cmd", "powershell", "ps1", "console", "text", "txt", "log", "output", "diff", "code"]);

function renderMarkdownSafe(container, rawText) {
  container.innerHTML = "";
  const parts = String(rawText || "").split(/(\`\`\`[\\s\\S]*?\`\`\`)/g);
  const zipFiles = [];
  let explicitFileCount = 0;
  let prevProse = "";
  for (const part of parts) {
    if (part.startsWith("\`\`\`") && part.endsWith("\`\`\`")) {
      const inner = part.slice(3, -3);
      const firstNl = inner.indexOf("\\n");
      const lang = firstNl > -1 ? inner.slice(0, firstNl).trim() || "code" : "code";
      const codeText = firstNl > -1 ? inner.slice(firstNl + 1) : inner;
      const explicitName = detectExplicitFileHeader(prevProse);
      if (explicitName) explicitFileCount += 1;
      const fileName = explicitName || guessFileName(prevProse, lang, zipFiles.length + 1);
      if (explicitName || !SHELL_OR_NOTE_LANGS.has(lang.toLowerCase())) {
        zipFiles.push({ name: fileName, content: codeText });
      }
      const box = document.createElement("div");
      box.className = "code-blk";
      const hd = document.createElement("div");
      hd.className = "code-hd";
      const span = document.createElement("span");
      span.textContent = (explicitName ? fileName + " (" + lang + ")" : lang);
      const copyBtn = document.createElement("button");
      copyBtn.className = "sm";
      copyBtn.textContent = "Copy";
      copyBtn.onclick = () => {
        navigator.clipboard?.writeText(codeText);
        showToast("Kode disalin");
      };
      hd.append(span, copyBtn);
      const pre = document.createElement("pre");
      pre.textContent = codeText;
      box.append(hd, pre);
      container.appendChild(box);
      prevProse = "";
    } else if (part) {
      prevProse = part;
      const span = document.createElement("span");
      span.textContent = part;
      container.appendChild(span);
    }
  }
  const distinctExts = new Set(zipFiles.map((f) => (f.name.split(".").pop() || "").toLowerCase()));
  if (zipFiles.length >= 2 && (explicitFileCount >= 2 || distinctExts.size >= 2)) {
    const bar = document.createElement("div");
    bar.className = "row";
    bar.style.marginTop = "8px";
    const zipBtn = document.createElement("button");
    zipBtn.className = "sm primary";
    zipBtn.textContent = "Download Proyek Lengkap (.ZIP · " + zipFiles.length + " file)";
    zipBtn.onclick = () => {
      const blob = buildZipBlob(zipFiles);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "bebas-ai-project.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      showToast("File ZIP diunduh (" + zipFiles.length + " file)");
    };
    bar.appendChild(zipBtn);
    container.appendChild(bar);
  }
}

function renderMessages() {
  const box = $("chatMessages");
  box.innerHTML = "";
  if (state.messages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "card muted";
    empty.textContent = "Siap digunakan! Pilih mode Coding / Foto Error / Mode Bebas, lalu kirim pertanyaan atau tekan Ctrl+V untuk menempel screenshot error kode.";
    box.appendChild(empty);
    return;
  }
  for (const m of state.messages) {
    const div = document.createElement("div");
    div.className = "msg " + (m.role === "user" ? "user" : "assistant");
    const meta = document.createElement("div");
    meta.className = "msg-meta";
    meta.textContent = m.role === "user" ? "Kamu" : ("AI • " + (m.meta || state.mode));
    const body = document.createElement("div");
    if (m.role === "assistant") {
      renderMarkdownSafe(body, m.text);
    } else {
      body.textContent = m.text;
    }
    div.append(meta, body);
    if (m.image) {
      const im = document.createElement("img");
      im.src = m.image;
      im.className = "thumb";
      im.style.maxWidth = "420px";
      im.style.maxHeight = "420px";
      div.appendChild(im);
      if (m.role === "assistant") {
        const actRow = document.createElement("div");
        actRow.className = "row";
        actRow.style.marginTop = "8px";
        const dlBtn = document.createElement("button");
        dlBtn.className = "sm";
        dlBtn.textContent = "Download Gambar";
        dlBtn.onclick = () => {
          const a = document.createElement("a");
          a.href = m.image;
          a.download = "bebas-ai-image.png";
          a.click();
        };
        const vidBtn = document.createElement("button");
        vidBtn.className = "sm primary";
        vidBtn.textContent = "Animasikan ke Video ->";
        vidBtn.onclick = () => {
          state.videoAttachment = m.image;
          $("vidImgLabel").textContent = "Gambar dari Chat terpasang";
          $("clearVidImgBtn").classList.remove("hidden");
          document.querySelector('.nav button[data-tab="media"]')?.click();
          showToast("Gambar siap dijadikan video!");
        };
        actRow.append(dlBtn, vidBtn);
        div.appendChild(actRow);
      }
    }
    box.appendChild(div);
  }
  box.scrollTop = box.scrollHeight;
}

async function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1400;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        const cx = cv.getContext("2d");
        cx.drawImage(img, 0, 0, w, h);
        resolve(cv.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function attachImageFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const dataUrl = await compressImageFile(file);
  state.imageAttachment = dataUrl;
  $("chatImgEl").src = dataUrl;
  $("chatImgPreview").classList.remove("hidden");
  showToast("Gambar siap dianalisis");
}

function renderQuickChips(mode) {
  const box = $("quickChips");
  if (!box) return;
  box.innerHTML = "";
  const templates = {
    auto: [
      { label: "Buat Gambar", text: "Buatkan gambar ilustrasi seorang siswa duduk di teras sekolah sore hari tertiup angin" },
      { label: "Browsing Info Live", text: "Cari info terbaru tentang " },
      { label: "Mikir & Arsitektur", text: "Mikir mendalam: rancang arsitektur sistem dan analisis trade-off untuk " },
      { label: "Buat Website Lengkap", text: "Buatkan landing page modern responsif dark-theme lengkap untuk: " },
    ],
    coding: [
      { label: "Fix Bug Kode", text: "Temukan bug pada kode berikut dan berikan patch perbaikannya:\\n" },
      { label: "Buat REST API", text: "Buatkan endpoint REST API lengkap dengan validasi error:" },
    ],
    android: [
      { label: "Analisa Logcat Crash", text: "Analisa Logcat Android berikut, jelaskan penyebab crash & berikan kode Kotlin/Java perbaikannya:\\n" },
      { label: "Fix Gradle Sync Error", text: "Perbaiki error build.gradle Android berikut dan sertakan versi dependency yang kompatibel:\\n" },
      { label: "Jetpack Compose / WebView", text: "Buatkan implementasi fitur Android (Kotlin) untuk: " },
    ],
    web: [
      { label: "Fix Error API / CORS", text: "Analisa error API/CORS/HTTP berikut pada aplikasi web & berikan perbaikan backend + frontend:\\n" },
      { label: "Fix UI / JS Bug", text: "Perbaiki bug HTML/CSS/TypeScript berikut agar responsif di HP dan desktop:\\n" },
    ],
    security: [
      { label: "Audit OWASP Top 10", text: "Audit kode/endpoint web milik saya ini dari sisi OWASP Top 10 (XSS, SQLi, IDOR, Auth, CSRF, SSRF), tunjukkan celah & tulis patch amannya:\\n" },
      { label: "Review Header CSP & CORS", text: "Periksa konfigurasi HTTP security headers (CSP, CORS, Cookie HttpOnly/SameSite) berikut untuk aplikasi produksi:\\n" },
      { label: "Checklist Pentest Terotorisasi", text: "Buatkan checklist pengujian keamanan & verifikasi defensif untuk menguji bug aplikasi web milik saya pada fitur: " },
    ],
    browse: [
      { label: "Cari Berita / Info Live", text: "Cari info terbaru dari web tentang " },
      { label: "Baca & Rangkum URL", text: "Buka dan rangkum isi halaman https://" },
    ],
    vision: [
      { label: "Baca Screenshot Error", text: "Baca screenshot error/kode yang saya lampirkan, jelaskan penyebabnya dan tulis solusi lengkapnya." },
    ],
    image: [
      { label: "Contoh Ilustrasi Anime/Realistis", text: "Buat gambar ilustrasi seorang siswa duduk di teras sekolah sore hari tertiup angin, pencahayaan hangat" },
      { label: "Logo / UI Konsep", text: "Modern sleek dark streaming app icon neon cyan glow, minimal vector" },
    ],
    bebas: [
      { label: "Prompt Bebas (/bebas)", text: "" },
    ],
    reasoning: [
      { label: "Arsitektur Sistem", text: "Mikir langkah demi langkah, analisa arsitektur & edge case untuk: " },
    ],
  };
  for (const item of templates[mode] || []) {
    if (!item.text) continue;
    const btn = document.createElement("button");
    btn.className = "sm";
    btn.type = "button";
    btn.textContent = "+ " + item.label;
    btn.onclick = () => {
      $("chatInput").value = item.text;
      $("chatInput").focus();
    };
    box.appendChild(btn);
  }
}

function updateModeUi(mode) {
  state.mode = mode;
  document.querySelectorAll(".mode-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === mode);
  });
  const hints = {
    auto: "Auto Pintar: otomatis pilihkan modul terbaik (Gambar FLUX, Browsing Live, Coding Pro, Mikir 120B, atau Dolphin Open-Weight).",
    coding: "Coding Pro: Gemini 3.6 Flash (auto-failover Qwen 32B / GPU) — kode lengkap siap tempel.",
    android: "Android Debug: Gemini 3.6 Flash / Qwen 32B — Kotlin, Compose, Gradle, & Logcat fix lengkap.",
    web: "Website & API Pro: Gemini 3.6 Flash / Qwen 32B — HTML/CSS/.mjs/.ts lengkap responsif.",
    security: "Audit Keamanan Web (OWASP): temukan celah & tulis patch perbaikan lengkap.",
    browse: "Browsing Live (Edge Search): ambil data web/URL real-time & rangkum dengan link sumber.",
    vision: "Vision Debug: Upload atau Ctrl+V screenshot bug Android/Web untuk diperbaiki.",
    image: "Generate Gambar (FLUX.1): tulis deskripsi gambar Bahasa Indonesia/Inggris, otomatis diterjemahkan.",
    bebas: "Mode Bebas (Abliterated / Dolphin / Mistral Open-Weight): jawaban teknis & kreatif langsung tanpa ceramah penolakan.",
    reasoning: "Modul Mikir Dalam: Cloudflare GPT-OSS 120B / Qwen3.8 27B step-by-step (tanpa habiskan kuota Gemini).",
  };
  $("modeHint").textContent = hints[mode] || "";
  renderQuickChips(mode);
  const routeMap = {
    auto: "bebas/auto",
    coding: "bebas/coding-auto",
    android: "bebas/android-debug",
    web: "bebas/web-debug",
    security: "bebas/security-audit",
    browse: "bebas/browse",
    vision: "bebas/vision-coding",
    bebas: "bebas/uncensored",
    reasoning: "bebas/deepseek",
  };
  if (routeMap[mode]) $("modelSelect").value = routeMap[mode];
}

function updateSnippets() {
  const origin = location.origin;
  $("baseUrlLabel").textContent = origin;
  const sampleKey = (state.keys[0] && state.keys[0].prefix) ? "sk-bebas-PASTE_KEY_KAMU" : "sk-bebas-BUAT_KEY_DULU";
  $("snippetOpenCode").textContent = JSON.stringify({
    provider: "openai-compatible",
    baseURL: origin + "/v1",
    apiKey: sampleKey,
    models: ["bebas/coding-auto", "bebas/vision-coding", "bebas/uncensored", "@cf/qwen/qwen2.5-coder-32b-instruct"]
  }, null, 2);
  $("snippetCurl").textContent =
    "curl -X POST " + origin + "/v1/chat/completions \\\\\\n" +
    "  -H \\"Authorization: Bearer " + sampleKey + "\\" \\\\\\n" +
    "  -H \\"Content-Type: application/json\\" \\\\\\n" +
    "  -d '{\\"model\\":\\"bebas/coding-auto\\",\\"messages\\":[{\\"role\\":\\"user\\",\\"content\\":\\"Buat fungsi sort TypeScript\\"}]}'";
  $("snippetAntigravity").textContent = JSON.stringify({
    mcpServers: {
      "bebas-ai": {
        command: "node",
        args: ["c:/Users/dewac/Desktop/ujich/bebas-ai/cli/mcp-server.mjs"],
        env: {
          BEBAS_AI_URL: origin,
          BEBAS_AI_KEY: sampleKey
        }
      }
    }
  }, null, 2);
  $("snippetWinCli").textContent =
    "# 1. Simpan API key sekali:\\n" +
    "node cli/bebas.mjs setup --key " + sampleKey + "\\n\\n" +
    "# 2. Pasang perintah global 'bebas' (tanpa Admin):\\n" +
    "powershell -ExecutionPolicy Bypass -File cli/install-cli.ps1\\n\\n" +
    "# 3. Pakai di terminal Windows:\\n" +
    "bebas \\"Buat fungsi login Android Kotlin\\"\\n" +
    "bebas --mode bebas \\"Prompt bebas tanpa sensor\\"\\n" +
    "bebas --image screenshot.png \\"Kenapa error ini?\\"";
}

function renderTables() {
  const kb = $("keysTbody");
  kb.innerHTML = "";
  if (state.keys.length === 0) {
    const tr = document.createElement("tr");
    tr.innerHTML = '<td colspan="6" class="muted">Belum ada API key. Buat satu key di atas untuk CLI / agen coding.</td>';
    kb.appendChild(tr);
  } else {
    for (const k of state.keys) {
      const tr = document.createElement("tr");
      const td1 = document.createElement("td"); td1.textContent = k.name;
      const td2 = document.createElement("td"); td2.textContent = k.prefix;
      const td3 = document.createElement("td"); td3.textContent = k.scope;
      const td4 = document.createElement("td"); td4.textContent = String(k.requestCount || 0) + " req";
      const td5 = document.createElement("td"); td5.textContent = k.enabled ? "Aktif" : "Nonaktif";
      td5.className = k.enabled ? "status-ok" : "status-warn";
      const td6 = document.createElement("td");
      const tog = document.createElement("button"); tog.className = "sm"; tog.textContent = k.enabled ? "Jeda" : "Aktifkan";
      tog.onclick = async () => { await api("/api/keys/" + k.id, { method: "PATCH", body: JSON.stringify({ enabled: !k.enabled }) }); loadBootstrap(); };
      const del = document.createElement("button"); del.className = "sm danger"; del.style.marginLeft = "6px"; del.textContent = "Hapus";
      del.onclick = async () => { await api("/api/keys/" + k.id, { method: "DELETE" }); loadBootstrap(); };
      td6.append(tog, del);
      tr.append(td1, td2, td3, td4, td5, td6);
      kb.appendChild(tr);
    }
  }

  const pb = $("providersTbody");
  pb.innerHTML = "";
  const cfRow = document.createElement("tr");
  cfRow.innerHTML = '<td><strong>cloudflare</strong></td><td>Built-in Edge AI (Gratis Otomatis)</td><td>Qwen2.5-Coder / Llama 3.3 70B / GPT-OSS 120B / Llama 4 Vision / Flux-1</td><td>-</td><td class="status-ok">Siap 10k Neurons/hr</td><td>Otomatis</td>';
  pb.appendChild(cfRow);

  for (const p of state.providers) {
    const tr = document.createElement("tr");
    const cooling = p.cooldownUntil > Date.now();
    const hasHb = Boolean(p.nodeId && p.lastHeartbeatAt);
    const hbAgeSec = hasHb ? Math.max(0, Math.round((Date.now() - p.lastHeartbeatAt) / 1000)) : 0;
    const isStale = hasHb && hbAgeSec > 180;
    const td1 = document.createElement("td"); td1.textContent = p.nodeId ? (p.provider + " [" + p.nodeId + "]") : p.provider;
    const td2 = document.createElement("td"); td2.textContent = p.label + " (" + p.keyPreview + ")";
    const td3 = document.createElement("td"); td3.textContent = (p.availableModels && p.availableModels.length) ? p.availableModels.join(", ") : (p.defaultModel || "default");
    const td4 = document.createElement("td"); td4.textContent = String(p.usageCount || 0);
    const td5 = document.createElement("td");
    td5.textContent = !p.enabled ? "Nonaktif" : isStale ? "Offline (" + Math.round(hbAgeSec / 60) + "m lalu, skip)" : hasHb ? "Node Online (" + hbAgeSec + "d)" : cooling ? "Cooldown 429" : (p.lastError ? "Warn" : "Aktif");
    td5.className = !p.enabled || isStale ? "status-warn" : (cooling || p.lastError) ? "status-err" : "status-ok";
    if (p.lastError) td5.title = p.lastError;
    const td6 = document.createElement("td");
    const tst = document.createElement("button"); tst.className = "sm"; tst.textContent = "Uji";
    tst.onclick = async () => {
      tst.disabled = true; tst.textContent = "...";
      const r = await api("/api/providers/" + p.id + "/test", { method: "POST" });
      const d = await r.json();
      showToast(d.ok ? ("OK (" + d.latencyMs + "ms)") : ("Gagal: " + d.detail));
      loadBootstrap();
    };
    const del = document.createElement("button"); del.className = "sm danger"; del.style.marginLeft = "6px"; del.textContent = "Hapus";
    del.onclick = async () => { await api("/api/providers/" + p.id, { method: "DELETE" }); loadBootstrap(); };
    td6.append(tst, del);
    tr.append(td1, td2, td3, td4, td5, td6);
    pb.appendChild(tr);
  }
}

async function loadBootstrap() {
  const statusRes = await api("/api/auth/status", { method: "GET" });
  const st = await statusRes.json().catch(() => ({ authenticated: false, needsSetup: false }));
  if (!st.authenticated) {
    $("authScreen").classList.remove("hidden");
    $("appShell").classList.add("hidden");
    $("authSubtitle").textContent = st.needsSetup
      ? "Setup pertama: buat password admin baru untuk mengamankan studio & kuota AI kamu."
      : "Masuk dengan Password Admin untuk membuka Studio & Gateway.";
    $("authSubmitBtn").textContent = st.needsSetup ? "Simpan Password & Masuk" : "Masuk ke Studio";
    $("authSubmitBtn").dataset.setup = st.needsSetup ? "1" : "0";
    return;
  }
  const res = await api("/api/bootstrap", { method: "GET" });
  if (res.status === 401) {
    $("authScreen").classList.remove("hidden");
    $("appShell").classList.add("hidden");
    return;
  }
  const data = await res.json();
  $("authScreen").classList.add("hidden");
  $("appShell").classList.remove("hidden");

  state.models = data.models || [];
  state.keys = data.keys || [];
  state.providers = data.providers || [];
  state.chats = data.chats || [];

  const sel = $("modelSelect");
  const prev = sel.value;
  sel.innerHTML = "";
  for (const m of state.models.filter((x) => x.category !== "image" && x.category !== "video")) {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.label + (m.requiresKey ? " [Key]" : "");
    sel.appendChild(opt);
  }
  if (prev) sel.value = prev;
  else updateModeUi(state.mode);

  $("statReq").textContent = String(data.stats?.totalRequests || 0);
  const activeCount = 1 + state.providers.filter((p) => p.enabled).length;
  $("statPool").textContent = activeCount + " aktif";
  $("statFailover").textContent = data.settings?.autoFailover ? "ON" : "OFF";
  $("setAutoFailover").checked = Boolean(data.settings?.autoFailover);
  $("setCodingPrompt").value = data.settings?.codingSystemPrompt || "";
  $("setAndroidPrompt").value = data.settings?.androidSystemPrompt || "";
  $("setWebPrompt").value = data.settings?.webSystemPrompt || "";
  $("setSecurityPrompt").value = data.settings?.securitySystemPrompt || "";
  $("setBebasPrompt").value = data.settings?.bebasSystemPrompt || "";
  if (data.telegram) {
    $("tgChannelId").value = data.telegram.channelId || "";
    $("tgAutoSync").checked = data.telegram.autoSync !== false;
    $("tgStatusText").textContent = data.telegram.configured
      ? "Telegram Cloud aktif (" + data.telegram.botPreview + " -> " + data.telegram.channelId + ")" + (data.telegram.lastSyncAt ? " • Sync terakhir: " + data.telegram.lastSyncAt.slice(11, 19) + " UTC" : "")
      : "Belum dikonfigurasi: isi Bot Token & Channel ID untuk auto-backup JSON chat ke Cloud Telegram.";
  }
  renderQuickChips(state.mode);
  renderChatHistory();

  if (!state.threadId && state.messages.length === 0 && state.chats.length > 0) {
    await loadThread(state.chats[0].id);
  }

  renderTables();
  updateSnippets();
  renderMessages();
}

function renderChatHistory() {
  const list = $("chatHistoryList");
  if (!list) return;
  list.innerHTML = "";
  if (state.chats.length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.style.fontSize = "12px";
    empty.textContent = "Belum ada riwayat tersimpan.";
    list.appendChild(empty);
    return;
  }
  for (const t of state.chats) {
    const row = document.createElement("div");
    row.className = "row";
    row.style.gap = "4px";
    const btn = document.createElement("button");
    btn.className = "sm";
    btn.style.flex = "1";
    btn.style.textAlign = "left";
    btn.style.overflow = "hidden";
    btn.style.textOverflow = "ellipsis";
    btn.style.whiteSpace = "nowrap";
    if (t.id === state.threadId) btn.style.borderColor = "var(--accent)";
    btn.textContent = (t.telegramFileId ? "[Tele] " : "") + t.title;
    btn.title = t.title + " (" + t.model + ")";
    btn.onclick = () => loadThread(t.id);
    const del = document.createElement("button");
    del.className = "sm danger";
    del.textContent = "x";
    del.onclick = async (e) => {
      e.stopPropagation();
      await api("/api/chats/" + encodeURIComponent(t.id), { method: "DELETE" });
      if (state.threadId === t.id) {
        state.threadId = null;
        state.messages = [];
      }
      await loadBootstrap();
    };
    row.append(btn, del);
    list.appendChild(row);
  }
}

async function loadThread(id) {
  const res = await api("/api/chats/" + encodeURIComponent(id), { method: "GET" });
  if (!res.ok) return;
  const data = await res.json();
  if (!data.thread) return;
  state.threadId = data.thread.id;
  state.messages = (data.thread.messages || []).map((m) => ({
    id: m.id,
    role: m.role,
    text: m.text,
    image: m.image,
    meta: m.meta,
    createdAt: m.createdAt,
  }));
  if (data.thread.mode) {
    updateModeUi(data.thread.mode);
  }
  if (data.thread.model && $("modelSelect").querySelector('option[value="' + data.thread.model + '"]')) {
    $("modelSelect").value = data.thread.model;
  }
  renderChatHistory();
  renderMessages();
}

async function saveActiveThread(syncTelegram = true) {
  if (state.messages.length === 0) return;
  const res = await api("/api/chats/save", {
    method: "POST",
    body: JSON.stringify({
      id: state.threadId || undefined,
      mode: state.mode,
      model: $("modelSelect").value || "bebas/coding-auto",
      messages: state.messages.map((m) => ({
        id: m.id || "",
        role: m.role,
        text: m.text,
        image: m.image,
        meta: m.meta,
        createdAt: m.createdAt || new Date().toISOString(),
      })),
      syncTelegram,
    }),
  });
  if (res.ok) {
    const saved = await res.json();
    if (saved.thread?.id) state.threadId = saved.thread.id;
  }
}

async function handleAuthSubmit() {
  const pw = $("authPassword").value;
  const isSetup = $("authSubmitBtn").dataset.setup === "1";
  const path = isSetup ? "/api/auth/setup" : "/api/auth/login";
  const res = await api(path, { method: "POST", body: JSON.stringify({ password: pw }) });
  const data = await res.json();
  if (!res.ok) {
    $("authErr").textContent = data.error || "Gagal masuk";
    $("authErr").classList.remove("hidden");
    return;
  }
  $("authErr").classList.add("hidden");
  $("authPassword").value = "";
  await loadBootstrap();
}

async function sendChat() {
  const text = $("chatInput").value.trim();
  const img = state.imageAttachment;
  if (!text && !img) return;
  $("chatInput").value = "";
  state.imageAttachment = null;
  $("chatImgPreview").classList.add("hidden");

  const lowText = text.toLowerCase();
  const isImageRequest =
    !img &&
    (state.mode === "image" ||
      lowText.startsWith("/gambar") ||
      lowText.startsWith("/img") ||
      lowText.startsWith("/image") ||
      new RegExp("^(?:tolong\\\\s+|coba\\\\s+)?(?:(?:buatkan|buatin|buat|bikin|bikinkan|generate)\\\\s+(?:(?:saya|aku|kami|kita)\\\\s+)?(?:gambar|foto|ilustrasi|image|logo|poster|lukisan|picture)\\\\b|(?:gambarin|gambarkan)\\\\b)", "i").test(text));

  const userMsg = { role: "user", text: text || "Tolong analisa gambar / kode ini.", image: img };
  state.messages.push(userMsg);
  const assistantMsg = { role: "assistant", text: "...", meta: isImageRequest ? "menggambar via FLUX.1..." : "memproses..." };
  state.messages.push(assistantMsg);
  renderMessages();

  $("sendChatBtn").disabled = true;
  try {
    if (isImageRequest) {
      const imgRes = await api("/api/media/image", {
        method: "POST",
        body: JSON.stringify({ prompt: text, steps: 4 }),
      });
      const imgData = await imgRes.json();
      const b64 = imgData.data?.[0]?.b64_json;
      if (!imgRes.ok || !b64) {
        assistantMsg.text = "Gagal membuat gambar: " + (imgData.error?.message || "HTTP " + imgRes.status);
        assistantMsg.meta = "gagal";
      } else {
        assistantMsg.image = "data:image/png;base64," + b64;
        assistantMsg.text = "Gambar selesai dibuat (Prompt: " + (imgData.data?.[0]?.revised_prompt || text) + ")";
        assistantMsg.meta = "[Modul: image] • " + (imgData.provider || "cloudflare") + " • " + (imgData.model || "flux-1-schnell");
      }
      renderMessages();
      await saveActiveThread(true);
      loadBootstrap().catch(() => {});
      return;
    }

    const apiMessages = state.messages.slice(0, -1).map((m) => {
      if (m.role === "user" && m.image) {
        return {
          role: "user",
          content: [
            { type: "text", text: m.text },
            { type: "image_url", image_url: { url: m.image } },
          ],
        };
      }
      return { role: m.role, content: m.text };
    });

    const chosenModelVal = $("modelSelect").value || "bebas/auto";
    const useStream = state.mode !== "bebas" && chosenModelVal !== "bebas/uncensored" && chosenModelVal !== "bebas/abliterated";
    const res = await fetch("/api/studio/chat", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: chosenModelVal,
        mode: state.mode,
        stream: useStream,
        messages: apiMessages,
      }),
    });

    const modUsed = res.headers.get("X-Bebas-Module");
    const servedBy = (modUsed ? "[Modul: " + modUsed + "] • " : "") + (res.headers.get("X-Bebas-Provider") || "pool") + " • " + (res.headers.get("X-Bebas-Model") || "");
    const ctype = res.headers.get("content-type") || "";
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({ error: { message: "HTTP " + res.status } }));
      assistantMsg.text = "Error: " + (errJson.error?.message || JSON.stringify(errJson));
      assistantMsg.meta = "gagal";
      renderMessages();
      return;
    }

    if (ctype.includes("text/event-stream") && res.body) {
      assistantMsg.text = "";
      assistantMsg.meta = servedBy;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx = buf.indexOf("\\n");
        while (idx >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          idx = buf.indexOf("\\n");
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]" || !payload) continue;
          try {
            const j = JSON.parse(payload);
            const deltaObj = j.choices?.[0]?.delta || {};
            const delta = deltaObj.content || "";
            const rDelta = deltaObj.reasoning_content || "";
            if (delta) {
              assistantMsg.text += delta;
              renderMessages();
            } else if (rDelta && !assistantMsg.text) {
              assistantMsg.meta = servedBy + " (berpikir...)";
              renderMessages();
            }
          } catch {}
        }
      }
      if (!assistantMsg.text) assistantMsg.text = "(Tidak ada teks diterima)";
      renderMessages();
    } else {
      const json = await res.json();
      assistantMsg.text = json.choices?.[0]?.message?.content || JSON.stringify(json);
      assistantMsg.meta = servedBy;
      renderMessages();
    }
    await saveActiveThread(true);
    loadBootstrap().catch(() => {});
  } finally {
    $("sendChatBtn").disabled = false;
  }
}

async function generateImage() {
  const prompt = $("imgPrompt").value.trim();
  if (!prompt) return showToast("Isi prompt gambar dulu");
  $("genImgBtn").disabled = true;
  $("imgResultBox").innerHTML = '<span class="muted">Sedang menggambar via FLUX.1...</span>';
  try {
    const res = await api("/api/media/image", {
      method: "POST",
      body: JSON.stringify({ prompt, steps: Number($("imgSteps").value) || 4 }),
    });
    const data = await res.json();
    const b64 = data.data?.[0]?.b64_json;
    if (!res.ok || !b64) {
      $("imgResultBox").innerHTML = '<span class="status-err">' + (data.error?.message || "Gagal membuat gambar") + "</span>";
      return;
    }
    const url = "data:image/png;base64," + b64;
    state.lastGeneratedImage = url;
    const img = document.createElement("img");
    img.src = url;
    $("imgResultBox").innerHTML = "";
    $("imgResultBox").appendChild(img);
    $("dlImgBtn").classList.remove("hidden");
    $("sendImgToVidBtn").classList.remove("hidden");
    showToast("Gambar berhasil dibuat");
  } finally {
    $("genImgBtn").disabled = false;
  }
}

async function generateVideo() {
  const engine = $("vidEngine").value;
  const prompt = $("vidPrompt").value.trim() || "cinematic smooth motion, high quality";
  const imgUrl = state.videoAttachment || undefined;
  if (engine === "wan21" && !imgUrl) {
    return showToast("Wan 2.1 membutuhkan gambar input! Upload atau klik Kirim ke Video dari Flux.");
  }
  $("genVidBtn").disabled = true;
  $("vidStatus").textContent = "Mengunggah & masuk antrean ZeroGPU...";
  $("vidResultBox").innerHTML = '<span class="muted">Menunggu proses GPU cloud...</span>';
  $("dlVidBtn").classList.add("hidden");

  try {
    const res = await api("/api/media/video-start", {
      method: "POST",
      body: JSON.stringify({
        engine,
        prompt,
        imageDataUrl: imgUrl,
        durationSeconds: Number($("vidDuration").value) || 2,
      }),
    });
    const started = await res.json();
    if (!res.ok || !started.eventId) {
      $("vidStatus").textContent = "Gagal: " + (started.error?.message || "HTTP " + res.status);
      return;
    }

    $("vidStatus").textContent = "GPU sedang merender video (SSE streaming)...";
    const streamRes = await fetch(
      "/api/media/video-stream?engine=" +
        encodeURIComponent(started.engine) +
        "&fnName=" +
        encodeURIComponent(started.fnName) +
        "&eventId=" +
        encodeURIComponent(started.eventId),
      { credentials: "include" }
    );
    if (!streamRes.ok || !streamRes.body) {
      $("vidStatus").textContent = "Stream ZeroGPU gagal (HTTP " + streamRes.status + ")";
      return;
    }

    const reader = streamRes.body.getReader();
    const decoder = new TextDecoder();
    let sseBuf = "";
    let finalVideoUrl = "";
    let evtName = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sseBuf += decoder.decode(value, { stream: true });
      let nl = sseBuf.indexOf("\\n");
      while (nl >= 0) {
        const line = sseBuf.slice(0, nl).trim();
        sseBuf = sseBuf.slice(nl + 1);
        nl = sseBuf.indexOf("\\n");
        if (line.startsWith("event:")) evtName = line.slice(6).trim();
        if (line.startsWith("data:")) {
          const payload = line.slice(5).trim();
          if (evtName === "generating") {
            $("vidStatus").textContent = "GPU sedang memproses frame video...";
          } else if (evtName === "error") {
            $("vidStatus").textContent = "Antrean ZeroGPU penuh/limit: " + payload;
          } else if (evtName === "complete" && payload) {
            try {
              const arr = JSON.parse(payload);
              const rawUrl = arr?.[0]?.video?.url || arr?.[0]?.url;
              const rawPath = arr?.[0]?.video?.path || arr?.[0]?.path;
              finalVideoUrl = rawUrl || (rawPath ? started.spaceUrl + "/gradio_api/file=" + encodeURIComponent(rawPath) : "");
            } catch {}
          }
        }
      }
    }

    if (finalVideoUrl) {
      const proxied = "/api/media/proxy-video?url=" + encodeURIComponent(finalVideoUrl);
      $("vidStatus").textContent = "Video selesai!";
      const vid = document.createElement("video");
      vid.controls = true;
      vid.autoplay = true;
      vid.loop = true;
      vid.playsInline = true;
      vid.src = proxied;
      $("vidResultBox").innerHTML = "";
      $("vidResultBox").appendChild(vid);
      $("dlVidBtn").href = proxied;
      $("dlVidBtn").classList.remove("hidden");
    } else if (!$("vidStatus").textContent.includes("Antrean")) {
      $("vidStatus").textContent = "Video gagal diproses (kuota GPU publik sedang padat, coba lagi atau pasang token Hugging Face).";
    }
  } finally {
    $("genVidBtn").disabled = false;
  }
}

document.querySelectorAll(".nav button").forEach((btn) => {
  btn.onclick = () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll(".nav button").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("hidden", p.id !== "tab-" + tab));
    $("pageTitle").textContent = btn.textContent;
    $("sidebar").classList.remove("open");
  };
});

document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.onclick = () => updateModeUi(btn.dataset.mode);
});

$("openDrawerBtn").onclick = () => $("sidebar").classList.add("open");
$("closeDrawerBtn").onclick = () => $("sidebar").classList.remove("open");
$("authSubmitBtn").onclick = handleAuthSubmit;
$("authPassword").addEventListener("keydown", (e) => { if (e.key === "Enter") handleAuthSubmit(); });
$("logoutBtn").onclick = async () => { await api("/api/auth/logout", { method: "POST" }); loadBootstrap(); };
$("refreshStatusBtn").onclick = loadBootstrap;
$("sendChatBtn").onclick = sendChat;
$("newChatBtn").onclick = () => {
  state.threadId = null;
  state.messages = [];
  updateModeUi("auto");
  renderChatHistory();
  renderMessages();
  showToast("Sesi chat baru dimulai");
};
$("clearChatBtn").onclick = () => {
  state.threadId = null;
  state.messages = [];
  updateModeUi("auto");
  renderChatHistory();
  renderMessages();
};
$("modelSelect").onchange = () => {
  if (state.messages.length > 0) {
    saveActiveThread(false).catch(() => {});
    showToast("Model diganti ke " + $("modelSelect").value + " — riwayat chat tetap aktif!");
  }
};
$("chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChat(); }
});
$("attachImageBtn").onclick = () => $("chatImageInput").click();
$("chatImageInput").onchange = (e) => { if (e.target.files?.[0]) attachImageFile(e.target.files[0]); };
$("removeImgBtn").onclick = () => { state.imageAttachment = null; $("chatImgPreview").classList.add("hidden"); };
document.addEventListener("paste", (e) => {
  const items = e.clipboardData?.items || [];
  for (const it of items) {
    if (it.type.startsWith("image/")) {
      const f = it.getAsFile();
      if (f) attachImageFile(f);
    }
  }
});

$("genImgBtn").onclick = generateImage;
$("dlImgBtn").onclick = () => {
  if (!state.lastGeneratedImage) return;
  const a = document.createElement("a");
  a.href = state.lastGeneratedImage;
  a.download = "bebas-ai-flux.png";
  a.click();
};
$("sendImgToVidBtn").onclick = () => {
  if (!state.lastGeneratedImage) return;
  state.videoAttachment = state.lastGeneratedImage;
  $("vidImgLabel").textContent = "Gambar dari FLUX terpasang";
  $("clearVidImgBtn").classList.remove("hidden");
  showToast("Gambar siap diubah jadi video di panel kanan");
};
$("pickVidImgBtn").onclick = () => $("vidImgInput").click();
$("vidImgInput").onchange = async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  state.videoAttachment = await compressImageFile(f);
  $("vidImgLabel").textContent = f.name;
  $("clearVidImgBtn").classList.remove("hidden");
};
$("clearVidImgBtn").onclick = () => {
  state.videoAttachment = null;
  $("vidImgLabel").textContent = "Belum ada gambar";
  $("clearVidImgBtn").classList.add("hidden");
};
$("genVidBtn").onclick = generateVideo;

$("createKeyBtn").onclick = async () => {
  const res = await api("/api/keys", {
    method: "POST",
    body: JSON.stringify({ name: $("newKeyName").value, scope: $("newKeyScope").value }),
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || "Gagal buat key");
  $("createdKeyValue").textContent = data.plaintextKey;
  $("createdKeyAlert").classList.remove("hidden");
  $("newKeyName").value = "";
  loadBootstrap();
};
$("copyCreatedKeyBtn").onclick = () => {
  navigator.clipboard?.writeText($("createdKeyValue").textContent);
  showToast("API key disalin");
};
$("copySnippet1").onclick = () => { navigator.clipboard?.writeText($("snippetOpenCode").textContent); showToast("Disalin"); };
$("copySnippet2").onclick = () => { navigator.clipboard?.writeText($("snippetCurl").textContent); showToast("Disalin"); };
$("copySnippet3").onclick = () => { navigator.clipboard?.writeText($("snippetAntigravity").textContent); showToast("Config Antigravity disalin"); };
$("copySnippet4").onclick = () => { navigator.clipboard?.writeText($("snippetWinCli").textContent); showToast("Perintah CLI disalin"); };

$("prvType").onchange = () => {
  $("prvBaseUrlRow").classList.toggle("hidden", $("prvType").value !== "custom");
};
$("addPrvBtn").onclick = async () => {
  const res = await api("/api/providers", {
    method: "POST",
    body: JSON.stringify({
      provider: $("prvType").value,
      label: $("prvLabel").value,
      apiKey: $("prvKey").value,
      defaultModel: $("prvModel").value,
      baseUrl: $("prvBaseUrl").value,
    }),
  });
  const d = await res.json();
  if (!res.ok) return showToast(d.error || "Gagal menambah provider");
  $("prvLabel").value = ""; $("prvKey").value = ""; $("prvModel").value = "";
  showToast("Provider ditambahkan ke pool failover");
  loadBootstrap();
};

$("saveSettingsBtn").onclick = async () => {
  const res = await api("/api/settings", {
    method: "POST",
    body: JSON.stringify({
      autoFailover: $("setAutoFailover").checked,
      codingSystemPrompt: $("setCodingPrompt").value,
      androidSystemPrompt: $("setAndroidPrompt").value,
      webSystemPrompt: $("setWebPrompt").value,
      securitySystemPrompt: $("setSecurityPrompt").value,
      bebasSystemPrompt: $("setBebasPrompt").value,
    }),
  });
  if (res.ok) showToast("Pengaturan tersimpan");
  loadBootstrap();
};
$("changePwBtn").onclick = async () => {
  const res = await api("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ password: $("newAdminPw").value }),
  });
  const d = await res.json();
  if (!res.ok) return showToast(d.error || "Gagal ubah password");
  $("newAdminPw").value = "";
  showToast("Password admin diperbarui");
};
$("saveTgBtn").onclick = async () => {
  const res = await api("/api/telegram/config", {
    method: "POST",
    body: JSON.stringify({
      botToken: $("tgBotToken").value,
      channelId: $("tgChannelId").value,
      autoSync: $("tgAutoSync").checked,
      test: true,
    }),
  });
  const d = await res.json();
  if (!res.ok || !d.ok) return showToast("Gagal: " + (d.error || "HTTP " + res.status));
  $("tgBotToken").value = "";
  showToast("Telegram Cloud tersambung & file JSON tes terkirim!");
  loadBootstrap();
};
$("syncNowTgBtn").onclick = async () => {
  await saveActiveThread(false);
  if (!state.threadId) return showToast("Mulai chat dulu sebelum backup");
  const res = await api("/api/telegram/sync/" + encodeURIComponent(state.threadId), { method: "POST" });
  const d = await res.json();
  if (!res.ok || !d.ok) return showToast("Backup gagal: " + (d.error || "Cek setting Telegram"));
  showToast("Backup JSON tersimpan ke Telegram!");
  loadBootstrap();
};
$("restoreTgBtn").onclick = async () => {
  const fileId = $("tgRestoreFileId").value.trim();
  if (!fileId) return showToast("Isi file_id Telegram dulu");
  const res = await api("/api/telegram/restore", {
    method: "POST",
    body: JSON.stringify({ fileId }),
  });
  const d = await res.json();
  if (!res.ok || !d.ok) return showToast("Restore gagal: " + (d.error || "file_id tidak valid"));
  $("tgRestoreFileId").value = "";
  showToast("Chat berhasil direstore dari Telegram!");
  await loadBootstrap();
  if (d.thread?.id) await loadThread(d.thread.id);
};

loadBootstrap();
</script>
</body>
</html>`;
}
