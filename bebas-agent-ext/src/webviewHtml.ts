export interface InitWebviewState {
  baseUrl: string;
  hasApiKey: boolean;
  keySource: string;
  mode: string;
  model: string;
  autoWrites: boolean;
  autoCommands: boolean;
}

export function renderSidebarHtml(nonce: string, cspSource: string): string {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${cspSource} data: https:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Bebas AI Agent</title>
<style nonce="${nonce}">
:root {
  --bg: var(--vscode-sideBar-background, #141519);
  --surface: var(--vscode-editor-background, #1a1b20);
  --surface2: var(--vscode-input-background, #22242b);
  --border: rgba(255,255,255,0.09);
  --borderStrong: rgba(255,255,255,0.16);
  --text: var(--vscode-foreground, #e5e7eb);
  --muted: var(--vscode-descriptionForeground, #9ca3af);
  --accent: #38bdf8;
  --accent2: #2dd4bf;
  --ok: #34d399;
  --warn: #f59e0b;
  --danger: #f87171;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0;height:100%;background:var(--bg);color:var(--text);font-family:var(--vscode-font-family,system-ui,-apple-system,Segoe UI,Roboto,sans-serif);font-size:12.5px}
.app{display:flex;flex-direction:column;height:100vh}

/* Clean Antigravity Top Header */
.topbar{display:flex;align-items:center;gap:6px;padding:7px 10px;border-bottom:1px solid var(--border);background:var(--bg);min-height:38px}
.brand{display:flex;align-items:center;gap:7px;font-weight:600;font-size:12.5px;margin-right:auto;min-width:0;overflow:hidden}
.brand-title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dot{width:8px;height:8px;border-radius:50%;background:var(--ok);box-shadow:0 0 8px rgba(52,211,153,.55);flex-shrink:0}
.dot.busy{background:var(--accent);box-shadow:0 0 10px rgba(56,189,248,.75);animation:pulseDot 1s infinite}
.dot.err{background:var(--danger);box-shadow:0 0 8px rgba(248,113,113,.65)}
@keyframes pulseDot{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.4;transform:scale(.82)}}
@keyframes spinGrid{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}
@keyframes textShimmer{0%{background-position:200% center}100%{background-position:-200% center}}
@keyframes bounceDot{0%,80%,100%{transform:translateY(0);opacity:.35}40%{transform:translateY(-3px);opacity:1}}
@keyframes blinkCursor{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes barSlide{0%{transform:translateX(-100%)}100%{transform:translateX(350%)}}

button{font:inherit;cursor:pointer;border:1px solid var(--border);background:var(--surface2);color:var(--text);border-radius:7px;padding:4px 8px;transition:.15s;display:inline-flex;align-items:center;gap:4px}
button:hover{border-color:var(--borderStrong);background:#2a2d36}
button.ghost{background:transparent;border-color:transparent;color:var(--muted);padding:3px 6px}
button.ghost:hover{background:rgba(255,255,255,0.06);color:var(--text)}
button.primary{background:linear-gradient(135deg,#0284c7,#0d9488);color:#fff;border:0;font-weight:600}
button.primary:hover{filter:brightness(1.08)}
button.confirm-btn{background:#059669;border-color:#10b981;color:#fff;font-weight:600}
button.confirm-btn:hover{background:#10b981}
button.danger{background:rgba(127,29,29,.45);border-color:rgba(248,113,113,.45);color:#fecaca}
button.sm{font-size:11px;padding:3px 7px;border-radius:6px}
button:disabled{opacity:.45;cursor:not-allowed}
select,input,textarea{font:inherit;background:var(--surface2);color:var(--text);border:1px solid var(--border);border-radius:7px;padding:4px 8px;outline:none}
select:focus,input:focus,textarea:focus{border-color:var(--accent)}
.hidden{display:none !important}
.muted{color:var(--muted)}
.row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}

/* Timeline Area */
.timeline{flex:1;overflow-y:auto;padding:12px 11px;display:flex;flex-direction:column;gap:10px}
.welcome-box{margin:auto 0;padding:14px;border:1px solid var(--border);border-radius:12px;background:var(--surface);display:flex;flex-direction:column;gap:10px}
.welcome-hd{font-size:13.5px;font-weight:700;display:flex;align-items:center;gap:8px}
.starter-grid{display:flex;flex-direction:column;gap:6px}
.starter-btn{justify-content:flex-start;text-align:left;padding:7px 10px;border-radius:8px;background:rgba(255,255,255,0.03)}

/* User Message */
.user-bubble{align-self:flex-end;max-width:92%;background:#262930;border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:8px 11px;line-height:1.48;white-space:pre-wrap;word-break:break-word}

/* Checklist Card (Antigravity Progress List) */
.plan-card{border:1px solid var(--border);border-radius:10px;padding:8px 10px;background:var(--surface);margin:0 11px 4px}
.plan-hd{font-size:11px;font-weight:600;color:var(--muted);margin-bottom:6px;display:flex;justify-content:space-between;align-items:center}
.plan-step{display:flex;align-items:center;gap:8px;font-size:12px;padding:3px 0}
.st-icon{width:15px;height:15px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;font-size:11px}
.st-spin{width:12px;height:12px;border:2px dotted var(--accent);border-radius:50%;animation:spinGrid 1.6s linear infinite}
.st-done{color:var(--ok);font-weight:700}
.st-failed{color:var(--danger);font-weight:700}
.st-pending{color:var(--muted)}

/* Activity & Tool Items */
.step-row{display:flex;flex-direction:column;gap:4px;font-size:12px}
.step-head{display:flex;align-items:center;gap:6px;padding:3px 4px;border-radius:6px;color:var(--muted)}
.step-head:hover{background:rgba(255,255,255,0.03)}
.lang-badge{font-size:10px;font-weight:700;padding:1px 5px;border-radius:4px;background:rgba(56,189,248,.14);color:#7dd3fc;border:1px solid rgba(56,189,248,.25);text-transform:uppercase}
.file-link{color:var(--text);font-weight:500;cursor:pointer}
.file-link:hover{text-decoration:underline;color:var(--accent)}
.stat-add{color:var(--ok);font-family:monospace;font-size:11px}
.stat-del{color:var(--danger);font-family:monospace;font-size:11px}

/* Code / Edit / Command Cards (Always Readable!) */
.action-card{border:1px solid var(--border);border-radius:10px;background:var(--surface);overflow:hidden}
.action-card.pending{border-color:rgba(245,158,11,.7);box-shadow:0 0 0 1px rgba(245,158,11,.2)}
.action-card.done{border-color:rgba(52,211,153,.32)}
.action-card.failed,.action-card.rejected{border-color:rgba(248,113,113,.38)}
.action-hd{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 10px;background:rgba(255,255,255,0.025);border-bottom:1px solid var(--border);font-size:11.5px}
.status-pill{font-size:10.5px;font-weight:600;padding:1px 7px;border-radius:999px;white-space:nowrap}
.pill-pending{background:rgba(245,158,11,.18);color:#fcd34d}
.pill-running{background:rgba(56,189,248,.18);color:#7dd3fc}
.pill-done{background:rgba(52,211,153,.16);color:#6ee7b7}
.pill-failed,.pill-rejected{background:rgba(248,113,113,.16);color:#fca5a5}
.pill-reverted{background:rgba(156,163,175,.16);color:#d1d5db}

.diff-box{max-height:240px;overflow:auto;background:#0d0e12;font-family:var(--vscode-editor-font-family,Consolas,monospace);font-size:11px;padding:6px 8px;line-height:1.45}
.d-add{color:#6ee7b7;background:rgba(16,185,129,.12);display:block;white-space:pre}
.d-del{color:#fca5a5;background:rgba(239,68,68,.13);display:block;white-space:pre}
.d-ctx{color:#9ca3af;display:block;white-space:pre}
.term-cmd{padding:6px 10px;font-family:var(--vscode-editor-font-family,Consolas,monospace);font-size:11.5px;background:#101217;color:#93c5fd;border-bottom:1px solid var(--border);word-break:break-all}
.term-out{max-height:200px;overflow:auto;padding:7px 10px;background:#0b0c10;font-family:var(--vscode-editor-font-family,Consolas,monospace);font-size:11px;white-space:pre-wrap;color:#d1d5db;margin:0}
.card-actions{display:flex;gap:6px;padding:6px 10px;border-top:1px solid var(--border);background:rgba(255,255,255,0.015);flex-wrap:wrap;align-items:center}

/* Thinking / Assistant Output */
details.thought-box{font-size:12px;color:var(--muted)}
details.thought-box summary{cursor:pointer;user-select:none;padding:2px 0;display:flex;align-items:center;gap:6px}
details.thought-box pre{margin:5px 0 0;padding:8px;border-radius:8px;background:#0e1015;border:1px solid var(--border);max-height:180px;overflow:auto;font-family:var(--vscode-editor-font-family,Consolas,monospace);font-size:11px;white-space:pre-wrap;color:#cbd5e1}

.assistant-msg{display:flex;flex-direction:column;gap:5px;line-height:1.55;word-break:break-word}
.assistant-msg.streaming{border-left:2px solid var(--accent);padding-left:9px}
.assistant-footer{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.05);font-size:10.5px;color:var(--muted)}
.md-h{margin:8px 0 4px;font-weight:700;color:#f9fafb;font-size:13px}
.md-p{margin:3px 0}
.md-ul{margin:4px 0 4px 16px;padding:0}
.md-ul li{margin:2px 0}
.inline-code{background:rgba(255,255,255,0.09);color:#7dd3fc;padding:1px 5px;border-radius:4px;font-family:var(--vscode-editor-font-family,Consolas,monospace);font-size:11.5px}
.stream-cursor{display:inline-block;margin-left:3px;color:var(--accent);font-weight:700;animation:blinkCursor .9s infinite}
.code-blk{margin:6px 0;border:1px solid var(--border);border-radius:8px;overflow:hidden;background:#0d0e12}
.code-hd{display:flex;justify-content:space-between;align-items:center;gap:4px;padding:4px 9px;background:#191b22;border-bottom:1px solid var(--border);font-size:11px;color:var(--muted)}
.code-blk pre{margin:0;padding:8px 10px;overflow-x:auto;font-family:var(--vscode-editor-font-family,Consolas,monospace);font-size:11.5px;line-height:1.42}

/* Live Animated Working Indicator (like Antigravity Thinking + Counting Timer!) */
.working-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:9px;background:rgba(56,189,248,0.06);border:1px solid rgba(56,189,248,0.22);margin-top:2px}
.working-left{display:flex;align-items:center;gap:8px;min-width:0}
.shimmer-txt{font-weight:600;font-size:12px;background:linear-gradient(90deg,#94a3b8 0%,#e2e8f0 45%,#38bdf8 55%,#94a3b8 100%);background-size:200% auto;-webkit-background-clip:text;background-clip:text;color:transparent;animation:textShimmer 2.1s linear infinite;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dots{display:inline-flex;gap:3px;align-items:center}
.dots span{width:4px;height:4px;border-radius:50%;background:var(--accent);animation:bounceDot 1.2s infinite ease-in-out}
.dots span:nth-child(2){animation-delay:.18s}
.dots span:nth-child(3){animation-delay:.36s}
.timer-pill{font-family:monospace;font-size:11px;color:var(--accent);font-weight:600;white-space:nowrap}
.progress-rail{height:2px;width:100%;overflow:hidden;background:rgba(255,255,255,0.05);position:relative}
.progress-runner{position:absolute;top:0;left:0;height:100%;width:35%;background:linear-gradient(90deg,transparent,var(--accent),var(--accent2),transparent);animation:barSlide 1.3s ease-in-out infinite}

/* Error Banner + Retry / Continue */
.error-card{border:1px solid rgba(248,113,113,.45);border-radius:9px;padding:8px 10px;background:rgba(127,29,29,.22);color:#fecaca;display:flex;flex-direction:column;gap:6px}

/* Sticky Files Changed & Approval Popup Dock (Above Composer) */
.dock-stack{display:flex;flex-direction:column;gap:6px;padding:0 10px 6px;background:var(--bg)}
.changes-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border:1px solid var(--border);border-radius:9px;background:var(--surface);font-size:11.5px}
.approval-popup{border:1px solid rgba(245,158,11,.75);border-radius:10px;padding:9px 10px;background:linear-gradient(180deg,rgba(45,32,12,.92),rgba(26,22,16,.96));box-shadow:0 6px 24px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:7px}
.approval-popup-title{font-weight:700;font-size:12px;color:#fcd34d;display:flex;justify-content:space-between;gap:6px;align-items:center}
.kbd-hint{font-size:10px;padding:1px 5px;border-radius:4px;background:rgba(255,255,255,.12);color:#e5e7eb;font-family:monospace}

/* Antigravity Bottom Composer Card */
.composer-wrap{padding:0 10px 10px;background:var(--bg)}
.composer-box{border:1px solid var(--borderStrong);border-radius:12px;background:var(--surface2);padding:8px 9px;display:flex;flex-direction:column;gap:6px}
.composer-box:focus-within{border-color:var(--accent)}
.composer-box textarea{width:100%;border:0;background:transparent;padding:2px 2px;min-height:48px;max-height:150px;resize:vertical;font-size:12.5px}
.composer-footer{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.compact-sel{font-size:11px;padding:2px 6px;border-radius:6px;background:rgba(255,255,255,0.04);border:1px solid var(--border);max-width:135px;text-overflow:ellipsis}
.img-prev{position:relative;display:inline-flex;border:1px solid var(--border);border-radius:7px;overflow:hidden}
.img-prev img{max-height:54px;max-width:100px;object-fit:cover}
.img-prev button{position:absolute;top:2px;right:2px;padding:0 5px;font-size:10px;background:#000b}
.thumb{max-width:100%;max-height:260px;border-radius:8px;border:1px solid var(--border);margin-top:4px}
.drawer{position:fixed;inset:0;background:rgba(0,0,0,.62);z-index:30;display:flex;align-items:center;justify-content:center;padding:12px}
.drawer-box{width:100%;max-width:420px;background:var(--surface);border:1px solid var(--borderStrong);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;max-height:86vh;overflow-y:auto}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
</style>
</head>
<body>
<div class="app">
  <div class="topbar">
    <div class="brand">
      <span id="statusDot" class="dot"></span>
      <span id="headerTitle" class="brand-title">Bebas AI Agent</span>
    </div>
    <button id="newTaskBtn" class="ghost sm" title="Mulai Tugas Baru">+ New</button>
    <button id="historyBtn" class="ghost sm" title="Riwayat Tugas">History</button>
    <button id="openPanelBtn" class="ghost sm" title="Buka di panel editor kanan">Tab Kanan</button>
    <button id="settingsBtn" class="ghost sm" title="Pengaturan Gateway">⚙</button>
  </div>

  <div id="liveBanner" class="progress-rail hidden"><div class="progress-runner"></div></div>

  <div id="planCard" class="plan-card hidden">
    <div class="plan-hd">
      <span>Task Progress</span>
      <span id="planCounter">0/0</span>
    </div>
    <div id="planSteps"></div>
  </div>

  <div id="timeline" class="timeline"></div>

  <div class="dock-stack">
    <div id="changesBar" class="changes-bar hidden">
      <span id="changesSummary">0 files changed</span>
      <button id="reviewChangesBtn" class="sm">Review</button>
    </div>

    <div id="approvalOverlay" class="approval-popup hidden">
      <div class="approval-popup-title">
        <span id="approvalTitle">Confirmation Required</span>
        <span class="kbd-hint">Enter = Confirm • Esc = Cancel</span>
      </div>
      <div id="approvalDesc" class="muted" style="font-size:11.5px;font-family:monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div>
      <div class="row">
        <button id="popConfirmBtn" class="sm confirm-btn">Confirm ↵</button>
        <button id="popAlwaysBtn" class="sm">Always Allow</button>
        <button id="popCancelBtn" class="sm danger">Cancel</button>
        <button id="popDiffBtn" class="sm hidden">View Diff</button>
      </div>
    </div>
  </div>

  <div class="composer-wrap">
    <div class="composer-box">
      <div id="imgPrevWrap" class="row hidden">
        <div class="img-prev">
          <img id="imgPrevEl" alt="Preview" />
          <button id="rmImgBtn" type="button">x</button>
        </div>
      </div>
      <textarea id="promptInput" placeholder="Ask anything, @Editor context, atau Ctrl+V screenshot..."></textarea>
      <div class="composer-footer">
        <button id="addContextBtn" class="ghost sm" title="Sisipkan file aktif & error">@Context</button>
        <button id="pickImgBtn" class="ghost sm" title="Lampirkan gambar/screenshot">+Img</button>
        <input id="imgInput" type="file" accept="image/*" class="hidden" />
        <select id="modeSelect" class="compact-sel" title="Pilih Mode Agen">
          <option value="codex">ChatGPT Codex</option>
          <option value="beli">Beli / Modul</option>
          <option value="auto">Auto Pintar</option>
          <option value="coding">Coding</option>
          <option value="bebas">Mode Bebas GPU</option>
          <option value="reasoning">Mikir 120B</option>
          <option value="web">Web / API</option>
          <option value="android">Android</option>
          <option value="security">OWASP Audit</option>
          <option value="browse">Browsing</option>
        </select>
        <select id="modelSelect" class="compact-sel" style="flex:1;max-width:none" title="Pilih Model atau GPU Colab"></select>
        <button id="refreshModelsBtn" class="ghost sm" title="Sync daftar model live">↻</button>
        <label class="muted row" style="font-size:11px;gap:3px;cursor:pointer" title="Auto-Run tanpa konfirmasi">
          <input id="autoRunToggle" type="checkbox" style="margin:0" /> Auto
        </label>
        <button id="continueBtn" class="sm hidden">Continue</button>
        <button id="stopBtn" class="sm danger hidden">Stop ■</button>
        <button id="sendBtn" class="primary sm">Submit ↑</button>
      </div>
    </div>
  </div>
</div>

<!-- SETTINGS MODAL -->
<div id="settingsModal" class="drawer hidden">
  <div class="drawer-box">
    <div class="row" style="justify-content:space-between">
      <strong>Gateway Connection (ai.falahw.my.id)</strong>
      <button id="closeSettingsBtn" class="sm">Close</button>
    </div>
    <label class="muted">Gateway URL</label>
    <input id="cfgUrl" placeholder="https://ai.falahw.my.id" />
    <label class="muted">API Key (sk-bebas-...)</label>
    <input id="cfgKey" type="password" placeholder="Leave blank to use ~/.bebas-ai.json" />
    <span id="cfgKeyHint" class="muted" style="font-size:11px"></span>
    <label class="row"><input id="cfgAutoWrites" type="checkbox" /> Auto-Confirm file writes/edits</label>
    <label class="row"><input id="cfgAutoCmds" type="checkbox" /> Auto-Confirm terminal commands</label>
    <div class="row" style="justify-content:flex-end;margin-top:6px">
      <button id="saveSettingsBtn" class="primary">Save Settings</button>
    </div>
  </div>
</div>

<!-- HISTORY MODAL -->
<div id="historyModal" class="drawer hidden">
  <div class="drawer-box">
    <div class="row" style="justify-content:space-between">
      <strong>Task History</strong>
      <button id="closeHistoryBtn" class="sm">Close</button>
    </div>
    <div id="historyList" style="display:flex;flex-direction:column;gap:6px"></div>
  </div>
</div>

<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
const $ = (id) => document.getElementById(id);

const uiState = {
  mode: "auto",
  model: "bebas/auto",
  running: false,
  statusText: "Ready",
  runStartedAt: 0,
  timerHandle: null,
  attachedImg: null,
  entries: [],
  plan: [],
  pendingApprovalId: null,
};

function getPendingApproval() {
  for (let i = uiState.entries.length - 1; i >= 0; i -= 1) {
    const e = uiState.entries[i];
    if (e.kind === "approval" && e.status === "pending") return e;
  }
  return null;
}

function syncApprovalOverlay() {
  const pend = getPendingApproval();
  uiState.pendingApprovalId = pend ? pend.id : null;
  const ov = $("approvalOverlay");
  if (!pend) {
    ov.classList.add("hidden");
    return;
  }
  ov.classList.remove("hidden");
  $("approvalTitle").textContent = "Confirmation: " + (pend.title || "Action");
  $("approvalDesc").textContent = pend.text || pend.filePath || "";
  $("popDiffBtn").classList.toggle("hidden", !pend.canOpenDiff);
  $("popDiffBtn").onclick = () => vscode.postMessage({ type: "openDiff", id: pend.id });
  $("popConfirmBtn").onclick = () => sendApproval(pend.id, "approve");
  $("popAlwaysBtn").onclick = () => sendApproval(pend.id, "approve_session");
  $("popCancelBtn").onclick = () => sendApproval(pend.id, "reject");
  setTimeout(() => {
    try { $("popConfirmBtn").focus(); } catch {}
  }, 30);
}

function syncChangesBar() {
  const byFile = new Map();
  let lastDiffId = null;
  for (const e of uiState.entries) {
    if (e.kind === "approval" && e.actionKind === "write" && e.status === "done" && e.filePath) {
      byFile.set(e.filePath, e.stats || { add: 0, del: 0 });
      lastDiffId = e.id;
    }
  }
  const bar = $("changesBar");
  if (byFile.size === 0) {
    bar.classList.add("hidden");
    return;
  }
  bar.classList.remove("hidden");
  let add = 0;
  let del = 0;
  for (const st of byFile.values()) {
    add += st.add || 0;
    del += st.del || 0;
  }
  const sum = $("changesSummary");
  sum.innerHTML = "";
  sum.appendChild(document.createTextNode(byFile.size + (byFile.size === 1 ? " file changed " : " files changed ")));
  const sAdd = document.createElement("span");
  sAdd.className = "stat-add";
  sAdd.textContent = "+" + add + " ";
  const sDel = document.createElement("span");
  sDel.className = "stat-del";
  sDel.textContent = "-" + del;
  sum.append(sAdd, sDel);
  $("reviewChangesBtn").onclick = () => {
    if (lastDiffId) vscode.postMessage({ type: "openDiff", id: lastDiffId });
  };
}

function sendApproval(id, decision) {
  uiState.pendingApprovalId = null;
  $("approvalOverlay").classList.add("hidden");
  vscode.postMessage({ type: "approval", id, decision });
}

function renderPlan() {
  const card = $("planCard");
  const box = $("planSteps");
  if (!uiState.plan || uiState.plan.length === 0) {
    card.classList.add("hidden");
    return;
  }
  card.classList.remove("hidden");
  box.innerHTML = "";
  let doneCount = 0;
  for (const s of uiState.plan) {
    if (s.status === "done") doneCount += 1;
    const row = document.createElement("div");
    row.className = "plan-step";
    const ic = document.createElement("span");
    ic.className = "st-icon";
    if (s.status === "in_progress" && uiState.running) {
      const sp = document.createElement("span");
      sp.className = "st-spin";
      ic.appendChild(sp);
    } else if (s.status === "done") {
      ic.classList.add("st-done");
      ic.textContent = "✓";
    } else if (s.status === "failed") {
      ic.classList.add("st-failed");
      ic.textContent = "✕";
    } else if (s.status === "in_progress") {
      ic.classList.add("st-pending");
      ic.textContent = "•";
    } else {
      ic.classList.add("st-pending");
      ic.textContent = "○";
    }
    const tx = document.createElement("span");
    tx.textContent = s.title;
    row.append(ic, tx);
    box.appendChild(row);
  }
  $("planCounter").textContent = doneCount + "/" + uiState.plan.length;
}

function renderDiffElement(diffText) {
  const box = document.createElement("div");
  box.className = "diff-box";
  const lines = String(diffText || "").split("\\n");
  for (const ln of lines) {
    const span = document.createElement("span");
    if (ln.startsWith("+") && !ln.startsWith("+++")) span.className = "d-add";
    else if (ln.startsWith("-") && !ln.startsWith("---")) span.className = "d-del";
    else span.className = "d-ctx";
    span.textContent = ln;
    box.appendChild(span);
  }
  return box;
}

function appendInlineFormatted(el, text) {
  const tokenRe = new RegExp("(\\\\[[^\\\\]]+\\\\]\\\\([^)]+\\\\)|\`[^\`]+\`|\\\\*\\\\*[^*]+\\\\*\\\\*|https?://[^\\\\s<>()]+)", "g");
  const fileCodeRe = new RegExp("^[a-zA-Z0-9_./-]+\\\\.[a-zA-Z0-9]{1,8}(?:#L\\\\d+(?:-L?\\\\d+)?|:\\\\d+)?$", "i");
  let last = 0;
  let m;
  while ((m = tokenRe.exec(text)) !== null) {
    if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
    const tok = m[0];
    if (tok.startsWith("[") && tok.includes("](") && tok.endsWith(")")) {
      const sep = tok.indexOf("](");
      const label = tok.slice(1, sep);
      const href = tok.slice(sep + 2, -1).trim();
      if (href.startsWith("http://") || href.startsWith("https://")) {
        const a = document.createElement("a");
        a.href = href;
        a.textContent = label;
        a.onclick = (ev) => {
          ev.preventDefault();
          vscode.postMessage({ type: "openExternalUrl", url: href });
        };
        el.appendChild(a);
      } else {
        const lnk = document.createElement("span");
        lnk.className = "file-link";
        lnk.textContent = label;
        lnk.title = "Buka " + href;
        lnk.onclick = () => vscode.postMessage({ type: "openFile", filePath: href });
        el.appendChild(lnk);
      }
    } else if (tok.startsWith("\`") && tok.endsWith("\`")) {
      const inner = tok.slice(1, -1);
      const code = document.createElement("code");
      code.className = "inline-code";
      code.textContent = inner;
      if (fileCodeRe.test(inner) && !inner.startsWith("http")) {
        code.classList.add("file-link");
        code.title = "Klik untuk buka " + inner;
        code.onclick = () => vscode.postMessage({ type: "openFile", filePath: inner });
      }
      el.appendChild(code);
    } else if (tok.startsWith("**") && tok.endsWith("**")) {
      const strong = document.createElement("strong");
      strong.textContent = tok.slice(2, -2);
      el.appendChild(strong);
    } else if (tok.startsWith("http://") || tok.startsWith("https://")) {
      const a = document.createElement("a");
      a.href = tok;
      a.textContent = tok;
      a.onclick = (ev) => {
        ev.preventDefault();
        vscode.postMessage({ type: "openExternalUrl", url: tok });
      };
      el.appendChild(a);
    } else {
      el.appendChild(document.createTextNode(tok));
    }
    last = m.index + tok.length;
  }
  if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
}

function appendFormattedProse(container, text) {
  const lines = String(text || "").split("\\n");
  let ul = null;
  const flushUl = () => { if (ul) { container.appendChild(ul); ul = null; } };
  const hRe = new RegExp("^#{1,4}\\\\s+(.+)$");
  const liRe = new RegExp("^\\\\s*(?:[-*]|\\\\d+\\\\.)\\\\s+(.+)$");
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) { flushUl(); continue; }
    const hMatch = line.match(hRe);
    if (hMatch) {
      flushUl();
      const h = document.createElement("div");
      h.className = "md-h";
      appendInlineFormatted(h, hMatch[1]);
      container.appendChild(h);
      continue;
    }
    const liMatch = line.match(liRe);
    if (liMatch) {
      if (!ul) { ul = document.createElement("ul"); ul.className = "md-ul"; }
      const li = document.createElement("li");
      appendInlineFormatted(li, liMatch[1]);
      ul.appendChild(li);
      continue;
    }
    flushUl();
    const p = document.createElement("div");
    p.className = "md-p";
    appendInlineFormatted(p, line);
    container.appendChild(p);
  }
  flushUl();
}

function renderProseAndCode(container, rawText, isStreaming) {
  const fenceRe = new RegExp("(\`\`\`[\\\\s\\\\S]*?\`\`\`)", "g");
  const parts = String(rawText || "").split(fenceRe);
  for (const part of parts) {
    if (part.startsWith("\`\`\`") && part.endsWith("\`\`\`")) {
      const inner = part.slice(3, -3);
      const nl = inner.indexOf("\\n");
      const lang = nl > -1 ? inner.slice(0, nl).trim() || "code" : "code";
      const code = nl > -1 ? inner.slice(nl + 1) : inner;

      const blk = document.createElement("div");
      blk.className = "code-blk";
      const hd = document.createElement("div");
      hd.className = "code-hd";
      const lbl = document.createElement("span");
      lbl.textContent = lang;
      const btns = document.createElement("div");
      btns.className = "row";
      const copyBtn = document.createElement("button");
      copyBtn.className = "sm";
      copyBtn.textContent = "Copy";
      copyBtn.onclick = () => navigator.clipboard?.writeText(code);
      const insBtn = document.createElement("button");
      insBtn.className = "sm";
      insBtn.textContent = "Insert";
      insBtn.onclick = () => vscode.postMessage({ type: "insertCode", code });
      btns.append(copyBtn, insBtn);
      hd.append(lbl, btns);

      const pre = document.createElement("pre");
      pre.textContent = code;
      blk.append(hd, pre);
      container.appendChild(blk);
    } else if (part) {
      appendFormattedProse(container, part);
    }
  }
  if (isStreaming) {
    const cur = document.createElement("span");
    cur.className = "stream-cursor";
    cur.textContent = "▋";
    const lastChild = container.lastElementChild;
    if (lastChild && lastChild.classList.contains("md-p")) lastChild.appendChild(cur);
    else container.appendChild(cur);
  }
}

function detectExtBadge(titleOrPath) {
  const m = String(titleOrPath || "").match(/\\.([a-z0-9]{1,6})(?:\\s|$)/i);
  return m ? m[1].toUpperCase() : "FILE";
}

function buildEntryElement(entry) {
  const wrap = document.createElement("div");
  wrap.id = "ent-" + entry.id;

  if (entry.kind === "user") {
    wrap.className = "user-bubble";
    wrap.textContent = entry.text;
    if (entry.imageUrl) {
      const im = document.createElement("img");
      im.src = entry.imageUrl;
      im.className = "thumb";
      wrap.appendChild(im);
    }
    return wrap;
  }

  if (entry.kind === "thinking") {
    wrap.className = "step-row";
    const det = document.createElement("details");
    det.className = "thought-box";
    const sum = document.createElement("summary");
    sum.textContent = "💭 " + (entry.title || "Thought");
    const pre = document.createElement("pre");
    pre.textContent = entry.text || "";
    det.append(sum, pre);
    if (entry.imageUrl) {
      const im = document.createElement("img");
      im.src = entry.imageUrl;
      im.className = "thumb";
      det.appendChild(im);
      det.open = true;
    }
    wrap.appendChild(det);
    return wrap;
  }

  if (entry.kind === "tool") {
    wrap.className = "step-row";
    const det = document.createElement("details");
    det.className = "thought-box";
    if (entry.status === "running" || entry.status === "failed") det.open = true;
    const sum = document.createElement("summary");
    const stIcon = document.createElement("span");
    stIcon.textContent = entry.status === "running" ? "⏳" : entry.status === "failed" ? "✕" : "✓";
    stIcon.className = entry.status === "failed" ? "st-failed" : entry.status === "done" ? "st-done" : "";
    sum.appendChild(stIcon);

    if (entry.url) {
      const badge = document.createElement("span");
      badge.className = "lang-badge";
      badge.textContent = "WEB";
      const lnk = document.createElement("a");
      lnk.href = entry.url;
      lnk.textContent = entry.title || entry.url;
      lnk.onclick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        vscode.postMessage({ type: "openExternalUrl", url: entry.url });
      };
      sum.append(badge, lnk);
    } else if (entry.filePath) {
      const badge = document.createElement("span");
      badge.className = "lang-badge";
      badge.textContent = detectExtBadge(entry.filePath);
      const lnk = document.createElement("span");
      lnk.className = "file-link";
      lnk.textContent = entry.title || entry.filePath;
      lnk.onclick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        vscode.postMessage({ type: "openFile", filePath: entry.filePath });
      };
      sum.append(badge, lnk);
    } else {
      sum.appendChild(document.createTextNode(" " + (entry.title || "Tool")));
    }

    const pre = document.createElement("pre");
    pre.textContent = entry.text || "";
    det.append(sum, pre);
    if (entry.imageUrl) {
      const im = document.createElement("img");
      im.src = entry.imageUrl;
      im.className = "thumb";
      det.appendChild(im);
      det.open = true;
    }
    wrap.appendChild(det);
    return wrap;
  }

  if (entry.kind === "approval") {
    const st = entry.status || "pending";
    wrap.className = "action-card " + st;

    const hd = document.createElement("div");
    hd.className = "action-hd";
    const left = document.createElement("div");
    left.className = "row";
    if (entry.filePath) {
      const b = document.createElement("span");
      b.className = "lang-badge";
      b.textContent = detectExtBadge(entry.filePath);
      const fn = document.createElement("span");
      fn.className = "file-link";
      fn.textContent = entry.title || entry.filePath;
      fn.onclick = () => vscode.postMessage({ type: "openFile", filePath: entry.filePath });
      left.append(b, fn);
      if (entry.stats) {
        const sA = document.createElement("span");
        sA.className = "stat-add";
        sA.textContent = "+" + entry.stats.add;
        const sD = document.createElement("span");
        sD.className = "stat-del";
        sD.textContent = "-" + entry.stats.del;
        left.append(sA, sD);
      }
    } else {
      const b = document.createElement("span");
      b.className = "lang-badge";
      b.textContent = "TERM";
      const t = document.createElement("strong");
      t.textContent = entry.title || "Run Command";
      left.append(b, t);
    }

    const pill = document.createElement("span");
    const stText = {
      pending: "Confirm Needed",
      approved: "Confirmed",
      running: "Running...",
      done: entry.meta ? "Succeeded (" + entry.meta + ")" : "Succeeded ✓",
      failed: entry.meta ? "Failed (" + entry.meta + ")" : "Failed ✕",
      rejected: "Canceled",
      reverted: "Reverted ↩",
    };
    pill.className = "status-pill pill-" + st;
    pill.textContent = stText[st] || st;
    hd.append(left, pill);
    wrap.appendChild(hd);

    if (entry.actionKind === "command") {
      const cmdBox = document.createElement("div");
      cmdBox.className = "term-cmd";
      cmdBox.textContent = "$ " + (entry.text || "");
      wrap.appendChild(cmdBox);
      if (entry.diff) {
        const outPre = document.createElement("pre");
        outPre.className = "term-out";
        outPre.textContent = entry.diff;
        wrap.appendChild(outPre);
      }
    } else if (entry.diff) {
      wrap.appendChild(renderDiffElement(entry.diff));
    }

    const actRow = document.createElement("div");
    actRow.className = "card-actions";
    if (st === "pending") {
      const okBtn = document.createElement("button");
      okBtn.className = "sm confirm-btn";
      okBtn.textContent = "Confirm ↵";
      okBtn.onclick = () => sendApproval(entry.id, "approve");

      const alwBtn = document.createElement("button");
      alwBtn.className = "sm";
      alwBtn.textContent = "Always Allow";
      alwBtn.onclick = () => sendApproval(entry.id, "approve_session");

      const canBtn = document.createElement("button");
      canBtn.className = "sm danger";
      canBtn.textContent = "Cancel";
      canBtn.onclick = () => sendApproval(entry.id, "reject");

      actRow.append(okBtn, alwBtn, canBtn);
    }
    if (entry.canOpenDiff) {
      const dfBtn = document.createElement("button");
      dfBtn.className = "sm";
      dfBtn.textContent = "View Diff";
      dfBtn.onclick = () => vscode.postMessage({ type: "openDiff", id: entry.id });
      actRow.appendChild(dfBtn);
    }
    if (entry.canRevert && st === "done") {
      const rvBtn = document.createElement("button");
      rvBtn.className = "sm";
      rvBtn.textContent = "Undo";
      rvBtn.onclick = () => vscode.postMessage({ type: "revertChange", id: entry.id });
      actRow.appendChild(rvBtn);
    }
    if (actRow.children.length > 0) wrap.appendChild(actRow);
    return wrap;
  }

  if (entry.kind === "image") {
    wrap.className = "action-card done";
    const hd = document.createElement("div");
    hd.className = "action-hd";
    hd.textContent = "FLUX Image • " + (entry.meta || "");
    const bd = document.createElement("div");
    bd.style.padding = "8px 10px";
    const cap = document.createElement("div");
    cap.textContent = entry.text || "";
    const im = document.createElement("img");
    im.src = entry.imageUrl;
    im.className = "thumb";
    bd.append(cap, im);
    wrap.append(hd, bd);
    return wrap;
  }

  if (entry.kind === "error") {
    wrap.className = "error-card";
    const msg = document.createElement("div");
    msg.textContent = entry.text;
    wrap.appendChild(msg);
    if (/4006|429|502|limit|allocat/i.test(entry.text || "")) {
      const tip = document.createElement("div");
      tip.className = "muted";
      tip.style.fontSize = "11px";
      tip.textContent = uiState.mode === "bebas"
        ? "Kuota harian Cloudflare/GPU sedang penuh atau node Colab offline. Klik Switch Auto Pintar / Retry (failover Gemini aktif)."
        : "Kuota cloud sementara penuh/limit. Coba Retry, Switch Coding Auto, hidupkan GPU Colab T4, atau tambah key Groq/Cerebras/OpenRouter di ai.falahw.my.id.";
      wrap.appendChild(tip);
    }
    const row = document.createElement("div");
    row.className = "row";
    const retryBtn = document.createElement("button");
    retryBtn.className = "sm";
    retryBtn.textContent = "Retry";
    retryBtn.onclick = () => vscode.postMessage({ type: "retryTurn" });
    const switchBtn = document.createElement("button");
    switchBtn.className = "sm";
    const inBebasMode = uiState.mode === "bebas" || uiState.model === "bebas/uncensored";
    switchBtn.textContent = inBebasMode ? "Switch Auto Pintar" : "Switch Coding Auto";
    switchBtn.onclick = () => {
      const nextMode = inBebasMode ? "auto" : "coding";
      const nextModel = inBebasMode ? "bebas/auto" : "bebas/coding-auto";
      $("modeSelect").value = nextMode;
      uiState.mode = nextMode;
      uiState.model = nextModel;
      $("modelSelect").value = nextModel;
      vscode.postMessage({ type: "setModeModel", mode: nextMode, model: nextModel });
      vscode.postMessage({ type: "retryTurn" });
    };
    const contBtn = document.createElement("button");
    contBtn.className = "sm primary";
    contBtn.textContent = "Continue";
    contBtn.onclick = () => vscode.postMessage({ type: "continueTurn" });
    row.append(retryBtn, switchBtn, contBtn);
    wrap.appendChild(row);
    return wrap;
  }

  // assistant message
  const isStreaming = entry.status === "running";
  wrap.className = "assistant-msg" + (isStreaming ? " streaming" : "");
  const body = document.createElement("div");
  renderProseAndCode(body, entry.text, isStreaming);
  wrap.appendChild(body);

  if (!isStreaming) {
    const foot = document.createElement("div");
    foot.className = "assistant-footer";
    const left = document.createElement("span");
    const dur = entry.durationMs ? " • " + (entry.durationMs / 1000).toFixed(1) + "s" : "";
    if (entry.outcome === "stopped") {
      left.textContent = "■ Stopped" + dur;
    } else {
      left.innerHTML = "";
      const okTag = document.createElement("span");
      okTag.className = "st-done";
      okTag.textContent = "✓ Succeeded";
      left.append(okTag, document.createTextNode(dur + " " + (entry.meta || "")));
    }
    foot.appendChild(left);
    if (entry.outcome === "stopped") {
      const cBtn = document.createElement("button");
      cBtn.className = "sm";
      cBtn.textContent = "Continue";
      cBtn.onclick = () => vscode.postMessage({ type: "continueTurn" });
      foot.appendChild(cBtn);
    }
    wrap.appendChild(foot);
  }
  return wrap;
}

function buildWorkingRow() {
  const row = document.createElement("div");
  row.id = "workingIndicator";
  row.className = "working-row";

  const left = document.createElement("div");
  left.className = "working-left";
  const dots = document.createElement("div");
  dots.className = "dots";
  dots.innerHTML = "<span></span><span></span><span></span>";
  const txt = document.createElement("span");
  txt.id = "workingText";
  txt.className = "shimmer-txt";
  txt.textContent = uiState.statusText || "Thinking...";
  left.append(dots, txt);

  const timer = document.createElement("span");
  timer.id = "workingTimer";
  timer.className = "timer-pill";
  const sec = uiState.runStartedAt ? ((Date.now() - uiState.runStartedAt) / 1000).toFixed(0) : "0";
  timer.textContent = sec + "s";

  row.append(left, timer);
  return row;
}

function renderTimeline() {
  const box = $("timeline");
  box.innerHTML = "";
  if (uiState.entries.length === 0 && !uiState.running) {
    const w = document.createElement("div");
    w.className = "welcome-box";
    w.innerHTML = "";
    const hd = document.createElement("div");
    hd.className = "welcome-hd";
    hd.textContent = "Bebas AI Agent (Gateway ai.falahw.my.id)";
    const sub = document.createElement("div");
    sub.className = "muted";
    sub.textContent = "Live workspace coding, inline diffs, terminal verification, Enter-to-Confirm, Gemini failover & 7 model Colab GPU unlimited.";
    const grid = document.createElement("div");
    grid.className = "starter-grid";
    const starters = [
      { label: "📁 Inspect workspace structure & summarize", prompt: "Lihat struktur folder project ini dengan list_dir dan jelaskan arsitekturnya secara singkat." },
      { label: "🛠 Check & fix active file errors (Problems)", prompt: "Jalankan get_diagnostics untuk melihat error aktif lalu baca dan perbaiki masalahnya." },
      { label: "🔓 Use Mode Bebas GPU (huihui_ai/qwen2.5-abliterate)", prompt: "Siapkan checklist dan cek kondisi file di workspace sekarang.", mode: "bebas" },
    ];
    for (const s of starters) {
      const b = document.createElement("button");
      b.className = "starter-btn sm";
      b.textContent = s.label;
      b.onclick = () => {
        if (s.mode) {
          $("modeSelect").value = s.mode;
          uiState.mode = s.mode;
          uiState.model = "bebas/uncensored";
          $("modelSelect").value = "bebas/uncensored";
        }
        $("promptInput").value = s.prompt;
        sendPrompt();
      };
      grid.appendChild(b);
    }
    w.append(hd, sub, grid);
    box.appendChild(w);
  } else {
    for (const ent of uiState.entries) {
      box.appendChild(buildEntryElement(ent));
    }
    if (uiState.running) {
      box.appendChild(buildWorkingRow());
    }
  }
  syncApprovalOverlay();
  syncChangesBar();
  box.scrollTop = box.scrollHeight;
}

function setRunningUi(running, statusText) {
  const wasRunning = uiState.running;
  uiState.running = running;
  uiState.statusText = statusText || (running ? "Thinking..." : "Ready");

  const dot = $("statusDot");
  dot.classList.toggle("busy", running);
  dot.classList.toggle("err", !running && uiState.statusText === "Failed");
  $("sendBtn").disabled = running;
  $("stopBtn").classList.toggle("hidden", !running);
  $("liveBanner").classList.toggle("hidden", !running);
  $("continueBtn").classList.toggle("hidden", running || !(uiState.statusText === "Stopped" || uiState.statusText === "Failed" || uiState.statusText.startsWith("Paused")));

  if (!running) {
    renderPlan();
  }

  if (running) {
    if (!wasRunning) {
      uiState.runStartedAt = Date.now();
      clearInterval(uiState.timerHandle);
      uiState.timerHandle = setInterval(() => {
        if (!uiState.running) return;
        const sec = Math.floor((Date.now() - uiState.runStartedAt) / 1000);
        const tEl = $("workingTimer");
        if (tEl) tEl.textContent = sec + "s";
      }, 300);
      renderTimeline();
    } else {
      const wTxt = $("workingText");
      if (wTxt) wTxt.textContent = uiState.statusText;
      else renderTimeline();
    }
  } else {
    clearInterval(uiState.timerHandle);
    uiState.timerHandle = null;
    const oldW = $("workingIndicator");
    if (oldW) oldW.remove();
  }
}

function attachImageFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const reader = new FileReader();
  reader.onload = () => {
    const im = new Image();
    im.onload = () => {
      const maxDim = 1200;
      const ratio = Math.min(1, maxDim / Math.max(im.width, im.height));
      const cv = document.createElement("canvas");
      cv.width = Math.round(im.width * ratio);
      cv.height = Math.round(im.height * ratio);
      cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
      const dataUrl = cv.toDataURL("image/jpeg", 0.85);
      uiState.attachedImg = dataUrl;
      $("imgPrevEl").src = dataUrl;
      $("imgPrevWrap").classList.remove("hidden");
    };
    im.src = String(reader.result);
  };
  reader.readAsDataURL(file);
}

function ensureModelOption(sel, modelId) {
  if (!modelId) return;
  const exists = Array.from(sel.options).some((o) => o.value === modelId);
  if (!exists) {
    const opt = document.createElement("option");
    opt.value = modelId;
    opt.textContent = modelId.startsWith("custom/") ? "[GPU] " + modelId.replace("custom/", "") : modelId;
    sel.appendChild(opt);
  }
  sel.value = modelId;
}

$("modeSelect").onchange = () => {
  const mode = $("modeSelect").value;
  uiState.mode = mode;
  const routeMap = {
    codex: "codex/chatgpt",
    beli: "beli/modul",
    auto: "bebas/auto",
    coding: "bebas/coding-auto",
    bebas: "bebas/uncensored",
    reasoning: "bebas/deepseek",
    web: "bebas/web-debug",
    android: "bebas/android-debug",
    security: "bebas/security-audit",
    browse: "bebas/browse",
  };
  if (routeMap[mode]) {
    uiState.model = routeMap[mode];
    ensureModelOption($("modelSelect"), routeMap[mode]);
  }
  vscode.postMessage({ type: "setModeModel", mode: uiState.mode, model: uiState.model });
};

$("modelSelect").onchange = () => {
  uiState.model = $("modelSelect").value;
  vscode.postMessage({ type: "setModeModel", mode: uiState.mode, model: uiState.model });
};

$("autoRunToggle").onchange = () => {
  const v = $("autoRunToggle").checked;
  vscode.postMessage({ type: "setAutoRun", enabled: v });
};

$("refreshModelsBtn").onclick = () => vscode.postMessage({ type: "refreshModels" });
$("newTaskBtn").onclick = () => vscode.postMessage({ type: "newTask" });
$("openPanelBtn").onclick = () => vscode.postMessage({ type: "openAsPanel" });
$("continueBtn").onclick = () => vscode.postMessage({ type: "continueTurn" });
$("addContextBtn").onclick = () => vscode.postMessage({ type: "requestEditorContext" });
$("pickImgBtn").onclick = () => $("imgInput").click();
$("imgInput").onchange = (e) => { if (e.target.files?.[0]) attachImageFile(e.target.files[0]); };
$("rmImgBtn").onclick = () => { uiState.attachedImg = null; $("imgPrevWrap").classList.add("hidden"); };

document.addEventListener("paste", (e) => {
  const items = e.clipboardData?.items || [];
  for (const it of items) {
    if (it.type.startsWith("image/")) {
      const f = it.getAsFile();
      if (f) attachImageFile(f);
    }
  }
});

// Enter-to-Confirm & Esc-to-Cancel when an approval popup is pending!
document.addEventListener("keydown", (e) => {
  if (!uiState.pendingApprovalId) return;
  if (!$("settingsModal").classList.contains("hidden") || !$("historyModal").classList.contains("hidden")) return;
  const active = document.activeElement;
  if (active && active.id === "promptInput" && $("promptInput").value.trim().length > 0) return;

  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendApproval(uiState.pendingApprovalId, "approve");
  } else if (e.key === "Enter" && e.shiftKey) {
    e.preventDefault();
    sendApproval(uiState.pendingApprovalId, "approve_session");
  } else if (e.key === "Escape") {
    e.preventDefault();
    sendApproval(uiState.pendingApprovalId, "reject");
  }
});

function sendPrompt() {
  const text = $("promptInput").value.trim();
  const img = uiState.attachedImg;
  if ((!text && !img) || uiState.running) return;
  $("promptInput").value = "";
  uiState.attachedImg = null;
  $("imgPrevWrap").classList.add("hidden");
  if (text) $("headerTitle").textContent = text.slice(0, 34);
  vscode.postMessage({
    type: "runPrompt",
    prompt: text,
    image: img,
    mode: uiState.mode,
    model: uiState.model,
  });
}

$("sendBtn").onclick = sendPrompt;
$("stopBtn").onclick = () => vscode.postMessage({ type: "stopAgent" });
$("promptInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendPrompt();
  }
});

$("settingsBtn").onclick = () => {
  vscode.postMessage({ type: "openSettingsModal" });
  $("settingsModal").classList.remove("hidden");
};
$("closeSettingsBtn").onclick = () => $("settingsModal").classList.add("hidden");
$("saveSettingsBtn").onclick = () => {
  vscode.postMessage({
    type: "saveSettings",
    baseUrl: $("cfgUrl").value.trim(),
    apiKey: $("cfgKey").value.trim(),
    autoApproveWrites: $("cfgAutoWrites").checked,
    autoApproveCommands: $("cfgAutoCmds").checked,
  });
  $("settingsModal").classList.add("hidden");
};

$("historyBtn").onclick = () => {
  vscode.postMessage({ type: "listHistory" });
  $("historyModal").classList.remove("hidden");
};
$("closeHistoryBtn").onclick = () => $("historyModal").classList.add("hidden");

window.addEventListener("message", (event) => {
  const msg = event.data;
  if (!msg || !msg.type) return;

  if (msg.type === "init") {
    uiState.mode = msg.config.mode || "auto";
    $("modeSelect").value = uiState.mode;
    uiState.model = msg.config.model || "bebas/auto";
    $("autoRunToggle").checked = Boolean(msg.config.autoApproveWrites && msg.config.autoApproveCommands);
    $("cfgUrl").value = msg.config.baseUrl || "https://ai.falahw.my.id";
    $("cfgKeyHint").textContent = msg.config.hasApiKey
      ? "API key active from: " + msg.config.keySource
      : "No API key configured — paste sk-bebas-... from ai.falahw.my.id";
    $("cfgAutoWrites").checked = Boolean(msg.config.autoApproveWrites);
    $("cfgAutoCmds").checked = Boolean(msg.config.autoApproveCommands);
    uiState.entries = msg.timeline || [];
    uiState.plan = msg.plan || [];
    const firstUser = uiState.entries.find((x) => x.kind === "user");
    $("headerTitle").textContent = firstUser ? firstUser.text.slice(0, 34) : "Bebas AI Agent";
    renderPlan();
    if (typeof msg.running === "boolean") {
      const lastEnt = uiState.entries[uiState.entries.length - 1];
      const lastFailed = Boolean(lastEnt && (lastEnt.kind === "error" || lastEnt.outcome === "failed"));
      setRunningUi(msg.running, msg.running ? "Running..." : (lastFailed ? "Failed" : "Ready"));
    }
    renderTimeline();
  } else if (msg.type === "models") {
    const sel = $("modelSelect");
    const prev = uiState.model || sel.value;
    sel.innerHTML = "";
    for (const m of msg.models || []) {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent =
        m.owned_by === "custom"
          ? "[GPU] " + m.id.replace("custom/", "")
          : m.owned_by === "codex-cli"
            ? "[ChatGPT] " + m.id
            : m.id;
      sel.appendChild(opt);
    }
    if (prev) {
      ensureModelOption(sel, prev);
    }
  } else if (msg.type === "status") {
    setRunningUi(msg.running, msg.text);
  } else if (msg.type === "plan") {
    uiState.plan = msg.steps || [];
    renderPlan();
  } else if (msg.type === "entry") {
    uiState.entries.push(msg.entry);
    const box = $("timeline");
    if (uiState.entries.length === 1) box.innerHTML = "";
    const wInd = $("workingIndicator");
    const el = buildEntryElement(msg.entry);
    if (wInd && wInd.parentNode === box) box.insertBefore(el, wInd);
    else box.appendChild(el);
    syncApprovalOverlay();
    syncChangesBar();
    box.scrollTop = box.scrollHeight;
  } else if (msg.type === "entryUpdate") {
    const idx = uiState.entries.findIndex((x) => x.id === msg.id);
    if (idx >= 0) {
      Object.assign(uiState.entries[idx], msg.patch);
      const oldEl = $("ent-" + msg.id);
      if (oldEl) oldEl.replaceWith(buildEntryElement(uiState.entries[idx]));
      syncApprovalOverlay();
      syncChangesBar();
      const box = $("timeline");
      box.scrollTop = box.scrollHeight;
    }
  } else if (msg.type === "insertPromptContext") {
    const inp = $("promptInput");
    inp.value = (inp.value ? inp.value + "\\n\\n" : "") + msg.text;
    inp.focus();
  } else if (msg.type === "historyList") {
    const list = $("historyList");
    list.innerHTML = "";
    const items = msg.items || [];
    if (items.length === 0) {
      const em = document.createElement("div");
      em.className = "muted";
      em.textContent = "No task history yet.";
      list.appendChild(em);
      return;
    }
    for (const it of items) {
      const row = document.createElement("div");
      row.className = "row";
      const btn = document.createElement("button");
      btn.className = "sm";
      btn.style.flex = "1";
      btn.style.textAlign = "left";
      btn.textContent = it.title + " (" + it.mode + ")";
      btn.onclick = () => {
        vscode.postMessage({ type: "loadHistory", id: it.id });
        $("historyModal").classList.add("hidden");
      };
      const del = document.createElement("button");
      del.className = "sm danger";
      del.textContent = "x";
      del.onclick = () => vscode.postMessage({ type: "deleteHistory", id: it.id });
      row.append(btn, del);
      list.appendChild(row);
    }
  }
});

vscode.postMessage({ type: "ready" });
</script>
</body>
</html>`;
}
