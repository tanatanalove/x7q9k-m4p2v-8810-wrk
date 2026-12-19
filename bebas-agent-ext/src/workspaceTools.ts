import { execFile, spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "out",
  ".cloudflare",
  ".wrangler",
  ".next",
  "__pycache__",
  "build",
]);

export function resolveSafePath(workspaceRoot: string, relPath = "."): string {
  const root = path.resolve(workspaceRoot);
  const cleanRel = (relPath || ".").trim() || ".";
  const resolved = path.resolve(root, cleanRel);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error(`Akses ditolak: path '${relPath}' keluar dari root workspace.`);
  }
  return resolved;
}

export function listDirTree(workspaceRoot: string, relPath = ".", maxDepth = 2): string {
  const target = resolveSafePath(workspaceRoot, relPath);
  if (!fs.existsSync(target)) throw new Error(`Folder tidak ditemukan: ${relPath}`);
  const stat = fs.statSync(target);
  if (!stat.isDirectory()) throw new Error(`Bukan direktori: ${relPath}`);

  const lines: string[] = [];
  const limit = Math.min(3, Math.max(1, Math.round(maxDepth)));

  const walk = (dir: string, depth: number, prefix: string) => {
    if (lines.length >= 200) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const ent of entries) {
      if (lines.length >= 200) {
        lines.push(`${prefix}... (dipotong pada 200 item)`);
        return;
      }
      if (ent.isDirectory() && IGNORED_DIRS.has(ent.name)) continue;
      if (ent.isDirectory()) {
        lines.push(`${prefix}${ent.name}/`);
        if (depth < limit) {
          walk(path.join(dir, ent.name), depth + 1, `${prefix}  `);
        }
      } else {
        const size = fs.statSync(path.join(dir, ent.name)).size;
        lines.push(`${prefix}${ent.name} (${size} B)`);
      }
    }
  };

  walk(target, 1, "");
  return lines.length > 0 ? lines.join("\n") : "(folder kosong)";
}

export function searchFilesInWorkspace(
  workspaceRoot: string,
  query: string,
  opts: { relPath?: string; isRegex?: boolean; maxMatches?: number } = {},
): string {
  if (!query.trim()) throw new Error("query pencarian wajib diisi.");
  const startDir = resolveSafePath(workspaceRoot, opts.relPath || ".");
  const maxMatches = opts.maxMatches ?? 60;
  const matcher = opts.isRegex ? new RegExp(query, "i") : null;
  const lowQuery = query.toLowerCase();
  const hits: string[] = [];

  const scanFile = (absPath: string) => {
    if (hits.length >= maxMatches) return;
    const st = fs.statSync(absPath);
    if (st.size > 512_000) return;
    const buf = fs.readFileSync(absPath);
    if (buf.includes(0)) return; // Skip binary files
    const lines = buf.toString("utf8").split(/\r?\n/);
    const rel = path.relative(workspaceRoot, absPath).replace(/\\/g, "/");
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const matched = matcher ? matcher.test(line) : line.toLowerCase().includes(lowQuery);
      if (matched) {
        hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 180)}`);
        if (hits.length >= maxMatches) return;
      }
    }
  };

  const walk = (dir: string) => {
    if (hits.length >= maxMatches) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (hits.length >= maxMatches) return;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (!IGNORED_DIRS.has(ent.name)) walk(full);
      } else if (ent.isFile()) {
        scanFile(full);
      }
    }
  };

  if (fs.statSync(startDir).isFile()) scanFile(startDir);
  else walk(startDir);

  return hits.length > 0 ? hits.join("\n") : `Tidak ditemukan kecocokan untuk '${query}'.`;
}

export function readFileSlice(
  workspaceRoot: string,
  relPath: string,
  startLine = 1,
  endLine?: number,
): string {
  const full = resolveSafePath(workspaceRoot, relPath);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    throw new Error(`File tidak ditemukan: ${relPath}`);
  }
  const raw = fs.readFileSync(full, "utf8");
  const allLines = raw.split(/\r?\n/);
  const s = Math.max(1, Math.round(startLine || 1));
  const e = Math.min(allLines.length, Math.max(s, Math.round(endLine ?? s + 199)));
  const limitedEnd = Math.min(e, s + 299);

  const numbered: string[] = [];
  for (let i = s; i <= limitedEnd; i += 1) {
    numbered.push(`${i}: ${allLines[i - 1]}`);
  }
  const rel = path.relative(workspaceRoot, full).replace(/\\/g, "/");
  return `File: ${rel} (baris ${s}-${limitedEnd} dari ${allLines.length})\n${numbered.join("\n")}`;
}

export function createUnifiedDiff(relPath: string, beforeText: string, afterText: string): string {
  const beforeLines = beforeText.replace(/\r\n/g, "\n").split("\n");
  const afterLines = afterText.replace(/\r\n/g, "\n").split("\n");

  let firstDiff = 0;
  while (
    firstDiff < beforeLines.length &&
    firstDiff < afterLines.length &&
    beforeLines[firstDiff] === afterLines[firstDiff]
  ) {
    firstDiff += 1;
  }

  let endBefore = beforeLines.length - 1;
  let endAfter = afterLines.length - 1;
  while (
    endBefore >= firstDiff &&
    endAfter >= firstDiff &&
    beforeLines[endBefore] === afterLines[endAfter]
  ) {
    endBefore -= 1;
    endAfter -= 1;
  }

  if (firstDiff >= beforeLines.length && firstDiff >= afterLines.length) {
    return `(tidak ada perubahan pada ${relPath})`;
  }

  const ctxStart = Math.max(0, firstDiff - 2);
  const ctxEndBefore = Math.min(beforeLines.length - 1, endBefore + 2);
  const ctxEndAfter = Math.min(afterLines.length - 1, endAfter + 2);

  const out: string[] = [`--- ${relPath}`, `+++ ${relPath}`];
  out.push(`@@ -${ctxStart + 1},${ctxEndBefore - ctxStart + 1} +${ctxStart + 1},${ctxEndAfter - ctxStart + 1} @@`);
  for (let i = ctxStart; i < firstDiff; i += 1) out.push(` ${beforeLines[i]}`);
  for (let i = firstDiff; i <= endBefore; i += 1) out.push(`-${beforeLines[i]}`);
  for (let i = firstDiff; i <= endAfter; i += 1) out.push(`+${afterLines[i]}`);
  for (let i = endBefore + 1; i <= ctxEndBefore; i += 1) out.push(` ${beforeLines[i]}`);
  return out.slice(0, 120).join("\n");
}

export function previewWriteFile(
  workspaceRoot: string,
  relPath: string,
  content: string,
): { absPath: string; relPath: string; existed: boolean; before: string; after: string; diff: string } {
  const full = resolveSafePath(workspaceRoot, relPath);
  const existed = fs.existsSync(full) && fs.statSync(full).isFile();
  const before = existed ? fs.readFileSync(full, "utf8") : "";
  const cleanRel = path.relative(workspaceRoot, full).replace(/\\/g, "/");
  return {
    absPath: full,
    relPath: cleanRel,
    existed,
    before,
    after: content,
    diff: createUnifiedDiff(cleanRel, before, content),
  };
}

export function applyWriteFile(absPath: string, content: string): void {
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, content, "utf8");
}

export function previewEditFile(
  workspaceRoot: string,
  relPath: string,
  target: string,
  replacement: string,
  replaceAll = false,
): { absPath: string; relPath: string; before: string; after: string; diff: string; occurrences: number } {
  const full = resolveSafePath(workspaceRoot, relPath);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    throw new Error(`File tidak ditemukan: ${relPath}`);
  }
  if (!target) throw new Error("Parameter 'target' tidak boleh kosong.");
  const before = fs.readFileSync(full, "utf8");
  const normalizedBefore = before.replace(/\r\n/g, "\n");
  const normalizedTarget = target.replace(/\r\n/g, "\n");
  const normalizedRepl = replacement.replace(/\r\n/g, "\n");

  const parts = normalizedBefore.split(normalizedTarget);
  const occurrences = parts.length - 1;
  if (occurrences === 0) {
    throw new Error(`Target tidak ditemukan di ${relPath}. Baca ulang file dulu agar teks target persis.`);
  }
  if (occurrences > 1 && !replaceAll) {
    throw new Error(
      `Target muncul ${occurrences} kali di ${relPath}. Sertakan lebih banyak baris sekitar atau set replace_all: true.`,
    );
  }

  let after = replaceAll
    ? parts.join(normalizedRepl)
    : normalizedBefore.slice(0, normalizedBefore.indexOf(normalizedTarget)) +
      normalizedRepl +
      normalizedBefore.slice(normalizedBefore.indexOf(normalizedTarget) + normalizedTarget.length);

  if (before.includes("\r\n")) {
    after = after.replace(/\n/g, "\r\n");
  }
  const cleanRel = path.relative(workspaceRoot, full).replace(/\\/g, "/");
  return {
    absPath: full,
    relPath: cleanRel,
    before,
    after,
    diff: createUnifiedDiff(cleanRel, before, after),
    occurrences: replaceAll ? occurrences : 1,
  };
}

function buildEnrichedEnv(workspaceRoot: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (process.platform !== "win32") return env;
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === "path") || "PATH";
  const current = String(env[pathKey] || "");
  const existingSet = new Set(
    current
      .split(";")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  const localApp = env.LOCALAPPDATA || "";
  const appData = env.APPDATA || "";
  const extraCandidates = [
    "C:\\Program Files\\nodejs",
    appData ? path.join(appData, "npm") : "",
    "C:\\Program Files\\Git\\cmd",
    localApp ? path.join(localApp, "Programs", "Ollama") : "",
    localApp ? path.join(localApp, "Android", "Sdk", "platform-tools") : "",
    path.join(workspaceRoot, "platform-tools"),
  ].filter((dir) => dir && !existingSet.has(dir.toLowerCase()) && fs.existsSync(dir));
  if (extraCandidates.length > 0) {
    env[pathKey] = [...extraCandidates, current].filter(Boolean).join(";");
  }
  return env;
}

export function runCommandSafe(
  workspaceRoot: string,
  command: string,
  opts: {
    relCwd?: string;
    timeoutSec?: number;
    signal?: AbortSignal;
    onChunk?: (text: string) => void;
  } = {},
): Promise<{ exitCode: number | null; output: string; timedOut: boolean }> {
  const cwd = resolveSafePath(workspaceRoot, opts.relCwd || ".");
  const timeoutMs = Math.min(180, Math.max(5, Math.round(opts.timeoutSec || 45))) * 1000;

  return new Promise((resolve) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      windowsHide: true,
      env: buildEnrichedEnv(workspaceRoot),
    });

    let combined = "";
    let timedOut = false;
    let settled = false;
    const append = (chunk: Buffer | string) => {
      const s = chunk.toString();
      combined += s;
      if (combined.length > 24_000) {
        combined = combined.slice(-24_000);
      }
      opts.onChunk?.(s);
    };

    const killTree = () => {
      try {
        if (process.platform === "win32" && child.pid) {
          execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {});
        } else {
          child.kill("SIGTERM");
        }
      } catch {
        // Ignore kill error
      }
    };

    const finish = (code: number | null, fallbackMsg?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      resolve({
        exitCode: code,
        output: combined.trim() || fallbackMsg || `(selesai tanpa output, exit code ${code})`,
        timedOut,
      });
    };

    child.stdout?.on("data", append);
    child.stderr?.on("data", append);

    const timer = setTimeout(() => {
      timedOut = true;
      killTree();
      setTimeout(() => finish(124, `(timeout setelah ${Math.round(timeoutMs / 1000)} detik; proses dihentikan)`), 1500);
    }, timeoutMs);

    const onAbort = () => {
      killTree();
      setTimeout(() => finish(130, "(dihentikan oleh user)"), 1500);
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    child.on("close", (code) => {
      finish(code);
    });

    child.on("error", (err) => {
      finish(1, `Gagal menjalankan perintah: ${err.message}`);
    });
  });
}

function isBlockedWebHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h) return true;
  if (h === "0.0.0.0" || h === "::1" || h.endsWith(".internal") || h.endsWith(".local")) {
    return true;
  }
  const ip4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ip4) {
    const [, a, b] = ip4.map(Number);
    if (a === 10 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
      return true;
    }
  }
  return false;
}

function cleanWebHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchWebUrlSafe(
  rawUrl: string,
  maxChars = 5000,
  fetchImpl: typeof fetch = fetch,
): Promise<{ url: string; status: number; title: string; links: string[]; excerpt: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`URL tidak valid: ${rawUrl}`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Hanya URL http:// atau https:// yang didukung.");
  }
  if (isBlockedWebHost(parsed.hostname)) {
    throw new Error(`Host internal diblokir: ${parsed.hostname}`);
  }
  const ctrl = new AbortController();
  const tm = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const resp = await fetchImpl(parsed.toString(), {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; BebasAgent-IDE/1.3)",
        Accept: "text/html,application/json,text/plain",
      },
      signal: ctrl.signal,
    });
    const body = await resp.text();
    const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? cleanWebHtml(titleMatch[1]).slice(0, 120) : parsed.hostname;
    const links: string[] = [];
    for (const m of body.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["']/gi)) {
      const link = m[1];
      if (!links.includes(link)) links.push(link);
      if (links.length >= 10) break;
    }
    const clean = cleanWebHtml(body.slice(0, 120_000)).slice(0, Math.min(12_000, Math.max(500, maxChars)));
    return { url: resp.url || parsed.toString(), status: resp.status, title, links, excerpt: clean };
  } finally {
    clearTimeout(tm);
  }
}

function findHeadlessBrowserExecutable(): string | null {
  const candidates =
    process.platform === "win32"
      ? [
          "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
          "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
          "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
          "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
        ]
      : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge"];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export async function captureBrowserScreenshot(
  rawTarget: string,
  workspaceRoot: string,
  opts: {
    width?: number;
    height?: number;
    fetchImpl?: typeof fetch;
    browserRunner?: (exe: string, args: string[]) => Promise<void>;
  } = {},
): Promise<{
  url: string;
  title: string;
  excerpt: string;
  imageDataUrl: string;
  byteLength: number;
  browser: string;
}> {
  const cleanTarget = rawTarget.trim();
  if (!cleanTarget) throw new Error("URL atau path HTML wajib diisi.");

  let targetUrl = cleanTarget;
  let localFilePath: string | null = null;
  if (/^https?:\/\//i.test(cleanTarget)) {
    const parsed = new URL(cleanTarget);
    if (isBlockedWebHost(parsed.hostname)) {
      throw new Error(`Host internal diblokir: ${parsed.hostname}`);
    }
    targetUrl = parsed.toString();
  } else {
    const rel = cleanTarget.replace(/^file:\/\//i, "");
    const abs = resolveSafePath(workspaceRoot, rel);
    if (!fs.existsSync(abs)) {
      throw new Error(`File HTML tidak ditemukan di workspace: ${rel}`);
    }
    localFilePath = abs;
    targetUrl = pathToFileURL(abs).href;
  }

  const exe = findHeadlessBrowserExecutable();
  if (!exe && !opts.browserRunner) {
    throw new Error("Chrome atau Edge headless tidak ditemukan di komputer ini.");
  }

  const width = Math.min(1920, Math.max(360, Math.round(opts.width || 1280)));
  const height = Math.min(2000, Math.max(480, Math.round(opts.height || 820)));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-shot-"));
  const pngPath = path.join(tmpDir, "shot.png");
  const profileDir = path.join(tmpDir, "profile");

  try {
    const cliArgs = [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      `--user-data-dir=${profileDir}`,
      `--window-size=${width},${height}`,
      "--virtual-time-budget=3500",
      `--screenshot=${pngPath}`,
      targetUrl,
    ];
    if (opts.browserRunner) {
      await opts.browserRunner(exe || "chrome", cliArgs);
    } else if (exe) {
      await new Promise<void>((resolve, reject) => {
        execFile(exe, cliArgs, { timeout: 22_000, windowsHide: true }, (err, _stdout, stderr) => {
          if (err && !fs.existsSync(pngPath)) {
            reject(new Error(`Gagal mengambil screenshot browser: ${stderr || err.message}`));
            return;
          }
          resolve();
        });
      });
    }

    if (!fs.existsSync(pngPath)) {
      throw new Error("Browser selesai tanpa menghasilkan file screenshot PNG.");
    }
    const buf = fs.readFileSync(pngPath);
    if (buf.length < 100) {
      throw new Error("File screenshot kosong.");
    }

    let title = targetUrl;
    let excerpt = "";
    if (localFilePath) {
      const rawHtml = fs.readFileSync(localFilePath, "utf8");
      const m = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      title = m ? cleanWebHtml(m[1]).slice(0, 120) : path.basename(localFilePath);
      excerpt = cleanWebHtml(rawHtml.slice(0, 60_000)).slice(0, 1800);
    } else {
      try {
        const fetched = await fetchWebUrlSafe(targetUrl, 1800, opts.fetchImpl);
        title = fetched.title || targetUrl;
        excerpt = fetched.excerpt;
      } catch {
        // Ignore text-fetch warning when screenshot succeeded
      }
    }

    return {
      url: targetUrl,
      title,
      excerpt,
      imageDataUrl: `data:image/png;base64,${buf.toString("base64")}`,
      byteLength: buf.length,
      browser: exe ? path.basename(exe) : "headless",
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export interface CodexCliResult {
  text: string;
  events: string[];
  exitCode: number | null;
}

export function runCodexCliTurn(
  workspaceRoot: string,
  prompt: string,
  opts: {
    resume?: boolean;
    writable?: boolean;
    signal?: AbortSignal;
    onProgress?: (statusText: string, liveText?: string) => void;
  } = {},
): Promise<CodexCliResult> {
  const env = buildEnrichedEnv(workspaceRoot);
  const codexBin = process.platform === "win32" ? "codex.cmd" : "codex";
  const args = opts.resume
    ? [
        "exec",
        "resume",
        "--last",
        "--json",
        "--skip-git-repo-check",
        "-c",
        'approvals_reviewer="auto_review"',
        "-",
      ]
    : [
        "exec",
        "--json",
        "--skip-git-repo-check",
        "--trust",
        "--color",
        "never",
        "-C",
        workspaceRoot,
        ...(opts.writable
          ? ["--approve-for-me"]
          : ["-s", "read-only", "-c", 'approvals_reviewer="auto_review"']),
        "-",
      ];

  return new Promise((resolve, reject) => {
    const child = spawn(codexBin, args, {
      cwd: workspaceRoot,
      env,
      shell: process.platform === "win32",
      windowsHide: true,
    });

    let stdoutBuf = "";
    let stderrText = "";
    let lastAgentText = "";
    const events: string[] = [];
    let settled = false;

    const killTree = () => {
      try {
        if (process.platform === "win32" && child.pid) {
          execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {});
        } else {
          child.kill("SIGTERM");
        }
      } catch {
        // Ignore kill error
      }
    };

    const onAbort = () => {
      killTree();
      if (!settled) {
        settled = true;
        reject(new Error("Canceled by user"));
      }
    };
    if (opts.signal) {
      if (opts.signal.aborted) {
        onAbort();
        return;
      }
      opts.signal.addEventListener("abort", onAbort, { once: true });
    }

    const handleJsonLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const ev = JSON.parse(trimmed) as Record<string, unknown>;
        const evType = String(ev.type || "");
        const item = ev.item as Record<string, unknown> | undefined;
        if (evType === "item.completed" && item) {
          const itemType = String(item.type || "");
          if (itemType === "agent_message" && typeof item.text === "string" && item.text.trim()) {
            lastAgentText = item.text.trim();
            opts.onProgress?.("Codex menulis jawaban...", lastAgentText);
          } else if (itemType === "command_execution" && typeof item.command === "string") {
            const cmdLabel = `Command: ${item.command.slice(0, 80)}`;
            events.push(cmdLabel);
            opts.onProgress?.(`Codex: ${cmdLabel}`, lastAgentText || undefined);
          } else if (itemType === "file_change") {
            events.push("File diubah oleh Codex");
            opts.onProgress?.("Codex mengubah file...", lastAgentText || undefined);
          }
        } else if (evType === "item.updated" && item && typeof item.text === "string") {
          if (String(item.type || "") === "agent_message" && item.text.trim()) {
            lastAgentText = item.text.trim();
            opts.onProgress?.("Streaming (ChatGPT Codex)...", lastAgentText);
          }
        } else if (evType === "error" && typeof ev.message === "string") {
          stderrText += `\n${ev.message}`;
        }
      } catch {
        // Ignore non-JSON lines
      }
    };

    child.stdout?.on("data", (chunk: Buffer | string) => {
      stdoutBuf += chunk.toString();
      let nl = stdoutBuf.indexOf("\n");
      while (nl >= 0) {
        const ln = stdoutBuf.slice(0, nl);
        stdoutBuf = stdoutBuf.slice(nl + 1);
        handleJsonLine(ln);
        nl = stdoutBuf.indexOf("\n");
      }
    });

    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderrText += chunk.toString();
      if (stderrText.length > 8000) stderrText = stderrText.slice(-8000);
    });

    child.on("error", (err) => {
      opts.signal?.removeEventListener("abort", onAbort);
      if (settled) return;
      settled = true;
      reject(
        new Error(
          `Codex CLI tidak ditemukan (${err.message}). Pastikan '@openai/codex' terpasang dengan 'npm install -g @openai/codex'.`,
        ),
      );
    });

    child.on("close", (code) => {
      opts.signal?.removeEventListener("abort", onAbort);
      if (stdoutBuf.trim()) handleJsonLine(stdoutBuf);
      if (settled) return;
      settled = true;
      const errClean = stderrText.trim();
      if (
        code !== 0 &&
        /not logged in|login|unauthorized|401|auth/i.test(errClean)
      ) {
        reject(
          new Error(
            "ChatGPT Codex CLI belum login. Jalankan 'codex.cmd login' di terminal (pilih Sign in with ChatGPT), lalu klik Retry.",
          ),
        );
        return;
      }
      if (code !== 0 && !lastAgentText) {
        reject(new Error(`Codex CLI keluar dengan kode ${code}: ${errClean.slice(0, 400) || "tanpa output"}`));
        return;
      }
      resolve({
        text: lastAgentText || errClean.slice(0, 1200) || "(Codex selesai tanpa teks balasan)",
        events,
        exitCode: code,
      });
    });

    try {
      child.stdin?.end(prompt);
    } catch {
      // Ignore stdin close errors
    }
  });
}
