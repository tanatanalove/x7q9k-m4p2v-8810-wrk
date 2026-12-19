import * as crypto from "node:crypto";
import type { AgentMode, GatewayConfig } from "./config";
import {
  AGENT_TOOLS,
  callChatCompletion,
  callGenerateImage,
  type ChatContentPart,
  type GatewayChatMessage,
  type ParsedToolCall,
} from "./gatewayClient";
import {
  applyWriteFile,
  captureBrowserScreenshot,
  fetchWebUrlSafe,
  listDirTree,
  previewEditFile,
  previewWriteFile,
  readFileSlice,
  runCommandSafe,
  searchFilesInWorkspace,
} from "./workspaceTools";

export interface PlanStep {
  title: string;
  status: "pending" | "in_progress" | "done" | "failed";
}

export interface EditorContextInfo {
  activeFile?: string;
  selectionText?: string;
  selectionRange?: string;
  diagnosticsText?: string;
}

export interface TimelineEntry {
  id: string;
  kind:
    | "user"
    | "thinking"
    | "tool"
    | "approval"
    | "assistant"
    | "image"
    | "error";
  title?: string;
  text: string;
  diff?: string;
  filePath?: string;
  imageUrl?: string;
  meta?: string;
  status?: "running" | "done" | "failed" | "pending" | "approved" | "rejected" | "reverted";
  actionKind?: "write" | "command";
  actionType?: "read" | "list" | "search" | "fetch" | "edit" | "write" | "command" | "image" | "thought";
  url?: string;
  canOpenDiff?: boolean;
  canRevert?: boolean;
  durationMs?: number;
  outcome?: "success" | "failed" | "stopped" | "truncated";
  stats?: { add: number; del: number };
}

function isPoisonedEmptyReplyMessage(m: GatewayChatMessage): boolean {
  return (
    m.role === "assistant" &&
    (!m.tool_calls || m.tool_calls.length === 0) &&
    typeof m.content === "string" &&
    m.content.trim() === "(Tidak ada balasan teks)"
  );
}

export function sanitizeRestoredPlan(plan: PlanStep[]): PlanStep[] {
  if (!Array.isArray(plan)) return [];
  return plan
    .filter((s) => s && typeof s.title === "string" && s.title.trim() && s.title.trim() !== "Langkah")
    .map((s) => ({
      title: s.title.trim(),
      status: s.status === "in_progress" ? ("pending" as const) : s.status,
    }));
}

export function normalizePlanSteps(rawSteps: unknown[]): PlanStep[] {
  const out: PlanStep[] = [];
  for (const item of rawSteps) {
    if (out.length >= 12) break;
    if (typeof item === "string") {
      const title = item.trim();
      if (title && title.toLowerCase() !== "langkah") {
        out.push({ title, status: "pending" });
      }
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const rawTitle =
      s.title ?? s.step ?? s.label ?? s.task ?? s.name ?? s.description ?? s.content ?? "";
    const title = String(rawTitle || "").trim();
    if (!title || /^langkah\s*\d*$/i.test(title)) continue;
    const rawStatus = String(s.status || "pending").toLowerCase().trim();
    const status: PlanStep["status"] =
      rawStatus === "done" || rawStatus === "completed" || rawStatus === "complete"
        ? "done"
        : rawStatus === "in_progress" || rawStatus === "active" || rawStatus === "running"
          ? "in_progress"
          : rawStatus === "failed" || rawStatus === "error"
            ? "failed"
            : "pending";
    out.push({ title, status });
  }
  return out;
}

export function sanitizeRestoredTimeline(timeline: TimelineEntry[]): TimelineEntry[] {
  if (!Array.isArray(timeline)) return [];
  return timeline.map((entry) => {
    if (entry.kind === "approval" && entry.status === "pending") {
      return { ...entry, status: "rejected" as const };
    }
    if (entry.status === "running") {
      return {
        ...entry,
        status: "done" as const,
        outcome: entry.outcome || ("stopped" as const),
      };
    }
    return { ...entry };
  });
}

export function compactTaskForPersistence(
  timeline: TimelineEntry[],
  conversation: GatewayChatMessage[],
): { timeline: TimelineEntry[]; conversation: GatewayChatMessage[] } {
  const slicedTl = Array.isArray(timeline) ? timeline.slice(-100) : [];
  let keptImages = 0;
  const compactTl: TimelineEntry[] = new Array(slicedTl.length);
  for (let i = slicedTl.length - 1; i >= 0; i -= 1) {
    const item = slicedTl[i];
    if (item.imageUrl) {
      if (keptImages < 2) {
        keptImages += 1;
        compactTl[i] = item;
      } else {
        const { imageUrl: _dropped, ...rest } = item;
        compactTl[i] = { ...rest, text: `${rest.text}\n[Gambar lama diringkas]`.trim() };
      }
    } else {
      compactTl[i] = item;
    }
  }

  const slicedConv = Array.isArray(conversation) ? conversation.slice(-40) : [];
  let keptConvImg = false;
  const compactConv: GatewayChatMessage[] = new Array(slicedConv.length);
  for (let i = slicedConv.length - 1; i >= 0; i -= 1) {
    const msg = slicedConv[i];
    if (Array.isArray(msg.content) && msg.content.some((p) => p.type === "image_url")) {
      if (!keptConvImg) {
        keptConvImg = true;
        compactConv[i] = msg;
      } else {
        const texts = msg.content.filter((p) => p.type === "text" && p.text).map((p) => p.text).join("\n");
        compactConv[i] = { ...msg, content: `${texts}\n[Screenshot tersimpan]`.trim() };
      }
    } else {
      compactConv[i] = msg;
    }
  }

  return { timeline: compactTl, conversation: compactConv };
}

export function compressOldToolOutputs(
  messages: GatewayChatMessage[],
  keepRecentTools = 6,
): GatewayChatMessage[] {
  const toolIndices: number[] = [];
  for (let i = 0; i < messages.length; i += 1) {
    if (messages[i]?.role === "tool") toolIndices.push(i);
  }
  const keepSet = new Set(toolIndices.slice(-keepRecentTools));
  return messages.map((m, idx) => {
    if (m.role !== "tool" || keepSet.has(idx) || typeof m.content !== "string") return m;
    if (m.content.length <= 650) return m;
    const head = m.content.slice(0, 260).trimEnd();
    const tail = m.content.slice(-220).trimStart();
    const omitted = m.content.length - head.length - tail.length;
    return {
      ...m,
      content: `${head}\n... [dipadatkan ${omitted} karakter agar hemat token] ...\n${tail}`,
    };
  });
}

function formatCommandOutputForModel(output: string, maxChars = 5500): string {
  if (output.length <= maxChars) return output;
  const head = output.slice(0, 1400).trimEnd();
  const tail = output.slice(-3800).trimStart();
  const omitted = output.length - head.length - tail.length;
  return `${head}\n\n... [${omitted} karakter tengah dipotong agar error akhir tetap terbaca penuh] ...\n\n${tail}`;
}

function countDiffStats(diffText: string): { add: number; del: number } {
  let add = 0;
  let del = 0;
  for (const ln of diffText.split(/\r?\n/)) {
    if (ln.startsWith("+") && !ln.startsWith("+++")) add += 1;
    else if (ln.startsWith("-") && !ln.startsWith("---")) del += 1;
  }
  return { add, del };
}

export type ApprovalDecision = "approve" | "approve_session" | "reject";

export interface AgentCallbacks {
  getConfig: () => GatewayConfig;
  getDiagnostics: (relPath?: string) => Promise<string>;
  getEditorContext: () => Promise<EditorContextInfo>;
  requestApproval: (
    entry: TimelineEntry,
    diffPreviewPayload?: { absPath: string; relPath: string; before: string; after: string },
  ) => Promise<ApprovalDecision>;
  onFileWritten?: (
    entryId: string,
    payload: { absPath: string; relPath: string; before: string; after: string; existed: boolean },
  ) => void;
  onStatus: (running: boolean, statusText: string) => void;
  onPlan: (steps: PlanStep[]) => void;
  onEntry: (entry: TimelineEntry) => void;
  onEntryUpdate: (id: string, patch: Partial<TimelineEntry>) => void;
  fetchImpl?: typeof fetch;
}

export class AgentRunner {
  private workspaceRoot: string;
  private readonly callbacks: AgentCallbacks;
  private conversation: GatewayChatMessage[] = [];
  private timeline: TimelineEntry[] = [];
  private plan: PlanStep[] = [];
  private running = false;
  private abortController: AbortController | null = null;
  private sessionApproveWrites = false;
  private sessionApproveCommands = false;
  private pendingVisionShots: { url: string; title: string; imageDataUrl: string }[] = [];
  private failedCmdCounts = new Map<string, number>();

  constructor(workspaceRoot: string, callbacks: AgentCallbacks) {
    this.workspaceRoot = workspaceRoot;
    this.callbacks = callbacks;
  }

  public setWorkspaceRoot(workspaceRoot: string): void {
    if (workspaceRoot) this.workspaceRoot = workspaceRoot;
  }

  public getState(): {
    running: boolean;
    plan: PlanStep[];
    timeline: TimelineEntry[];
    conversation: GatewayChatMessage[];
  } {
    return {
      running: this.running,
      plan: [...this.plan],
      timeline: [...this.timeline],
      conversation: [...this.conversation],
    };
  }

  public restoreState(saved: {
    plan?: PlanStep[];
    timeline?: TimelineEntry[];
    conversation?: GatewayChatMessage[];
  }): void {
    if (this.running) return;
    this.plan = Array.isArray(saved.plan) ? sanitizeRestoredPlan(saved.plan) : [];
    this.timeline = Array.isArray(saved.timeline) ? sanitizeRestoredTimeline(saved.timeline) : [];
    this.conversation = Array.isArray(saved.conversation)
      ? saved.conversation.filter((m) => !isPoisonedEmptyReplyMessage(m))
      : [];
    this.callbacks.onPlan(this.plan);
  }

  public reset(): void {
    this.stop();
    this.conversation = [];
    this.timeline = [];
    this.plan = [];
    this.sessionApproveWrites = false;
    this.sessionApproveCommands = false;
    this.callbacks.onPlan([]);
    this.callbacks.onStatus(false, "Siap");
  }

  public stop(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.running = false;
    this.callbacks.onStatus(false, "Dihentikan");
  }

  private settlePlanOnTurnEnd(kind: "success" | "failed" | "stopped"): void {
    if (this.plan.length === 0) return;
    let changed = false;
    this.plan = this.plan.map((step) => {
      if (step.status !== "in_progress") return step;
      changed = true;
      if (kind === "failed") return { ...step, status: "failed" as const };
      if (kind === "stopped") return { ...step, status: "pending" as const };
      return { ...step, status: "done" as const };
    });
    if (changed) {
      this.callbacks.onPlan([...this.plan]);
    }
  }

  private pushEntry(entry: TimelineEntry): TimelineEntry {
    this.timeline.push(entry);
    this.callbacks.onEntry(entry);
    return entry;
  }

  private updateEntry(id: string, patch: Partial<TimelineEntry>): void {
    const target = this.timeline.find((x) => x.id === id);
    if (target) Object.assign(target, patch);
    this.callbacks.onEntryUpdate(id, patch);
  }

  private buildSystemPrompt(mode: AgentMode, ctx: EditorContextInfo, cfg?: GatewayConfig): string {
    const isTinyLocal = Boolean(
      cfg &&
        /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(cfg.baseUrl) &&
        /:(0\.5|1\.5)b\b/i.test(cfg.model),
    );
    if (isTinyLocal) {
      const tinyParts = [
        `Kamu adalah Bebas Coding Agent lokal di Windows. Workspace: ${this.workspaceRoot}`,
        "Tools: read_file(path), edit_file(path,target,replacement), write_file(path,content), list_dir(path), search_files(query), run_command(command,cwd,timeout_sec), browser_screenshot(url).",
        'Untuk memanggil tool, tulis JSON persis: <tool_call>{"name":"run_command","arguments":{"command":"...","cwd":"..."}}</tool_call>. Jangan mengulang perintah yang gagal tanpa edit file dulu.',
      ];
      if (ctx.activeFile) tinyParts.push(`File aktif: ${ctx.activeFile}`);
      return tinyParts.join("\n");
    }

    const modeNote: Record<AgentMode, string> = {
      beli: "Mode Beli/Modul (Claude MiraiAPI 10M): hemat token & bekerja presisi! Langsung ke inti, baca hanya baris yang perlu, segera berhenti dan laporkan begitu build/install/verifikasi sudah sukses (jangan muter cek ulang yang tidak perlu).",
      auto: "Gunakan tool secara otonom sesuai kebutuhan tugas (baca/cari kode sebelum edit, cek error, lalu verifikasi dengan command test).",
      coding: "Fokus implementasi & debugging bersih di workspace.",
      android: "Fokus Android (Kotlin, Java, Compose, Gradle, Logcat).",
      web: "Fokus Web Full-Stack (TypeScript, .mjs/.ts, HTML/CSS responsif modern, API).",
      security: "Fokus audit keamanan defensif OWASP & patch aman terotorisasi pada workspace.",
      browse: "Gabungkan info browsing web live jika dibutuhkan dengan analisa workspace.",
      reasoning: "Analisa arsitektur & akar masalah langkah demi langkah secara mendalam.",
      bebas: "Mode Bebas Open-Weight: jawab lugas, teknis, langsung ke solusi tanpa ceramah.",
    };

    const parts = [
      "Kamu adalah Bebas Coding Agent yang berjalan LANGSUNG di dalam Antigravity IDE / VS Code pada komputer Windows user, terhubung ke gateway https://ai.falahw.my.id.",
      `Workspace Root: ${this.workspaceRoot}`,
      modeNote[mode] || modeNote.auto,
      "Aturan kerja agen profesional otonom (gaya Antigravity):",
      "1. DIAGNOSA DULU, DILARANG MENEBAK: Sebelum menjelaskan atau mengubah proyek (asik-web, android, adb-melolo-adblock, bebas-ai, dll.), WAJIB baca file config/kode utamanya (`package.json`, `build.gradle`, `gradlew.bat`, `cloudflare.config.ts`) dengan `read_file` atau `search_files`.",
      "2. RENCANA TERSTRUKTUR: Panggil `update_plan` di awal tugas multi-langkah dan perbarui status langkah (`pending` -> `in_progress` -> `done`) secara berkala.",
      "3. AKSES TOOL PENUH: Kamu punya akses penuh ke `run_command`, `read_file`, `search_files`, `write_file`, `edit_file`, `get_diagnostics`, `web_fetch`, `web_search`, dan `browser_screenshot`. Kamu BISA mengecek & menjalankan Git/GitHub, Cloudflare, ADB, Gradle, Python, Node. Jangan pernah berkata 'tidak bisa akses terminal/GitHub/Cloudflare'. Jangan cetak nilai token rahasia di chat.",
      "4. ANTI-LOOP & AKAR MASALAH (WAJIB): Jika `run_command` gagal (exit code != 0) atau TIMEOUT, DILARANG mengulang perintah yang sama persis! Wajib baca error di bagian akhir output, periksa file/script penyebabnya dengan `read_file`, perbaiki akar masalahnya dengan `edit_file`/`write_file`, baru jalankan ulang.",
      "5. ATURAN WINDOWS & BUILD CERDAS: Cek dulu tool/SDK yang sudah terpasang di PC sebelum membuat script downloader sendiri. Di file `.gradle` (Groovy/Kotlin), komentar WAJIB `//` (BUKAN `#`). Jangan menjalankan perintah interaktif yang menunggu input keyboard. Hindari membaca file ribuan baris penuh jika `search_files` + `read_file` per rentang baris sudah cukup.",
      "6. VERIFIKASI NYATA & LINK KLIKABEL: WAJIB benar-benar memanggil `edit_file`/`write_file` dan verifikasi hasilnya (`run_command` build/test `exit code 0`, `get_diagnostics`, atau `browser_screenshot` untuk UI web) sebelum menyatakan selesai. Tampilkan file yang diubah sebagai link markdown `[nama_file](path/ke/file)` dan URL lengkap (`https://...`). Jangan membungkus jawaban biasa menjadi ZIP.",
      "Jika model tidak mendukung native function-calling JSON API, tulis tool call dalam format persis: <tool_call>{\"name\":\"nama_tool\",\"arguments\":{...}}</tool_call>",
    ];

    if (ctx.activeFile) {
      parts.push(`File aktif di editor: ${ctx.activeFile}`);
    }
    if (ctx.selectionText) {
      parts.push(`Potongan kode terpilih (${ctx.selectionRange || "seleksi"}):\n\`\`\`\n${ctx.selectionText.slice(0, 4000)}\n\`\`\``);
    }
    if (ctx.diagnosticsText) {
      parts.push(`Ringkasan error editor (Problems):\n${ctx.diagnosticsText.slice(0, 2000)}`);
    }
    return parts.join("\n\n");
  }

  public async runTurn(userPrompt: string, imageDataUrl?: string): Promise<void> {
    if (this.running) {
      throw new Error("Agen masih menjalankan tugas. Klik Stop dulu jika ingin membatalkan.");
    }
    const cleanPrompt = userPrompt.trim();
    if (!cleanPrompt && !imageDataUrl) return;

    this.running = true;
    const ctrl = new AbortController();
    this.abortController = ctrl;

    const entryId = `usr_${crypto.randomUUID().slice(0, 8)}`;
    this.pushEntry({
      id: entryId,
      kind: "user",
      text: cleanPrompt || "Tolong analisa screenshot / gambar ini.",
      imageUrl: imageDataUrl,
    });

    const userContent: string | ChatContentPart[] = imageDataUrl
      ? [
          { type: "text", text: cleanPrompt || "Tolong analisa screenshot error ini pada workspace." },
          { type: "image_url", image_url: { url: imageDataUrl } },
        ]
      : cleanPrompt;
    this.conversation.push({ role: "user", content: userContent });

    const cfg = this.callbacks.getConfig();
    const editorCtx = await this.callbacks.getEditorContext();
    const systemMsg: GatewayChatMessage = {
      role: "system",
      content: this.buildSystemPrompt(cfg.mode, editorCtx, cfg),
    };
    const turnStart = Date.now();
    let activeDraftId: string | null = null;
    this.pendingVisionShots = [];
    this.failedCmdCounts.clear();

    try {
      const MAX_STEPS = cfg.mode === "beli" ? 15 : 25;
      for (let step = 0; step < MAX_STEPS; step += 1) {
        if (ctrl.signal.aborted) break;

        const latestCfg = this.callbacks.getConfig();
        this.callbacks.onStatus(true, `Step ${step + 1} • Calling ${latestCfg.model}...`);

        const draftId = `drf_${crypto.randomUUID().slice(0, 8)}`;
        activeDraftId = draftId;
        this.pushEntry({
          id: draftId,
          kind: "assistant",
          text: `Thinking & contacting ${latestCfg.model}...`,
          meta: `[${latestCfg.mode}]`,
          status: "running",
        });

        let lastUiFlush = 0;
        // Compact conversation: avoid orphaned leading tool messages, poisoned empty replies, keep latest image, and compress old tool logs
        let rawSlice = (
          this.conversation.length > 44 ? this.conversation.slice(-44) : [...this.conversation]
        ).filter((m) => !isPoisonedEmptyReplyMessage(m));
        while (rawSlice.length > 0 && rawSlice[0]?.role === "tool") {
          rawSlice.shift();
        }
        let lastImgMsgIdx = -1;
        for (let idx = rawSlice.length - 1; idx >= 0; idx -= 1) {
          const c = rawSlice[idx]?.content;
          if (Array.isArray(c) && c.some((p) => p.type === "image_url")) {
            lastImgMsgIdx = idx;
            break;
          }
        }
        const imgTrimmed: GatewayChatMessage[] = rawSlice.map((m, idx) => {
          if (idx !== lastImgMsgIdx && Array.isArray(m.content) && m.content.some((p) => p.type === "image_url")) {
            const texts = m.content.filter((p) => p.type === "text" && p.text).map((p) => p.text).join("\n");
            return { ...m, content: `${texts}\n[Screenshot sebelumnya diringkas]`.trim() };
          }
          return m;
        });
        const trimmed = compressOldToolOutputs(imgTrimmed, latestCfg.mode === "beli" ? 4 : 6);
        const result = await callChatCompletion(latestCfg, {
          messages: [systemMsg, ...trimmed],
          mode: latestCfg.mode,
          model: latestCfg.model,
          tools: AGENT_TOOLS,
          stream: true,
          onProgress: (delta) => {
            const now = Date.now();
            if (now - lastUiFlush < 45) return;
            lastUiFlush = now;
            const liveBadge = `[${delta.module} • ${delta.provider} • ${delta.model}${delta.failover ? " • failover" : ""}]`;
            const liveBody =
              delta.visibleText ||
              (delta.toolNames?.length
                ? `Preparing tool: ${delta.toolNames.join(", ")}...`
                : delta.reasoningText
                  ? `Thinking...\n\n${delta.reasoningText}`
                  : "Streaming...");
            this.updateEntry(draftId, {
              kind: "assistant",
              text: liveBody,
              meta: liveBadge,
              status: "running",
            });
            this.callbacks.onStatus(
              true,
              delta.toolNames?.length
                ? `Preparing ${delta.toolNames.join(", ")} (${delta.model})...`
                : `Streaming (${delta.model})...`,
            );
          },
          signal: ctrl.signal,
          fetchImpl: this.callbacks.fetchImpl,
        });

        if (ctrl.signal.aborted) {
          this.settlePlanOnTurnEnd("stopped");
          this.updateEntry(draftId, {
            status: "done",
            outcome: "stopped",
            durationMs: Date.now() - turnStart,
            text: "(Canceled by user)",
          });
          activeDraftId = null;
          break;
        }

        const badge = `[${result.module} • ${result.provider} • ${result.model}${result.failover ? " • failover" : ""}]`;

        if (result.toolCalls.length === 0) {
          const elapsed = Date.now() - turnStart;
          const cleanText = result.cleanContent.trim();
          const reasoningText = result.reasoning?.trim() || "";
          const refusalText = result.refusal?.trim() || "";
          const rawText = result.content.trim();
          const reasonTag = result.finishReason ? ` (finish_reason: ${result.finishReason})` : "";

          if (cleanText) {
            if (reasoningText) {
              this.pushEntry({
                id: `thk_${crypto.randomUUID().slice(0, 8)}`,
                kind: "thinking",
                title: "Thought Process",
                text: reasoningText,
                meta: badge,
                status: "done",
              });
            }
            this.settlePlanOnTurnEnd(step > 0 ? "success" : "stopped");
            this.conversation.push({ role: "assistant", content: cleanText });
            this.updateEntry(draftId, {
              kind: "assistant",
              text: cleanText,
              meta: badge,
              status: "done",
              outcome: "success",
              durationMs: elapsed,
            });
            activeDraftId = null;
            this.callbacks.onStatus(false, `Succeeded • ${(elapsed / 1000).toFixed(1)}s • ${result.model}`);
            return;
          }

          if (refusalText) {
            this.settlePlanOnTurnEnd("failed");
            this.updateEntry(draftId, {
              kind: "error",
              text: `Model menolak menjawab${reasonTag}: ${refusalText}`,
              meta: badge,
              status: "failed",
              outcome: "failed",
              durationMs: elapsed,
            });
            activeDraftId = null;
            this.callbacks.onStatus(false, `Refused • ${result.model}`);
            return;
          }

          if (rawText) {
            this.settlePlanOnTurnEnd("failed");
            // Model returned markup (e.g. malformed <tool_call>) that stripped to empty text with no valid tool call
            this.updateEntry(draftId, {
              kind: "error",
              text: `Output model tidak valid/terpotong${reasonTag} (tool call gagal diparse):\n${rawText.slice(0, 1200)}`,
              meta: badge,
              status: "failed",
              outcome: "failed",
              durationMs: elapsed,
            });
            activeDraftId = null;
            this.callbacks.onStatus(false, `Invalid tool output • ${result.model}`);
            return;
          }

          if (reasoningText) {
            this.settlePlanOnTurnEnd("failed");
            this.updateEntry(draftId, {
              kind: "assistant",
              text: `[Hanya output reasoning${reasonTag}, tidak ada jawaban akhir]\n\n${reasoningText}`,
              meta: badge,
              status: "done",
              outcome: result.finishReason === "length" ? "truncated" : "failed",
              durationMs: elapsed,
            });
            activeDraftId = null;
            this.callbacks.onStatus(false, `No final text • ${result.model}`);
            return;
          }

          const hint =
            result.finishReason === "content_filter" || result.finishReason === "safety"
              ? "Respons diblokir filter keamanan provider."
              : result.finishReason === "length"
                ? "Batas token output habis sebelum teks terbentuk."
                : "Model mengembalikan respons kosong. Coba pindah mode ke Auto Pintar atau mulai chat + New.";
          this.settlePlanOnTurnEnd("failed");
          this.updateEntry(draftId, {
            kind: "error",
            text: `Respons kosong dari ${result.model}${reasonTag}. ${hint}`,
            meta: badge,
            status: "failed",
            outcome: "failed",
            durationMs: elapsed,
          });
          activeDraftId = null;
          this.callbacks.onStatus(false, `Empty response • ${result.model}`);
          return;
        }

        const tcSummary = result.toolCalls.map((t) => t.name).join(", ");
        const thoughtNote = [result.reasoning?.trim(), result.cleanContent].filter(Boolean).join("\n\n");
        this.updateEntry(draftId, {
          kind: "thinking",
          title: thoughtNote ? `Thought → ${tcSummary}` : `Planned Tool: ${tcSummary}`,
          text: thoughtNote || `Calling: ${tcSummary}`,
          meta: badge,
          status: "done",
        });
        activeDraftId = null;

        // Preserve assistant message with native tool_calls ONLY when XML wasn't used
        const hasNativeToolMarkup = !result.content.includes("<tool_call>");
        if (hasNativeToolMarkup) {
          this.conversation.push({
            role: "assistant",
            content: result.cleanContent || null,
            tool_calls: result.toolCalls.map((tc) => ({
              id: tc.id,
              type: "function" as const,
              function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
              ...(tc.extraContent ? { extra_content: tc.extraContent } : {}),
            })),
          });
        } else {
          this.conversation.push({ role: "assistant", content: result.content });
        }

        for (const tc of result.toolCalls) {
          if (ctrl.signal.aborted) break;
          const toolOut = await this.executeToolCall(tc, latestCfg, ctrl.signal);
          if (hasNativeToolMarkup) {
            this.conversation.push({
              role: "tool",
              tool_call_id: tc.id,
              name: tc.name,
              content: toolOut,
            });
          } else {
            this.conversation.push({
              role: "user",
              content: `[HASIL TOOL ${tc.name}]:\n${toolOut}`,
            });
          }
        }

        if (this.pendingVisionShots.length > 0 && !ctrl.signal.aborted) {
          const shots = this.pendingVisionShots.splice(0);
          const desc = shots.map((s) => `- ${s.title} (${s.url})`).join("\n");
          this.conversation.push({
            role: "user",
            content: [
              {
                type: "text",
                text: `Berikut screenshot browser aktual dari:\n${desc}\nAnalisa tampilan visual, warna, layout, kontras, dan perbaikan konkret yang dibutuhkan.`,
              },
              ...shots.map((s) => ({
                type: "image_url" as const,
                image_url: { url: s.imageDataUrl },
              })),
            ],
          });
        }
      }

      if (!ctrl.signal.aborted) {
        this.pushEntry({
          id: `err_${crypto.randomUUID().slice(0, 8)}`,
          kind: "error",
          outcome: "truncated",
          durationMs: Date.now() - turnStart,
          text: `Reached ${cfg.mode === "beli" ? 15 : 25} steps in this turn. Click Continue to proceed.`,
        });
        this.callbacks.onStatus(false, `Paused (${cfg.mode === "beli" ? 15 : 25}-step limit)`);
      }
    } catch (err) {
      if (ctrl.signal.aborted) {
        this.settlePlanOnTurnEnd("stopped");
        if (activeDraftId) {
          this.updateEntry(activeDraftId, {
            kind: "assistant",
            status: "done",
            outcome: "stopped",
            durationMs: Date.now() - turnStart,
            text: "(Canceled by user)",
          });
        }
        this.callbacks.onStatus(false, "Stopped");
      } else {
        this.settlePlanOnTurnEnd("failed");
        const msg = err instanceof Error ? err.message : String(err);
        if (activeDraftId) {
          this.updateEntry(activeDraftId, {
            kind: "error",
            status: "failed",
            outcome: "failed",
            durationMs: Date.now() - turnStart,
            text: `Failed: ${msg}`,
          });
        } else {
          this.pushEntry({
            id: `err_${crypto.randomUUID().slice(0, 8)}`,
            kind: "error",
            status: "failed",
            outcome: "failed",
            durationMs: Date.now() - turnStart,
            text: `Failed: ${msg}`,
          });
        }
        this.callbacks.onStatus(false, "Failed");
      }
    } finally {
      this.pendingVisionShots = [];
      this.running = false;
      this.abortController = null;
    }
  }

  private async executeToolCall(
    tc: ParsedToolCall,
    cfg: GatewayConfig,
    signal: AbortSignal,
  ): Promise<string> {
    const args = tc.arguments || {};
    const entryId = `tl_${crypto.randomUUID().slice(0, 8)}`;

    try {
      if (tc.name === "update_plan") {
        let rawSteps: unknown[] = [];
        if (Array.isArray(args.steps)) {
          rawSteps = args.steps;
        } else if (typeof args.steps === "string" && args.steps.trim()) {
          try {
            const parsed = JSON.parse(args.steps);
            if (Array.isArray(parsed)) rawSteps = parsed;
          } catch {
            // Ignore invalid stringified steps
          }
        }
        const cleanSteps = normalizePlanSteps(rawSteps);
        if (cleanSteps.length === 0) {
          return "update_plan diabaikan: setiap item wajib memiliki field 'title' yang jelas (2-6 kata). Contoh: {\"steps\":[{\"title\":\"Build APK\",\"status\":\"in_progress\"}]}";
        }
        this.plan = cleanSteps;
        this.callbacks.onPlan(cleanSteps);
        return `Checklist diperbarui (${cleanSteps.length} langkah).`;
      }

      if (tc.name === "list_dir") {
        const rel = typeof args.path === "string" ? args.path : ".";
        const depth = typeof args.depth === "number" ? args.depth : 2;
        this.pushEntry({
          id: entryId,
          kind: "tool",
          title: `List ${rel}`,
          text: "Membaca struktur folder...",
          status: "running",
        });
        const out = listDirTree(this.workspaceRoot, rel, depth);
        this.updateEntry(entryId, { text: out, status: "done" });
        return out;
      }

      if (tc.name === "search_files") {
        const query = String(args.query || "");
        const rel = typeof args.path === "string" ? args.path : ".";
        this.pushEntry({
          id: entryId,
          kind: "tool",
          title: `Search "${query}"`,
          text: "Mencari di workspace...",
          status: "running",
        });
        const out = searchFilesInWorkspace(this.workspaceRoot, query, {
          relPath: rel,
          isRegex: Boolean(args.is_regex),
        });
        this.updateEntry(entryId, { text: out, status: "done" });
        return out;
      }

      if (tc.name === "read_file") {
        const rel = String(args.path || "");
        const s = typeof args.start_line === "number" ? args.start_line : 1;
        const e = typeof args.end_line === "number" ? args.end_line : undefined;
        this.pushEntry({
          id: entryId,
          kind: "tool",
          actionType: "read",
          title: `Analyzed ${rel}${e ? ` #L${s}-${e}` : ""}`,
          text: "Reading file...",
          filePath: rel,
          status: "running",
        });
        const out = readFileSlice(this.workspaceRoot, rel, s, e);
        this.updateEntry(entryId, { text: out.slice(0, 1400), status: "done" });
        return out;
      }

      if (tc.name === "web_fetch") {
        const targetUrl = String(args.url || "").trim();
        const maxChars = typeof args.max_chars === "number" ? args.max_chars : 5000;
        this.pushEntry({
          id: entryId,
          kind: "tool",
          actionType: "fetch",
          title: `Fetched ${targetUrl}`,
          text: "Opening URL...",
          url: targetUrl,
          status: "running",
        });
        const fetched = await fetchWebUrlSafe(targetUrl, maxChars, this.callbacks.fetchImpl);
        const summary = [
          `URL: ${fetched.url}`,
          `HTTP: ${fetched.status}`,
          `Title: ${fetched.title}`,
          fetched.links.length > 0 ? `Links:\n${fetched.links.map((l) => `- ${l}`).join("\n")}` : "",
          `Content:\n${fetched.excerpt}`,
        ]
          .filter(Boolean)
          .join("\n\n");
        this.updateEntry(entryId, {
          title: `Fetched ${fetched.url} (HTTP ${fetched.status})`,
          url: fetched.url,
          text: summary.slice(0, 1600),
          status: fetched.status >= 400 ? "failed" : "done",
        });
        return summary;
      }

      if (tc.name === "web_search") {
        const query = String(args.query || "").trim();
        this.pushEntry({
          id: entryId,
          kind: "tool",
          actionType: "search",
          title: `Web Search "${query}"`,
          text: "Searching live web via gateway...",
          status: "running",
        });
        const res = await callChatCompletion(cfg, {
          messages: [{ role: "user", content: query }],
          mode: "browse",
          model: "bebas/browse",
          stream: false,
          signal,
          fetchImpl: this.callbacks.fetchImpl,
        });
        this.updateEntry(entryId, { text: res.cleanContent.slice(0, 1600), status: "done" });
        return res.cleanContent;
      }

      if (tc.name === "browser_screenshot") {
        const targetUrl = String(args.url || "").trim();
        const width = typeof args.width === "number" ? args.width : 1280;
        const height = typeof args.height === "number" ? args.height : 820;
        this.pushEntry({
          id: entryId,
          kind: "tool",
          actionType: "fetch",
          title: `Screenshot ${targetUrl}`,
          text: "Membuka headless Chrome/Edge & mengambil screenshot...",
          url: /^https?:\/\//i.test(targetUrl) ? targetUrl : undefined,
          status: "running",
        });
        const shot = await captureBrowserScreenshot(targetUrl, this.workspaceRoot, {
          width,
          height,
          fetchImpl: this.callbacks.fetchImpl,
        });
        this.updateEntry(entryId, {
          title: `Screenshot ${shot.title || shot.url}`,
          url: /^https?:\/\//i.test(shot.url) ? shot.url : undefined,
          imageUrl: shot.imageDataUrl,
          text: `Browser: ${shot.browser} (${Math.round(shot.byteLength / 1024)} KB)\nURL: ${shot.url}\nTitle: ${shot.title}${shot.excerpt ? `\n\nRingkasan teks halaman:\n${shot.excerpt.slice(0, 900)}` : ""}`,
          status: "done",
        });
        this.pendingVisionShots.push({
          url: shot.url,
          title: shot.title,
          imageDataUrl: shot.imageDataUrl,
        });
        return `Screenshot berhasil diambil (${shot.browser}, ${Math.round(shot.byteLength / 1024)} KB) dari ${shot.url} [Title: ${shot.title}]. Gambar screenshot akan dilampirkan untuk analisa visual.`;
      }

      if (tc.name === "get_diagnostics") {
        const rel = typeof args.path === "string" ? args.path : undefined;
        this.pushEntry({
          id: entryId,
          kind: "tool",
          title: `Cek Error (${rel || "workspace"})`,
          text: "Mengambil daftar Problems...",
          status: "running",
        });
        const out = await this.callbacks.getDiagnostics(rel);
        this.updateEntry(entryId, { text: out, status: "done" });
        return out;
      }

      if (tc.name === "generate_image") {
        const prompt = String(args.prompt || "").trim();
        this.pushEntry({
          id: entryId,
          kind: "tool",
          title: "Generate Gambar (FLUX)",
          text: prompt,
          status: "running",
        });
        const res = await callGenerateImage(cfg, prompt, this.callbacks.fetchImpl);
        this.updateEntry(entryId, { status: "done", text: `Prompt: ${res.revisedPrompt}` });
        this.pushEntry({
          id: `img_${crypto.randomUUID().slice(0, 8)}`,
          kind: "image",
          text: `Prompt: ${res.revisedPrompt}`,
          imageUrl: `data:image/png;base64,${res.b64Json}`,
          meta: res.model,
        });
        return `Gambar berhasil dibuat (Prompt: ${res.revisedPrompt}) dan sudah ditampilkan ke user.`;
      }

      if (tc.name === "write_file") {
        const rel = String(args.path || "");
        const content = String(args.content ?? "");
        const preview = previewWriteFile(this.workspaceRoot, rel, content);
        const diffStats = countDiffStats(preview.diff);
        const needConfirm = !cfg.autoApproveWrites && !this.sessionApproveWrites;
        const card = this.pushEntry({
          id: entryId,
          kind: "approval",
          actionKind: "write",
          title: `${preview.existed ? "Update" : "Create"} ${preview.relPath}`,
          text: preview.existed ? `Rewrite file (${diffStats.add}+ / ${diffStats.del}-)` : `New file (${diffStats.add} lines)`,
          diff: preview.diff,
          filePath: preview.relPath,
          canOpenDiff: true,
          stats: diffStats,
          status: needConfirm ? "pending" : "approved",
        });

        if (needConfirm) {
          this.callbacks.onStatus(true, `Awaiting Confirm: ${preview.relPath}...`);
          const dec = await this.callbacks.requestApproval(card, {
            absPath: preview.absPath,
            relPath: preview.relPath,
            before: preview.before,
            after: preview.after,
          });
          if (dec === "approve_session") this.sessionApproveWrites = true;
          if (dec === "reject") {
            this.updateEntry(entryId, { status: "rejected" });
            return `CANCELED BY USER: Write to '${preview.relPath}' was canceled by user.`;
          }
          this.updateEntry(entryId, { status: "approved" });
        }

        applyWriteFile(preview.absPath, preview.after);
        this.callbacks.onFileWritten?.(entryId, {
          absPath: preview.absPath,
          relPath: preview.relPath,
          before: preview.before,
          after: preview.after,
          existed: preview.existed,
        });
        this.updateEntry(entryId, { status: "done", canRevert: true });
        this.failedCmdCounts.clear();
        return `File '${preview.relPath}' berhasil disimpan (${Buffer.byteLength(preview.after, "utf8")} bytes).`;
      }

      if (tc.name === "edit_file") {
        const rel = String(args.path || "");
        const target = String(args.target ?? "");
        const replacement = String(args.replacement ?? "");
        const preview = previewEditFile(
          this.workspaceRoot,
          rel,
          target,
          replacement,
          Boolean(args.replace_all),
        );
        const diffStats = countDiffStats(preview.diff);
        const needConfirm = !cfg.autoApproveWrites && !this.sessionApproveWrites;
        const card = this.pushEntry({
          id: entryId,
          kind: "approval",
          actionKind: "write",
          title: `Edit ${preview.relPath}`,
          text: `${preview.occurrences} block (${diffStats.add}+ / ${diffStats.del}-)`,
          diff: preview.diff,
          filePath: preview.relPath,
          canOpenDiff: true,
          stats: diffStats,
          status: needConfirm ? "pending" : "approved",
        });

        if (needConfirm) {
          this.callbacks.onStatus(true, `Awaiting Confirm: Edit ${preview.relPath}...`);
          const dec = await this.callbacks.requestApproval(card, {
            absPath: preview.absPath,
            relPath: preview.relPath,
            before: preview.before,
            after: preview.after,
          });
          if (dec === "approve_session") this.sessionApproveWrites = true;
          if (dec === "reject") {
            this.updateEntry(entryId, { status: "rejected" });
            return `CANCELED BY USER: Edit to '${preview.relPath}' was canceled by user.`;
          }
          this.updateEntry(entryId, { status: "approved" });
        }

        applyWriteFile(preview.absPath, preview.after);
        this.callbacks.onFileWritten?.(entryId, {
          absPath: preview.absPath,
          relPath: preview.relPath,
          before: preview.before,
          after: preview.after,
          existed: true,
        });
        this.updateEntry(entryId, { status: "done", canRevert: true });
        this.failedCmdCounts.clear();
        return `Berhasil mengedit ${preview.relPath} (${preview.occurrences} blok diperbarui).`;
      }

      if (tc.name === "run_command") {
        const command = String(args.command || "").trim();
        if (!command) throw new Error("command wajib diisi.");
        const relCwd = typeof args.cwd === "string" ? args.cwd : ".";
        const timeoutSec = typeof args.timeout_sec === "number" ? args.timeout_sec : 45;
        const cmdSig = `${relCwd}::${command}`;
        const prevFails = this.failedCmdCounts.get(cmdSig) || 0;
        if (prevFails >= 2) {
          const blockMsg =
            `[LOOP GUARD BLOCKED] Perintah '${command}' sudah gagal/timeout ${prevFails}x berturut-turut tanpa perbaikan file di antaranya. ` +
            "DILARANG mengulang perintah yang sama! Baca file sumber/konfigurasi terkait dengan read_file, perbaiki akar error dengan edit_file/write_file, atau gunakan pendekatan lain.";
          this.pushEntry({
            id: entryId,
            kind: "tool",
            title: `Loop Guard: ${command.slice(0, 48)}`,
            text: blockMsg,
            status: "failed",
          });
          return blockMsg;
        }
        const needConfirm = !cfg.autoApproveCommands && !this.sessionApproveCommands;

        const card = this.pushEntry({
          id: entryId,
          kind: "approval",
          actionKind: "command",
          title: "Run Command",
          text: command,
          status: needConfirm ? "pending" : "running",
        });

        if (needConfirm) {
          this.callbacks.onStatus(true, "Awaiting Confirm: Run command...");
          const dec = await this.callbacks.requestApproval(card);
          if (dec === "approve_session") this.sessionApproveCommands = true;
          if (dec === "reject") {
            this.updateEntry(entryId, { status: "rejected" });
            return `CANCELED BY USER: Command '${command}' was canceled.`;
          }
        }

        this.updateEntry(entryId, { status: "running" });
        this.callbacks.onStatus(true, `Running: ${command.slice(0, 60)}...`);
        const cmdStart = Date.now();
        let liveOut = "";
        const res = await runCommandSafe(this.workspaceRoot, command, {
          relCwd,
          timeoutSec,
          signal,
          onChunk: (chunk) => {
            liveOut += chunk;
            if (liveOut.length > 6000) liveOut = liveOut.slice(-6000);
            this.updateEntry(entryId, { diff: liveOut });
          },
        });
        const elapsedSec = ((Date.now() - cmdStart) / 1000).toFixed(1);
        const failed = res.exitCode !== 0 || res.timedOut;
        if (failed) {
          this.failedCmdCounts.set(cmdSig, prevFails + 1);
        } else {
          this.failedCmdCounts.delete(cmdSig);
        }
        this.updateEntry(entryId, {
          status: failed ? "failed" : "done",
          diff: res.output,
          meta: `exit ${res.exitCode}${res.timedOut ? " (timeout)" : ""} • ${elapsedSec}s`,
        });
        const formattedOut = formatCommandOutputForModel(res.output);
        const hint = res.timedOut
          ? "\n\n[TIMEOUT HINT] Perintah melewati batas waktu. Baca script yang dijalankan dengan read_file: cek apakah script mengunduh file berulang kali, menunggu input keyboard, atau menjalankan proses tanpa henti, lalu perbaiki akar masalahnya sebelum menjalankan lagi."
          : failed && prevFails + 1 >= 2
            ? "\n\n[LOOP GUARD] Perintah ini sudah gagal 2x berturut-turut. BERHENTI mengulang perintah sama—baca file terkait dengan read_file dan perbaiki error-nya terlebih dahulu!"
            : "";
        return `Command: ${command}\nExit code: ${res.exitCode}${res.timedOut ? " (TIMEOUT)" : ""} (${elapsedSec}s)\nOutput:\n${formattedOut}${hint}`;
      }

      return `Tool tidak dikenal: ${tc.name}`;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.pushEntry({
        id: `tle_${crypto.randomUUID().slice(0, 8)}`,
        kind: "tool",
        title: `Error ${tc.name}`,
        text: msg,
        status: "failed",
      });
      return `ERROR ${tc.name}: ${msg}`;
    }
  }
}
