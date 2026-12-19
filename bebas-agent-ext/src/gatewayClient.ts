import type { AgentMode, GatewayConfig } from "./config";

export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ParsedToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  extraContent?: Record<string, unknown>;
}

export interface GatewayModelItem {
  id: string;
  owned_by?: string;
  description?: string;
}

export interface ChatContentPart {
  type: "text" | "image_url";
  text?: string;
  image_url?: { url: string };
}

export interface GatewayChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | ChatContentPart[] | null;
  tool_call_id?: string;
  name?: string;
  tool_calls?: {
    id: string;
    type: "function";
    function: { name: string; arguments: string };
    extra_content?: Record<string, unknown>;
  }[];
}

export interface ChatCompletionResult {
  content: string;
  cleanContent: string;
  reasoning?: string;
  refusal?: string;
  finishReason?: string;
  usedNativeTools?: boolean;
  toolCalls: ParsedToolCall[];
  provider: string;
  model: string;
  module: string;
  failover: boolean;
}

export const AGENT_TOOLS: ToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "update_plan",
      description:
        "Perbarui daftar langkah kerja terstruktur (checklist) agar user melihat progres agen secara live seperti Antigravity.",
      parameters: {
        type: "object",
        properties: {
          steps: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string", description: "Judul langkah singkat (2-6 kata)." },
                status: {
                  type: "string",
                  enum: ["pending", "in_progress", "done", "failed"],
                },
              },
              required: ["title", "status"],
            },
          },
        },
        required: ["steps"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_dir",
      description: "Lihat daftar file & folder di dalam workspace (otomatis melewati node_modules/.git).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path relatif dari root workspace (default '.')." },
          depth: { type: "number", description: "Kedalaman folder 1-3 (default 2)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_files",
      description: "Cari teks/fungsi/regex/nama file di workspace beserta nomor barisnya.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Kata kunci atau pola regex yang dicari." },
          path: { type: "string", description: "Subfolder opsional untuk dipersempit." },
          is_regex: { type: "boolean", description: "Set true jika query adalah regex." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Baca isi file di workspace dengan nomor baris (hemat konteks per potongan baris).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path file relatif terhadap workspace root." },
          start_line: { type: "number", description: "Baris awal (1-based, default 1)." },
          end_line: { type: "number", description: "Baris akhir (default start_line + 199)." },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_diagnostics",
      description: "Ambil daftar error/warning aktif dari compiler/linter IDE (tab Problems).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Opsional path file tertentu; kosongkan untuk semua error workspace." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Buat file baru atau timpa seluruh isi file. Membutuhkan konfirmasi user pada Mode Hybrid.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path file relatif terhadap workspace root." },
          content: { type: "string", description: "Isi lengkap file tanpa placeholder." },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description:
        "Ubah sebagian isi file secara presisi dengan mengganti teks target persis seperti di file asli. Membutuhkan konfirmasi user pada Mode Hybrid.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path file relatif terhadap workspace root." },
          target: { type: "string", description: "Potongan teks asli persis termasuk indentasi." },
          replacement: { type: "string", description: "Kode/teks pengganti lengkap." },
          replace_all: { type: "boolean", description: "Ganti semua kemunculan jika perlu." },
        },
        required: ["path", "target", "replacement"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description:
        "Jalankan perintah terminal/CLI/test di workspace (contoh build, vitest, tsc, gradle). Membutuhkan konfirmasi user pada Mode Hybrid.",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "Perintah shell untuk dijalankan." },
          cwd: { type: "string", description: "Subfolder opsional relatif dari workspace." },
          timeout_sec: { type: "number", description: "Batas waktu detik (default 45, maks 180)." },
        },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_image",
      description: "Generate gambar/aset ilustrasi via FLUX.1 Schnell di Bebas AI dan tampilkan di chat.",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Deskripsi gambar Bahasa Indonesia atau Inggris." },
        },
        required: ["prompt"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_fetch",
      description:
        "Buka dan baca isi halaman web atau API URL (https://... atau http://localhost:...) untuk memeriksa halaman live, judul, tautan, & status HTTP.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "URL lengkap http:// atau https://." },
          max_chars: { type: "number", description: "Maks karakter konten (default 5000)." },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Cari informasi terkini & link sumber dari internet melalui gateway Browsing.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Kata kunci pencarian web." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "browser_screenshot",
      description:
        "Buka URL website (http/https/localhost) atau file HTML workspace di Chrome/Edge headless, ambil screenshot PNG nyata, tampilkan hasilnya di chat, dan analisa tampilan/warna/CSS secara visual.",
      parameters: {
        type: "object",
        properties: {
          url: {
            type: "string",
            description: "URL http:// / https:// (mis. https://asik.falahw.my.id) atau path HTML workspace (mis. asikfw-landing/index.html).",
          },
          width: { type: "number", description: "Lebar layar pixel (default 1280)." },
          height: { type: "number", description: "Tinggi layar pixel (default 820)." },
        },
        required: ["url"],
      },
    },
  },
];

export const FALLBACK_MODELS: GatewayModelItem[] = [
  { id: "codex/chatgpt", owned_by: "codex-cli", description: "ChatGPT Codex CLI (Akun ChatGPT Aktif)" },
  { id: "bebas/auto", owned_by: "router", description: "Auto Pintar (Gemini + OpenRouter + CF)" },
  { id: "bebas/coding-auto", owned_by: "router", description: "Coding Auto (Failover Pool)" },
  { id: "gemini/gemini-3.6-flash", owned_by: "gemini", description: "Gemini API Aktif" },
  { id: "openrouter/openrouter/free", owned_by: "openrouter", description: "OpenRouter Free Aktif" },
  { id: "@cf/qwen/qwen2.5-coder-32b-instruct", owned_by: "cloudflare", description: "Cloudflare Qwen 2.5 Coder 32B" },
];

export const KNOWN_TOOL_NAMES = new Set(AGENT_TOOLS.map((t) => t.function.name));

export function isTinyLocalModel(modelId: string): boolean {
  const m = String(modelId || "").toLowerCase();
  return /:(0\.5|1\.5|2|3)b\b/i.test(m) || m.includes("tiny") || m.includes("mini");
}

function modelLikelyDisablesNativeTools(modelId: string): boolean {
  const m = modelId.toLowerCase();
  return (
    m.includes("wizard-vicuna-uncensored") ||
    m.includes("dolphin-mistral") ||
    m.includes("dolphin-llama3") ||
    isTinyLocalModel(m)
  );
}

function extractJsonToolObjects(rawText: string): {
  calls: ParsedToolCall[];
  ranges: [number, number][];
} {
  const calls: ParsedToolCall[] = [];
  const ranges: [number, number][] = [];
  let i = 0;
  while (i < rawText.length) {
    if (rawText[i] === "{") {
      let depth = 0;
      let inStr = false;
      let esc = false;
      let j = i;
      for (; j < rawText.length; j += 1) {
        const ch = rawText[j];
        if (esc) {
          esc = false;
          continue;
        }
        if (inStr) {
          if (ch === "\\") esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') inStr = true;
        else if (ch === "{") depth += 1;
        else if (ch === "}") {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      if (depth === 0 && j < rawText.length) {
        const slice = rawText.slice(i, j + 1);
        try {
          const obj = JSON.parse(slice) as Record<string, unknown>;
          const args = obj.arguments ?? obj.parameters;
          if (typeof obj.name === "string" && obj.name.trim() && args && typeof args === "object") {
            calls.push({
              id: `tc_json_${calls.length}_${Date.now()}`,
              name: obj.name.trim(),
              arguments: args as Record<string, unknown>,
            });
            ranges.push([i, j + 1]);
          } else {
            const keys = Object.keys(obj);
            if (keys.length === 1 && KNOWN_TOOL_NAMES.has(keys[0])) {
              const inner = obj[keys[0]];
              if (inner && typeof inner === "object" && !Array.isArray(inner)) {
                calls.push({
                  id: `tc_json_${calls.length}_${Date.now()}`,
                  name: keys[0],
                  arguments: inner as Record<string, unknown>,
                });
                ranges.push([i, j + 1]);
              }
            }
          }
        } catch {
          // Not a valid JSON object
        }
        i = j + 1;
        continue;
      }
    }
    i += 1;
  }
  return { calls, ranges };
}

export function stripToolCallMarkup(rawText: string): string {
  let cleaned = rawText
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "")
    .replace(/```(?:tool_call|json)\s*[\s\S]*?```/gi, (block) => {
      const inner = block.replace(/^```(?:tool_call|json)\s*/i, "").replace(/```$/, "").trim();
      const { calls } = extractJsonToolObjects(inner);
      return calls.length > 0 ? "" : block;
    });
  const { ranges } = extractJsonToolObjects(cleaned);
  if (ranges.length > 0) {
    let out = "";
    let cursor = 0;
    for (const [start, end] of ranges) {
      out += cleaned.slice(cursor, start);
      cursor = end;
    }
    out += cleaned.slice(cursor);
    cleaned = out;
  }
  return cleaned.trim();
}

export function parseToolCalls(
  rawText: string,
  nativeCalls?: {
    id?: string;
    function?: { name?: string; arguments?: unknown };
    extra_content?: Record<string, unknown>;
  }[],
): ParsedToolCall[] {
  const out: ParsedToolCall[] = [];
  if (Array.isArray(nativeCalls)) {
    for (let i = 0; i < nativeCalls.length; i += 1) {
      const tc = nativeCalls[i];
      const name = tc?.function?.name?.trim();
      if (!name) continue;
      let args: Record<string, unknown> = {};
      const rawArgs = tc.function?.arguments;
      if (typeof rawArgs === "string" && rawArgs.trim()) {
        try {
          args = JSON.parse(rawArgs) as Record<string, unknown>;
        } catch {
          args = {};
        }
      } else if (rawArgs && typeof rawArgs === "object") {
        args = rawArgs as Record<string, unknown>;
      }
      out.push({
        id: tc.id || `tc_native_${i}_${Date.now()}`,
        name,
        arguments: args,
        ...(tc.extra_content ? { extraContent: tc.extra_content } : {}),
      });
    }
  }
  if (out.length > 0) return out;

  const patterns = [
    /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi,
    /```(?:tool_call|json)\s*([\s\S]*?)```/gi,
  ];
  let idx = 0;
  for (const re of patterns) {
    for (const match of rawText.matchAll(re)) {
      const body = (match[1] || "").trim();
      if (!body) continue;
      try {
        const parsed = JSON.parse(body) as {
          name?: string;
          arguments?: Record<string, unknown>;
          parameters?: Record<string, unknown>;
        };
        const args = parsed.arguments ?? parsed.parameters;
        if (parsed.name && typeof parsed.name === "string" && args && typeof args === "object") {
          out.push({
            id: `tc_xml_${idx}_${Date.now()}`,
            name: parsed.name.trim(),
            arguments: args,
          });
          idx += 1;
        }
      } catch {
        // Ignore malformed inline tag
      }
    }
  }
  if (out.length > 0) return out;

  return extractJsonToolObjects(rawText).calls;
}

export function routeModelForMode(mode: AgentMode, selectedModel: string): string {
  if (selectedModel && selectedModel.trim()) return selectedModel.trim();
  const map: Record<AgentMode, string> = {
    codex: "codex/chatgpt",
    beli: "beli/modul",
    auto: "bebas/auto",
    coding: "bebas/coding-auto",
    android: "bebas/android-debug",
    web: "bebas/web-debug",
    security: "bebas/security-audit",
    browse: "bebas/browse",
    reasoning: "bebas/deepseek",
    bebas: "bebas/uncensored",
  };
  return map[mode] || "bebas/auto";
}

const ACTIVE_GATEWAY_MODEL_IDS = new Set([
  "bebas/auto",
  "bebas/coding-auto",
  "gemini/gemini-3.6-flash",
  "openrouter/openrouter/free",
  "@cf/qwen/qwen2.5-coder-32b-instruct",
]);

async function listLiveLocalOllamaModels(fetchImpl: typeof fetch): Promise<GatewayModelItem[]> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 900);
    try {
      const r = await fetchImpl("http://127.0.0.1:11434/api/tags", {
        method: "GET",
        signal: ctrl.signal,
      });
      if (!r.ok) return [];
      const j = (await r.json()) as { models?: { name?: string }[] };
      const out: GatewayModelItem[] = [];
      for (const m of j.models || []) {
        const name = typeof m?.name === "string" ? m.name.trim() : "";
        if (!name) continue;
        out.push({
          id: `custom/${name}`,
          owned_by: "ollama-local",
          description: `Ollama Lokal (${name})`,
        });
      }
      return out;
    } finally {
      clearTimeout(t);
    }
  } catch {
    return [];
  }
}

export async function fetchGatewayModels(
  cfg: GatewayConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<GatewayModelItem[]> {
  const localModels = await listLiveLocalOllamaModels(fetchImpl);
  const codexItem: GatewayModelItem = {
    id: "codex/chatgpt",
    owned_by: "codex-cli",
    description: "ChatGPT Codex CLI (Akun ChatGPT Aktif)",
  };

  if (!cfg.apiKey) {
    return [codexItem, ...localModels, ...FALLBACK_MODELS.filter((m) => m.id !== "codex/chatgpt")];
  }
  try {
    const resp = await fetchImpl(`${cfg.baseUrl}/v1/models`, {
      method: "GET",
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
    });
    if (!resp.ok) {
      return [codexItem, ...localModels, ...FALLBACK_MODELS.filter((m) => m.id !== "codex/chatgpt")];
    }
    const json = (await resp.json()) as { data?: GatewayModelItem[] };
    const raw = Array.isArray(json.data) ? json.data : [];
    const activeCloud = raw.filter((m) => ACTIVE_GATEWAY_MODEL_IDS.has(String(m.id || "")));
    const cloudList =
      activeCloud.length > 0
        ? activeCloud
        : FALLBACK_MODELS.filter((m) => m.id !== "codex/chatgpt");

    const seen = new Set<string>();
    const combined: GatewayModelItem[] = [];
    for (const item of [codexItem, ...cloudList, ...localModels]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      combined.push(item);
    }
    return combined;
  } catch {
    return [codexItem, ...localModels, ...FALLBACK_MODELS.filter((m) => m.id !== "codex/chatgpt")];
  }
}

export interface StreamProgressDelta {
  reasoningText?: string;
  contentText?: string;
  visibleText?: string;
  toolNames?: string[];
  provider: string;
  model: string;
  module: string;
  failover: boolean;
}

let localOllamaCache: { at: number; models: Set<string> } | null = null;

async function findLocalOllamaModel(
  chosenModel: string,
  fetchFn: typeof fetch,
): Promise<string | null> {
  if (!chosenModel.startsWith("custom/") && !isTinyLocalModel(chosenModel)) return null;
  const bare = chosenModel.replace(/^custom\//i, "").trim();
  if (!bare) return null;
  const now = Date.now();
  if (!localOllamaCache || now - localOllamaCache.at > 10_000) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 900);
      try {
        const r = await fetchFn("http://127.0.0.1:11434/api/tags", {
          method: "GET",
          signal: ctrl.signal,
        });
        if (!r.ok) {
          localOllamaCache = { at: now, models: new Set() };
        } else {
          const j = (await r.json()) as { models?: { name?: string }[] };
          const set = new Set<string>();
          for (const m of j.models || []) {
            if (typeof m?.name === "string" && m.name.trim()) set.add(m.name.trim());
          }
          localOllamaCache = { at: now, models: set };
        }
      } finally {
        clearTimeout(t);
      }
    } catch {
      localOllamaCache = { at: now, models: new Set() };
    }
  }
  return localOllamaCache.models.has(bare) ? bare : null;
}

export function resetLocalOllamaCache(): void {
  localOllamaCache = null;
}

export async function callChatCompletion(
  cfg: GatewayConfig,
  opts: {
    messages: GatewayChatMessage[];
    mode: AgentMode;
    model: string;
    tools?: ToolDefinition[];
    stream?: boolean;
    onProgress?: (delta: StreamProgressDelta) => void;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  },
): Promise<ChatCompletionResult> {
  if (!cfg.apiKey) {
    throw new Error(
      "API Key Bebas AI belum diset. Isi di Pengaturan Ekstensi atau jalankan 'bebas setup --key sk-bebas-...'",
    );
  }
  const fetchFn = opts.fetchImpl ?? fetch;
  const chosenModel = routeModelForMode(opts.mode, opts.model);
  const useStream = Boolean(opts.stream);
  const headersTimeoutMs =
    isTinyLocalModel(chosenModel) || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(cfg.baseUrl)
      ? 120_000
      : opts.mode === "beli"
        ? 45_000
        : 60_000;
  const streamIdleTimeoutMs = 45_000;

  const createLinkedSignal = (timeoutMs: number): { signal: AbortSignal; cleanup: () => void; didTimeout: () => boolean } => {
    const ctrl = new AbortController();
    let timedOut = false;
    const onParentAbort = () => ctrl.abort(opts.signal?.reason);
    if (opts.signal) {
      if (opts.signal.aborted) ctrl.abort(opts.signal.reason);
      else opts.signal.addEventListener("abort", onParentAbort, { once: true });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort(new Error(`Timeout menghubungi gateway setelah ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);
    return {
      signal: ctrl.signal,
      didTimeout: () => timedOut,
      cleanup: () => {
        clearTimeout(timer);
        opts.signal?.removeEventListener("abort", onParentAbort);
      },
    };
  };

  const wantNativeTools = Boolean(
    opts.tools?.length && !modelLikelyDisablesNativeTools(chosenModel),
  );
  const tinyLocal = isTinyLocalModel(chosenModel);

  // Zero-latency direct local Ollama route: if user selected a model installed on 127.0.0.1:11434,
  // call Ollama directly instead of hopping through cloud gateway (prevents unintended Gemini failover!)
  const isAlreadyLocalBase = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(cfg.baseUrl);
  const directLocalModel = !isAlreadyLocalBase
    ? await findLocalOllamaModel(chosenModel, fetchFn)
    : null;
  const effectiveBaseUrl = directLocalModel ? "http://127.0.0.1:11434" : cfg.baseUrl;
  const effectiveModel = directLocalModel || (isAlreadyLocalBase ? chosenModel.replace(/^custom\//i, "") : chosenModel);
  const effectiveAuth = directLocalModel ? "Bearer ollama" : `Bearer ${cfg.apiKey}`;

  const sendOnce = async (includeTools: boolean): Promise<Response> => {
    const body: Record<string, unknown> = {
      model: effectiveModel,
      mode: opts.mode,
      stream: useStream,
      max_tokens: tinyLocal ? 1024 : opts.mode === "beli" ? 4096 : 8192,
      messages: opts.messages,
    };
    if (tinyLocal) {
      body.temperature = 0.1;
    }
    if (includeTools && opts.tools && opts.tools.length > 0) {
      body.tools = opts.tools;
      body.tool_choice = "auto";
    }
    const linked = createLinkedSignal(headersTimeoutMs);
    try {
      return await fetchFn(`${effectiveBaseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: effectiveAuth,
          "Content-Type": "application/json",
          "User-Agent": "BebasAgent-IDE/1.4",
        },
        body: JSON.stringify(body),
        signal: linked.signal,
      });
    } catch (err) {
      if (linked.didTimeout() && !opts.signal?.aborted) {
        throw new Error(`Timeout menghubungi ${effectiveModel} setelah ${Math.round(headersTimeoutMs / 1000)} detik. Klik Retry atau Continue.`);
      }
      throw err;
    } finally {
      linked.cleanup();
    }
  };

  let resp = await sendOnce(wantNativeTools);

  if (!resp.ok && wantNativeTools) {
    const errText = await resp.text().catch(() => "");
    if (resp.status === 400 || /does not support tools|tool_choice|tools/i.test(errText)) {
      resp = await sendOnce(false);
    } else {
      throw new Error(`Gateway HTTP ${resp.status}: ${errText.slice(0, 300)}`);
    }
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`Gateway HTTP ${resp.status}: ${errText.slice(0, 300)}`);
  }

  const hdrProvider =
    resp.headers.get("X-Bebas-Provider") || (directLocalModel ? "ollama-local" : "gateway");
  const hdrModel = resp.headers.get("X-Bebas-Model") || effectiveModel;
  const hdrModule = resp.headers.get("X-Bebas-Module") || opts.mode;
  const hdrFailover = resp.headers.get("X-Bebas-Failover") === "true";
  const ctype = resp.headers.get("content-type") || "";

  if (useStream && ctype.includes("text/event-stream") && resp.body) {
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let fullContent = "";
    let fullReasoning = "";
    let fullRefusal = "";
    let finishReason: string | undefined;
    const toolAcc = new Map<
      number,
      { id: string; name: string; argsStr: string; extraContent?: Record<string, unknown> }
    >();
    const idToSlot = new Map<string, number>();
    let nextAutoSlot = 0;

    try {
      while (true) {
        let idleTimer: ReturnType<typeof setTimeout> | undefined;
        let chunkRes: Awaited<ReturnType<typeof reader.read>>;
        try {
          chunkRes = await Promise.race([
            reader.read(),
            new Promise<never>((_, reject) => {
              idleTimer = setTimeout(() => {
                reader.cancel().catch(() => {});
                reject(new Error(`Stream ${hdrModel} macet (tanpa data selama ${Math.round(streamIdleTimeoutMs / 1000)} detik).`));
              }, streamIdleTimeoutMs);
            }),
          ]);
        } finally {
          if (idleTimer) clearTimeout(idleTimer);
        }
        const { done, value } = chunkRes;
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl = buf.indexOf("\n");
        while (nl >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          nl = buf.indexOf("\n");
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: {
                finish_reason?: string | null;
                delta?: {
                  content?: string;
                  reasoning_content?: string;
                  reasoning?: string;
                  refusal?: string;
                  tool_calls?: {
                    index?: number;
                    id?: string;
                    function?: { name?: string; arguments?: string };
                    extra_content?: Record<string, unknown>;
                  }[];
                };
              }[];
            };
            const choice = parsed.choices?.[0];
            if (typeof choice?.finish_reason === "string" && choice.finish_reason) {
              finishReason = choice.finish_reason;
            }
            const d = choice?.delta;
            if (!d) continue;
            let changed = false;
            if (typeof d.content === "string" && d.content) {
              fullContent += d.content;
              changed = true;
            }
            if (typeof d.reasoning_content === "string" && d.reasoning_content) {
              fullReasoning += d.reasoning_content;
              changed = true;
            } else if (typeof d.reasoning === "string" && d.reasoning) {
              fullReasoning += d.reasoning;
              changed = true;
            }
            if (typeof d.refusal === "string" && d.refusal) {
              fullRefusal += d.refusal;
              changed = true;
            }
            if (Array.isArray(d.tool_calls)) {
              for (let idx = 0; idx < d.tool_calls.length; idx += 1) {
                const tc = d.tool_calls[idx];
                const rawSlot = typeof tc.index === "number" ? tc.index : idx;
                let slot: number;
                if (tc.id) {
                  if (idToSlot.has(tc.id)) {
                    slot = idToSlot.get(tc.id)!;
                  } else if (toolAcc.has(rawSlot) && toolAcc.get(rawSlot)!.id !== tc.id) {
                    while (toolAcc.has(nextAutoSlot)) nextAutoSlot += 1;
                    slot = nextAutoSlot;
                  } else {
                    slot = rawSlot;
                  }
                  idToSlot.set(tc.id, slot);
                } else {
                  slot = rawSlot;
                }
                const prev = toolAcc.get(slot) || {
                  id: tc.id || `tc_sse_${slot}_${Date.now()}`,
                  name: "",
                  argsStr: "",
                };
                if (tc.id) prev.id = tc.id;
                if (tc.extra_content && typeof tc.extra_content === "object") {
                  prev.extraContent = tc.extra_content;
                }
                if (tc.function?.name) {
                  prev.name += tc.function.name;
                  changed = true;
                }
                if (tc.function?.arguments) {
                  prev.argsStr += tc.function.arguments;
                  changed = true;
                }
                toolAcc.set(slot, prev);
              }
            }
            if (changed && opts.onProgress) {
              // Hide incomplete <tool_call> tag prefix during streaming
              const cutTag = fullContent.indexOf("<tool_call>");
              const visibleText =
                cutTag >= 0 ? fullContent.slice(0, cutTag).trim() : stripToolCallMarkup(fullContent);
              const toolNames = [...toolAcc.values()].map((t) => t.name).filter(Boolean);
              opts.onProgress({
                reasoningText: fullReasoning || undefined,
                contentText: fullContent,
                visibleText,
                toolNames: toolNames.length > 0 ? toolNames : undefined,
                provider: hdrProvider,
                model: hdrModel,
                module: hdrModule,
                failover: hdrFailover,
              });
            }
          } catch {
            // Ignore partial keepalive SSE chunks
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    const nativeCalls = [...toolAcc.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => ({
        id: v.id,
        function: { name: v.name, arguments: v.argsStr },
        ...(v.extraContent ? { extra_content: v.extraContent } : {}),
      }));
    const toolCalls = parseToolCalls(fullContent, nativeCalls);
    const usedNativeTools = nativeCalls.some((tc) => Boolean(tc.function?.name?.trim()));
    return {
      content: fullContent,
      cleanContent: stripToolCallMarkup(fullContent),
      reasoning: fullReasoning || undefined,
      refusal: fullRefusal || undefined,
      finishReason,
      usedNativeTools,
      toolCalls,
      provider: hdrProvider,
      model: hdrModel,
      module: hdrModule,
      failover: hdrFailover,
    };
  }

  const data = (await resp.json()) as {
    choices?: {
      finish_reason?: string | null;
      message?: {
        content?: string | null;
        reasoning_content?: string;
        reasoning?: string;
        refusal?: string;
        tool_calls?: {
          id?: string;
          function?: { name?: string; arguments?: unknown };
          extra_content?: Record<string, unknown>;
        }[];
      };
    }[];
    bebas_meta?: {
      provider?: string;
      model?: string;
      module?: string;
      failover?: boolean;
    };
  };

  const firstChoice = data.choices?.[0];
  const msg = firstChoice?.message;
  const content = typeof msg?.content === "string" ? msg.content : "";
  const reasoningStr =
    typeof msg?.reasoning_content === "string" && msg.reasoning_content
      ? msg.reasoning_content
      : typeof msg?.reasoning === "string" && msg.reasoning
        ? msg.reasoning
        : undefined;
  const refusalStr = typeof msg?.refusal === "string" && msg.refusal ? msg.refusal : undefined;
  const finishReason =
    typeof firstChoice?.finish_reason === "string" && firstChoice.finish_reason
      ? firstChoice.finish_reason
      : undefined;
  const toolCalls = parseToolCalls(content, msg?.tool_calls);
  const usedNativeTools = Array.isArray(msg?.tool_calls) && msg.tool_calls.some((tc) => Boolean(tc?.function?.name?.trim()));
  const cleanContent = stripToolCallMarkup(content);

  return {
    content,
    cleanContent,
    reasoning: reasoningStr,
    refusal: refusalStr,
    finishReason,
    usedNativeTools,
    toolCalls,
    provider:
      resp.headers.get("X-Bebas-Provider") ||
      data.bebas_meta?.provider ||
      (directLocalModel ? "ollama-local" : "gateway"),
    model: resp.headers.get("X-Bebas-Model") || data.bebas_meta?.model || effectiveModel,
    module: resp.headers.get("X-Bebas-Module") || data.bebas_meta?.module || opts.mode,
    failover: hdrFailover || Boolean(data.bebas_meta?.failover),
  };
}

export async function callGenerateImage(
  cfg: GatewayConfig,
  prompt: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ b64Json: string; revisedPrompt: string; model: string }> {
  if (!cfg.apiKey) throw new Error("API Key Bebas AI belum diset.");
  const resp = await fetchImpl(`${cfg.baseUrl}/v1/images/generations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prompt, steps: 4 }),
  });
  const json = (await resp.json()) as {
    model?: string;
    data?: { b64_json?: string; revised_prompt?: string }[];
    error?: { message?: string };
  };
  const b64 = json.data?.[0]?.b64_json;
  if (!resp.ok || !b64) {
    throw new Error(json.error?.message || `Gagal membuat gambar (HTTP ${resp.status})`);
  }
  return {
    b64Json: b64,
    revisedPrompt: json.data?.[0]?.revised_prompt || prompt,
    model: json.model || "@cf/black-forest-labs/flux-1-schnell",
  };
}
