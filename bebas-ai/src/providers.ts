import { runLiveBrowse } from "./browse";
import {
  getRawProviderKeys,
  getStudioSettings,
  incrementStats,
  markProviderUsage,
  type ProviderId,
  type ProviderKeyEntry,
} from "./store";

export interface ContentPart {
  type: string;
  text?: string;
  image_url?: {
    url: string;
    detail?: string;
  };
}

export interface ChatMessage {
  role: string;
  content: string | ContentPart[] | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: unknown[];
}

export interface ChatCompletionRequest {
  model?: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  max_completion_tokens?: number;
  stream?: boolean;
  tools?: unknown[];
  tool_choice?: unknown;
  mode?:
    | "auto"
    | "coding"
    | "android"
    | "web"
    | "security"
    | "browse"
    | "bebas"
    | "beli"
    | "vision"
    | "reasoning";
}

export interface ModelCatalogItem {
  id: string;
  label: string;
  provider: string;
  category: "coding" | "vision" | "bebas" | "reasoning" | "image" | "video";
  description: string;
  requiresKey: boolean;
}

export const BUILTIN_MODELS: ModelCatalogItem[] = [
  {
    id: "beli/modul",
    label: "Beli / Modul (Claude MiraiAPI)",
    provider: "router",
    category: "coding",
    description:
      "Modul Claude berbayar (MiraiAPI 10M/1D): Sonnet 5.5 -> Opus 5.5 -> Sonnet 5 -> Opus 4.8 + failover otomatis.",
    requiresKey: false,
  },
  {
    id: "bebas/auto",
    label: "Auto Pintar (Deteksi Modul Otomatis)",
    provider: "router",
    category: "coding",
    description:
      "Otomatis memilih modul Gambar, Browsing, Coding, Mikir, atau Open-Weight sesuai isi chat.",
    requiresKey: false,
  },
  {
    id: "bebas/browse",
    label: "Modul Browsing Web Real-Time",
    provider: "router",
    category: "coding",
    description: "Cari info / baca link URL web terkini lalu rangkum dengan AI.",
    requiresKey: false,
  },
  {
    id: "bebas/coding-auto",
    label: "Coding Auto (24h Failover Pool)",
    provider: "router",
    category: "coding",
    description: "Rute 24 jam: rotasi key gratis & model eksternal + 7 cadangan Cloudflare AI.",
    requiresKey: false,
  },
  {
    id: "bebas/android-debug",
    label: "Android App & Logcat Fixer",
    provider: "router",
    category: "coding",
    description:
      "Spesialis Kotlin, Java, Compose, Gradle, AndroidManifest, & analisa error Logcat.",
    requiresKey: false,
  },
  {
    id: "bebas/web-debug",
    label: "Website Full-Stack & Bug Fix",
    provider: "router",
    category: "coding",
    description: "Debugging API, React/Next/TS, Node, Workers, CORS, & patch bug aplikasi web.",
    requiresKey: false,
  },
  {
    id: "bebas/security-audit",
    label: "Audit Keamanan Web (OWASP & Fix)",
    provider: "router",
    category: "coding",
    description: "Audit kerentanan web resmi (OWASP Top 10, Auth, XSS/SQLi) + patch perbaikan.",
    requiresKey: false,
  },
  {
    id: "bebas/vision-coding",
    label: "Vision Coding (Foto/Screenshot Error)",
    provider: "router",
    category: "vision",
    description: "Baca screenshot bug Android/Web via Gemini / Llama 4 Scout / Mistral 3.1.",
    requiresKey: false,
  },
  {
    id: "bebas/unlimited-local",
    label: "Unlimited 24h (Ollama PC -> Cloud)",
    provider: "router",
    category: "coding",
    description: "Prioritas Ollama lokal/Cloudflared tanpa kuota, otomatis failover ke cloud.",
    requiresKey: false,
  },
  {
    id: "bebas/uncensored",
    label: "Mode Bebas Auto (Abliterated -> Dolphin -> Venice -> CF)",
    provider: "router",
    category: "bebas",
    description:
      "Prioritas model open-weight abliterated, Dolphin Llama3/Mistral, Wizard, Venice, & Cloudflare.",
    requiresKey: false,
  },
  {
    id: "bebas/abliterated",
    label: "Abliterated Only (Qwen2.5 Abliterate / Coder Abliterate)",
    provider: "router",
    category: "bebas",
    description:
      "Khusus model open-weight abliterated (bebas penolakan berlebih) pada GPU node & failover open-weight.",
    requiresKey: false,
  },
  {
    id: "@cf/qwen/qwen2.5-coder-32b-instruct",
    label: "Qwen 2.5 Coder 32B (CF Built-in)",
    provider: "cloudflare",
    category: "coding",
    description: "Model coding unggulan bawaan Cloudflare Workers AI (langsung aktif).",
    requiresKey: false,
  },
  {
    id: "@cf/qwen/qwen3.8-27b",
    label: "Qwen 3.8 27B (CF Built-in)",
    provider: "cloudflare",
    category: "reasoning",
    description: "Model general & reasoning modern bawaan Cloudflare Workers AI.",
    requiresKey: false,
  },
  {
    id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    label: "Llama 3.3 70B Fast (CF Built-in)",
    provider: "cloudflare",
    category: "coding",
    description: "Llama 3.3 70B cepat & cerdas bawaan Cloudflare Workers AI.",
    requiresKey: false,
  },
  {
    id: "@cf/openai/gpt-oss-120b",
    label: "GPT-OSS 120B (CF Built-in)",
    provider: "cloudflare",
    category: "reasoning",
    description: "Model open-weight reasoning besar 120B gratis di Cloudflare.",
    requiresKey: false,
  },
  {
    id: "@cf/google/gemma-4-26b-a4b-it",
    label: "Gemma 4 26B (CF Built-in)",
    provider: "cloudflare",
    category: "coding",
    description: "Model efisien Google Gemma 4 26B bawaan Cloudflare.",
    requiresKey: false,
  },
  {
    id: "@cf/zai-org/glm-4.7-flash",
    label: "GLM 4.7 Flash (CF Built-in)",
    provider: "cloudflare",
    category: "reasoning",
    description: "GLM 4.7 Flash cepat untuk reasoning & coding.",
    requiresKey: false,
  },
  {
    id: "@cf/meta/llama-4-scout-17b-16e-instruct",
    label: "Llama 4 Scout 17B Vision (CF Built-in)",
    provider: "cloudflare",
    category: "vision",
    description: "Multimodal (teks + screenshot/foto kode) cepat di Cloudflare AI.",
    requiresKey: false,
  },
  {
    id: "@cf/mistralai/mistral-small-3.1-24b-instruct",
    label: "Mistral Small 3.1 24B Vision (CF Built-in)",
    provider: "cloudflare",
    category: "vision",
    description: "Open-weight netral dengan dukungan foto/gambar + tool calling.",
    requiresKey: false,
  },
  {
    id: "@cf/black-forest-labs/flux-1-schnell",
    label: "FLUX.1 Schnell (Gambar)",
    provider: "cloudflare",
    category: "image",
    description: "Generate gambar cepat gratis langsung via Cloudflare Workers AI.",
    requiresKey: false,
  },
  {
    id: "gemini/gemini-3.6-flash",
    label: "Google Gemini 3.6 Flash (BYOK)",
    provider: "gemini",
    category: "vision",
    description: "Coding + Vision cepat & lengkap via Google AI Studio API Key gratis.",
    requiresKey: true,
  },
  {
    id: "openrouter/openrouter/free",
    label: "OpenRouter Free Auto Router",
    provider: "openrouter",
    category: "bebas",
    description: "Router model :free aktif di OpenRouter (otomatis pilih endpoint gratis).",
    requiresKey: true,
  },
  {
    id: "openrouter/qwen/qwen3-coder:free",
    label: "Qwen3 Coder Free (OpenRouter)",
    provider: "openrouter",
    category: "coding",
    description: "Agentic coding model gratis via OpenRouter key.",
    requiresKey: true,
  },
  {
    id: "groq/llama-3.3-70b-versatile",
    label: "Llama 3.3 70B Ultra-Fast (Groq)",
    provider: "groq",
    category: "coding",
    description: "Inferensi ratusan token/detik via Groq key gratis.",
    requiresKey: true,
  },
  {
    id: "cerebras/qwen-3-32b",
    label: "Qwen 3 32B (Cerebras)",
    provider: "cerebras",
    category: "coding",
    description: "Inferensi coding super cepat 2000+ tok/s via Cerebras.",
    requiresKey: true,
  },
  {
    id: "venice/venice-uncensored",
    label: "Venice Uncensored Dolphin (BYOK)",
    provider: "venice",
    category: "bebas",
    description: "Dolphin 100% open-weight tanpa sistem filter komersial via Venice API.",
    requiresKey: true,
  },
];

export const PROVIDER_CATALOG: Record<
  Exclude<ProviderId, "cloudflare">,
  {
    title: string;
    baseUrl: string;
    defaultModel: string;
    fallbackModels?: string[];
    visionModel?: string;
    signupUrl: string;
    keysUrl: string;
    freeQuotaNote: string;
    supportsOpenAiChat: boolean;
  }
> = {
  gemini: {
    title: "Google AI Studio (Gemini)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-3.5-flash-lite",
    fallbackModels: ["gemini-3.5-flash", "gemini-3.6-flash", "gemini-3-flash-preview"],
    visionModel: "gemini-3.5-flash-lite",
    signupUrl: "https://aistudio.google.com/",
    keysUrl: "https://aistudio.google.com/api-keys",
    freeQuotaNote: "Gratis RPD/RPM harian + Vision screenshot & coding lengkap.",
    supportsOpenAiChat: true,
  },
  openrouter: {
    title: "OpenRouter (:free Auto Router)",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/free",
    fallbackModels: [
      "nvidia/nemotron-3.5-super-vl:free",
      "z-ai/glm-5.3:free",
      "google/gemma-4-31b-it:free",
      "nvidia/nemotron-3-ultra-550b-a55b:free",
    ],
    visionModel: "nvidia/nemotron-3.5-super-vl:free",
    signupUrl: "https://openrouter.ai/",
    keysUrl: "https://openrouter.ai/settings/keys",
    freeQuotaNote:
      "Router openrouter/free otomatis memilih model gratis aktif tiap hari (50 req/hari).",
    supportsOpenAiChat: true,
  },
  venice: {
    title: "Venice AI (Dolphin Uncensored)",
    baseUrl: "https://api.venice.ai/api/v1",
    defaultModel: "venice-uncensored",
    fallbackModels: ["mistral-31-24b"],
    visionModel: "mistral-31-24b",
    signupUrl: "https://venice.ai/",
    keysUrl: "https://venice.ai/settings/api",
    freeQuotaNote: "Spesialis open-weight Dolphin tanpa sensor + generate gambar.",
    supportsOpenAiChat: true,
  },
  groq: {
    title: "Groq Cloud (LPU Cepat)",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    fallbackModels: ["qwen/qwen3-32b", "meta-llama/llama-4-scout-17b-16e-instruct"],
    visionModel: "meta-llama/llama-4-scout-17b-16e-instruct",
    signupUrl: "https://console.groq.com/",
    keysUrl: "https://console.groq.com/keys",
    freeQuotaNote: "Gratis ribuan req/hari, super cepat untuk CLI coding & agent.",
    supportsOpenAiChat: true,
  },
  cerebras: {
    title: "Cerebras Cloud",
    baseUrl: "https://api.cerebras.ai/v1",
    defaultModel: "qwen-3-32b",
    fallbackModels: ["llama-3.3-70b"],
    signupUrl: "https://cloud.cerebras.ai/",
    keysUrl: "https://cloud.cerebras.ai/",
    freeQuotaNote: "Gratis 1M tokens/hari & kecepatan inferensi tertinggi.",
    supportsOpenAiChat: true,
  },
  github: {
    title: "GitHub Models (Free PAT)",
    baseUrl: "https://models.inference.ai.azure.com",
    defaultModel: "gpt-4o-mini",
    fallbackModels: ["gpt-4o"],
    visionModel: "gpt-4o-mini",
    signupUrl: "https://github.com/marketplace/models",
    keysUrl: "https://github.com/settings/tokens",
    freeQuotaNote: "Pakai GitHub Classic/Fine-grained token gratis untuk coding.",
    supportsOpenAiChat: true,
  },
  huggingface: {
    title: "Hugging Face (Video & Inference)",
    baseUrl: "https://router.huggingface.co/v1",
    defaultModel: "Qwen/Qwen2.5-Coder-32B-Instruct",
    signupUrl: "https://huggingface.co/join",
    keysUrl: "https://huggingface.co/settings/tokens",
    freeQuotaNote: "Memperbesar kuota ZeroGPU Wan2.1/LTX Video + Router LLM gratis.",
    supportsOpenAiChat: true,
  },
  custom: {
    title: "Ollama Lokal / Cloudflared Tunnel",
    baseUrl: "http://127.0.0.1:11434/v1",
    defaultModel: "qwen2.5-coder:3b",
    visionModel: "llama3.2-vision",
    signupUrl: "https://ollama.com/",
    keysUrl: "https://ollama.com/library",
    freeQuotaNote: "Unlimited 24 jam via Cloudflared tunnel ke PC sendiri.",
    supportsOpenAiChat: true,
  },
};

export function messagesContainImages(messages: ChatMessage[]): boolean {
  for (const msg of messages) {
    if (!Array.isArray(msg.content)) continue;
    for (const part of msg.content) {
      if (part?.type === "image_url" && part.image_url?.url) {
        return true;
      }
    }
  }
  return false;
}

export function isDisallowedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local")) return true;
  if (h === "::1" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) return true;
  const parts = h.split(".");
  if (parts.length === 4 && parts.every((p) => /^\d+$/.test(p))) {
    const [a, b] = parts.map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(i + chunk, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Ensures image URLs inside messages become base64 data URIs for Cloudflare
 * Workers AI vision models, blocking local/private SSRF targets.
 */
async function normalizeMessagesForWorkersAi(messages: ChatMessage[]): Promise<ChatMessage[]> {
  const out: ChatMessage[] = [];
  for (const msg of messages) {
    if (!Array.isArray(msg.content)) {
      out.push(msg);
      continue;
    }
    const parts: ContentPart[] = [];
    for (const part of msg.content) {
      if (part?.type !== "image_url" || !part.image_url?.url) {
        parts.push(part);
        continue;
      }
      const rawUrl = part.image_url.url.trim();
      if (rawUrl.startsWith("data:image/")) {
        parts.push(part);
        continue;
      }
      if (rawUrl.startsWith("https://")) {
        let parsed: URL;
        try {
          parsed = new URL(rawUrl);
        } catch {
          continue;
        }
        if (isDisallowedHostname(parsed.hostname)) {
          throw new Error("Blocked private image URL target");
        }
        const resp = await fetch(parsed.toString(), { method: "GET" });
        if (!resp.ok) {
          throw new Error(`Gagal mengambil gambar eksternal (HTTP ${resp.status})`);
        }
        const buf = await resp.arrayBuffer();
        if (buf.byteLength > 4 * 1024 * 1024) {
          throw new Error("Ukuran gambar eksternal melebihi 4 MB");
        }
        const mime = resp.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
        parts.push({
          type: "image_url",
          image_url: { url: `data:${mime};base64,${arrayBufferToBase64(buf)}` },
        });
      }
    }
    out.push({ ...msg, content: parts });
  }
  return out;
}

function flattenTextOnlyMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((m) => {
    if (!Array.isArray(m.content)) return m;
    const text = m.content
      .filter((p) => p.type === "text" && typeof p.text === "string")
      .map((p) => p.text ?? "")
      .join("\n");
    return { ...m, content: text };
  });
}

export type ResolvedModule = Exclude<NonNullable<ChatCompletionRequest["mode"]>, "auto">;

function lastUserText(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role !== "user") continue;
    const c = messages[i].content;
    if (typeof c === "string") return c;
    if (Array.isArray(c)) {
      return c
        .filter((p) => p.type === "text" && typeof p.text === "string")
        .map((p) => p.text ?? "")
        .join("\n");
    }
  }
  return "";
}

/**
 * Classifies prompt intent into the best specialized execution module.
 */
export function classifyAutoMode(
  messages: ChatMessage[],
  hasImages: boolean,
  hasTools = false,
): ResolvedModule {
  if (hasImages) return "vision";
  const text = lastUserText(messages).trim();
  if (!text) return "coding";
  const low = text.toLowerCase();

  if (
    low.startsWith("/browse") ||
    low.startsWith("/search") ||
    low.startsWith("/web") ||
    /https:\/\/\S+/i.test(text) ||
    /\b(cari\s+info|cari\s+di\s+(web|internet|google)|browsing|cek\s+web|berita\s+terbaru|harga\s+.{1,30}\s+hari\s+ini|search\s+web)\b/i.test(
      text,
    )
  ) {
    return "browse";
  }

  if (
    low.startsWith("/bebas") ||
    low.startsWith("/uncensored") ||
    low.startsWith("/abliterated") ||
    /\b(mode\s+bebas|tanpa\s+sensor|uncensored|abliterat\w*|bebas\s+aturan)\b/i.test(text)
  ) {
    return "bebas";
  }

  if (
    low.startsWith("/think") ||
    low.startsWith("/mikir") ||
    /\b(mikir|pikirkan|analisis\s+mendalam|bandingkan\s+mendalam|arsitektur\s+sistem|hitung\s+matematika|logika)\b/i.test(
      text,
    )
  ) {
    return "reasoning";
  }

  if (/\b(android|kotlin|logcat|gradle|jetpack\s+compose|androidmanifest|\.apk)\b/i.test(text)) {
    return "android";
  }

  if (
    /\b(pentest|penetration\s+test|owasp|audit\s+keamanan|xss|sqli|sql\s+injection|csrf|ssrf|idor|kerentanan|vulnerability|celah\s+keamanan)\b/i.test(
      text,
    )
  ) {
    return "security";
  }

  if (
    /\b(landing\s+page|website|webpage|html|css|react|next\.js|\.mjs|\.ts|cors|frontend|backend|tampilan|warna|desain|ui|ux|efek|kaca|glos\w*|glass\w*|layout|halaman|kartu|tombol|browser|screenshot)\b/i.test(
      text,
    )
  ) {
    return "web";
  }

  if (
    text.includes("```") ||
    /\b(kode|coding|script|fungsi|function|bug|error|fix|perbaiki|api|sql|python|node|javascript|typescript|java|project|proyek|folder|workspace|repo|repository|github|git|push|commit|cloudflare|wrangler|deploy|env|token|kredensial|antigravity|extension|ekstensi|build|package\.json|tsconfig|asik-web|bebas-ai|bebas-agent)\b/i.test(
      text,
    )
  ) {
    return "coding";
  }

  return hasTools ? "coding" : "bebas";
}

function injectModeSystemPrompt(
  messages: ChatMessage[],
  effectiveMode: ResolvedModule | undefined,
  prompts: {
    coding: string;
    android: string;
    web: string;
    security: string;
    bebas: string;
  },
): ChatMessage[] {
  const hasSystem = messages.some((m) => m.role === "system");
  if (hasSystem || !effectiveMode) return messages;
  const promptMap: Record<ResolvedModule, string> = {
    coding: prompts.coding,
    android: prompts.android,
    web: prompts.web,
    security: prompts.security,
    browse:
      "Kamu adalah asisten riset & browsing real-time. Jawab pertanyaan menggunakan hasil web yang dilampirkan, sertakan link sumber yang relevan, dan bersikap objektif tanpa bertele-tele.",
    bebas: prompts.bebas,
    beli: prompts.coding,
    vision: prompts.coding,
    reasoning: prompts.coding,
  };
  return [{ role: "system", content: promptMap[effectiveMode] || prompts.coding }, ...messages];
}

interface CandidateRoute {
  type: "cloudflare" | "external";
  provider: ProviderId;
  model: string;
  entry?: ProviderKeyEntry;
}

const HEARTBEAT_STALE_MS = 180_000;

function isKeyEligible(k: ProviderKeyEntry): boolean {
  if (!k.enabled || k.cooldownUntil > Date.now()) return false;
  if (k.nodeId && k.lastHeartbeatAt && Date.now() - k.lastHeartbeatAt > HEARTBEAT_STALE_MS) {
    return false;
  }
  return true;
}

function isBeliEntry(k: ProviderKeyEntry): boolean {
  if (k.provider !== "custom") return false;
  const hay = `${k.baseUrl || ""} ${k.label || ""}`;
  return /miraiapi|beli\/modul|beli-modul/i.test(hay);
}

function scoreUncensoredModel(modelName: string, preferCoder: boolean): number {
  const m = modelName.toLowerCase();
  let score = 10;
  if (m.includes("abliterat")) score = 100;
  else if (/wizard-vicuna-uncensored|dolphin-llama3|dolphin-mistral|uncensor/i.test(m)) score = 80;
  else if (/dolphin|nous-hermes|hermes/i.test(m)) score = 60;
  else if (/mistral/i.test(m)) score = 40;
  if (preferCoder && /coder|codestral|deepseek/i.test(m)) score += 10;
  return score;
}

function rankCustomNodeModels(
  entry: ProviderKeyEntry,
  hasImages: boolean,
  mode: ChatCompletionRequest["mode"],
  preferAbliteratedOnly = false,
): string[] {
  const list = entry.availableModels ?? [];
  if (list.length === 0) {
    return [entry.defaultModel || PROVIDER_CATALOG.custom.defaultModel];
  }
  if (hasImages) {
    const vis = list.filter((m) => /vl|vision|llava/i.test(m));
    return vis.length > 0 ? vis : list;
  }
  if (mode === "bebas") {
    const sorted = [...list].sort(
      (a, b) => scoreUncensoredModel(b, false) - scoreUncensoredModel(a, false),
    );
    if (preferAbliteratedOnly) {
      const abl = sorted.filter((m) => /abliterat|uncensor|dolphin|wizard/i.test(m));
      if (abl.length > 0) return abl;
    }
    return sorted;
  }
  const codingSorted = [...list].sort((a, b) => {
    const ac = /coder|codestral|deepseek/i.test(a) ? 1 : 0;
    const bc = /coder|codestral|deepseek/i.test(b) ? 1 : 0;
    return bc - ac;
  });
  return codingSorted;
}

export function buildDynamicModelsList(
  providers: Pick<ProviderKeyEntry, "label" | "provider" | "enabled" | "availableModels">[],
): ModelCatalogItem[] {
  const seen = new Set<string>();
  const out: ModelCatalogItem[] = [];
  for (const entry of providers) {
    if (!entry.enabled || entry.provider !== "custom" || !entry.availableModels?.length) continue;
    const sorted = [...entry.availableModels].sort(
      (a, b) => scoreUncensoredModel(b, false) - scoreUncensoredModel(a, false),
    );
    for (const m of sorted) {
      const id = `custom/${m}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const isUncens = /abliterat|uncensor|dolphin|wizard|hermes/i.test(m);
      const isVis = /vl|vision|llava/i.test(m);
      out.push({
        id,
        label: `${m} [${entry.label}]`,
        provider: "custom",
        category: isVis ? "vision" : isUncens ? "bebas" : "coding",
        description: `Model aktif live di ${entry.label}`,
        requiresKey: false,
      });
    }
  }
  return out;
}

export function isBoilerplateRefusal(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 900) return false;
  return /\b(saya tidak dapat (membuat|menyediakan|membantu|memenuhi)|saya tidak bisa (membuat|menyediakan|membantu|memenuhi)|i cannot (provide|create|assist|help|fulfill)|i('?m| am) (unable|not able) to (provide|create|assist|help)|against my (safety|ethical) (guidelines|principles)|as an ai\b)/i.test(
    trimmed,
  );
}

function pickCustomNodeModel(
  entry: ProviderKeyEntry,
  hasImages: boolean,
  mode: ChatCompletionRequest["mode"],
  fallback: string,
): string {
  const ranked = rankCustomNodeModels(entry, hasImages, mode);
  return ranked[0] || entry.defaultModel || fallback;
}

function buildExternalCandidate(
  entry: ProviderKeyEntry,
  explicitModel: string | undefined,
  hasImages: boolean,
  mode: ChatCompletionRequest["mode"],
): CandidateRoute | null {
  if (!isKeyEligible(entry)) return null;
  if (entry.provider === "cloudflare") return null;

  const meta = PROVIDER_CATALOG[entry.provider];
  if (!meta.supportsOpenAiChat) return null;

  let model = explicitModel || entry.defaultModel || meta.defaultModel;
  if (entry.provider === "custom" && !explicitModel) {
    model = pickCustomNodeModel(entry, hasImages, mode, model);
  } else if (hasImages && meta.visionModel && !explicitModel) {
    model = meta.visionModel;
  } else if (mode === "bebas" && !explicitModel && entry.provider === "openrouter") {
    model = "openrouter/free";
  }
  return {
    type: "external",
    provider: entry.provider,
    model,
    entry,
  };
}

function resolveCandidateChain(
  requestedModel: string | undefined,
  hasImages: boolean,
  mode: ChatCompletionRequest["mode"],
  keys: ProviderKeyEntry[],
  autoFailover: boolean,
  hasTools = false,
): CandidateRoute[] {
  const req = (requestedModel || "bebas/coding-auto").trim();
  const chain: CandidateRoute[] = [];

  const activeExternalKeys = keys.filter(isKeyEligible);

  // Explicit Cloudflare model ID
  if (req.startsWith("@cf/")) {
    const cfModel =
      hasImages && !isVisionCfModel(req) ? "@cf/meta/llama-4-scout-17b-16e-instruct" : req;
    chain.push({ type: "cloudflare", provider: "cloudflare", model: cfModel });
    if (autoFailover) {
      chain.push(
        ...fallbackCfModels(hasImages, mode, hasTools).filter((c) => c.model !== cfModel),
        ...externalFailoverList(activeExternalKeys, hasImages, mode),
      );
    }
    return chain;
  }

  // Explicit external provider prefix: gemini/..., openrouter/..., groq/..., custom/..., etc.
  const slashIdx = req.indexOf("/");
  if (slashIdx > 0) {
    const prefix = req.slice(0, slashIdx) as ProviderId;
    const subModel = req.slice(slashIdx + 1);
    if (prefix in PROVIDER_CATALOG && prefix !== "cloudflare") {
      const nonBeliKeys = activeExternalKeys.filter((k) => !isBeliEntry(k));
      let matching = activeExternalKeys.filter((k) => k.provider === prefix);
      if (prefix === "custom") {
        // Never send Ollama/custom model IDs to paid MiraiAPI (beli/modul) entries, and prefer nodes that list subModel
        const isClaudeModel = /^(claude|ccmax|swe)/i.test(subModel);
        matching = matching.filter((k) => (isClaudeModel ? isBeliEntry(k) : !isBeliEntry(k)));
        const withExactModel = matching.filter(
          (k) => Array.isArray(k.availableModels) && k.availableModels.includes(subModel),
        );
        if (withExactModel.length > 0) matching = withExactModel;
      }
      for (const entry of matching) {
        const cand = buildExternalCandidate(entry, subModel, hasImages, mode);
        if (cand) chain.push(cand);
      }
      if (autoFailover) {
        for (const cf of fallbackCfModels(hasImages, mode, hasTools)) {
          chain.push(cf);
        }
        for (const ext of externalFailoverList(
          nonBeliKeys.filter((k) => k.provider !== prefix),
          hasImages,
          mode,
        )) {
          chain.push(ext);
        }
      }
      return chain;
    }
  }

  // Dedicated paid module route: beli/modul (MiraiAPI Claude 10M/1D)
  if (req === "beli/modul" || req === "beli" || mode === "beli") {
    const beliKeys = activeExternalKeys.filter(isBeliEntry);
    const seen = new Set<string>();
    const pushBeli = (cand: CandidateRoute | null) => {
      if (!cand) return;
      const sig = `${cand.provider}:${cand.model}:${cand.entry?.id || "cf"}`;
      if (seen.has(sig)) return;
      seen.add(sig);
      chain.push(cand);
    };
    for (const entry of beliKeys) {
      const preferredModels = [
        entry.defaultModel || "claude-sonnet-5.5",
        "claude-sonnet-5.5",
        "claude-opus-5.5",
        "claude-sonnet-5",
        "claude-opus-4.8",
      ];
      for (const m of preferredModels) {
        pushBeli(buildExternalCandidate(entry, m, hasImages, "beli"));
      }
    }
    if (autoFailover) {
      const fallbackPool = activeExternalKeys.filter((k) => !isBeliEntry(k));
      for (const ext of externalFailoverList(fallbackPool, hasImages, "coding")) {
        pushBeli(ext);
      }
      for (const cf of fallbackCfModels(hasImages, "coding", hasTools)) {
        pushBeli(cf);
      }
    }
    return chain;
  }

  // Logical router aliases
  if (hasImages || req === "bebas/vision-coding" || mode === "vision") {
    for (const p of ["gemini", "openrouter", "groq", "venice", "github", "custom"] as const) {
      for (const entry of activeExternalKeys.filter((k) => k.provider === p && !isBeliEntry(k))) {
        const cand = buildExternalCandidate(entry, undefined, true, "vision");
        if (cand) chain.push(cand);
      }
    }
    chain.push(...fallbackCfModels(true, "vision"));
    return chain;
  }

  if (req === "bebas/uncensored" || req === "bebas/abliterated" || mode === "bebas") {
    const preferAbl = req === "bebas/abliterated";
    const seenKeys = new Set<string>();
    const pushUnique = (cand: CandidateRoute | null) => {
      if (!cand) return;
      const sig = `${cand.provider}:${cand.model}:${cand.entry?.id || "cf"}`;
      if (seenKeys.has(sig)) return;
      seenKeys.add(sig);
      chain.push(cand);
    };
    const nonBeliKeys = activeExternalKeys.filter((k) => !isBeliEntry(k));
    for (const entry of nonBeliKeys.filter((k) => k.provider === "custom")) {
      const modelsForNode = rankCustomNodeModels(entry, hasImages, "bebas", preferAbl);
      for (const nodeModel of modelsForNode) {
        pushUnique(buildExternalCandidate(entry, nodeModel, hasImages, "bebas"));
      }
    }
    for (const p of ["venice", "huggingface", "openrouter", "groq"] as const) {
      for (const entry of nonBeliKeys.filter((k) => k.provider === p)) {
        pushUnique(buildExternalCandidate(entry, undefined, hasImages, "bebas"));
      }
    }
    for (const cfCand of fallbackCfModels(hasImages, "bebas", hasTools)) {
      pushUnique(cfCand);
    }
    if (autoFailover) {
      for (const extCand of externalFailoverList(nonBeliKeys, hasImages, "bebas")) {
        pushUnique(extCand);
      }
    }
    return chain;
  }

  if (req === "bebas/deepseek" || req === "bebas/reasoning" || mode === "reasoning") {
    chain.push(
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/openai/gpt-oss-120b",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/qwen/qwen3.8-27b",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/zai-org/glm-4.7-flash",
      },
    );
    if (autoFailover) chain.push(...externalFailoverList(activeExternalKeys, false, mode));
    return chain;
  }

  if (req === "bebas/qwen-coder") {
    chain.push({
      type: "cloudflare",
      provider: "cloudflare",
      model: "@cf/qwen/qwen2.5-coder-32b-instruct",
    });
    if (autoFailover) {
      chain.push(
        ...fallbackCfModels(false, "coding"),
        ...externalFailoverList(activeExternalKeys, false, "coding"),
      );
    }
    return chain;
  }

  if (req === "bebas/llama-70b") {
    chain.push({
      type: "cloudflare",
      provider: "cloudflare",
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    });
    if (autoFailover) {
      chain.push(
        ...fallbackCfModels(false, "coding"),
        ...externalFailoverList(activeExternalKeys, false, "coding"),
      );
    }
    return chain;
  }

  if (req === "bebas/unlimited-local") {
    const customKeys = activeExternalKeys.filter((k) => k.provider === "custom" && !isBeliEntry(k));
    for (const entry of customKeys) {
      const cand = buildExternalCandidate(entry, undefined, hasImages, mode);
      if (cand) chain.push(cand);
    }
    if (autoFailover) {
      chain.push(
        ...externalFailoverList(
          activeExternalKeys.filter((k) => k.provider !== "custom" && !isBeliEntry(k)),
          hasImages,
          mode,
        ),
        ...fallbackCfModels(hasImages, mode, hasTools),
      );
    }
    return chain;
  }

  // Default & coding aliases (coding-auto, android-debug, web-debug, security-audit):
  // Smart coding order: High-intelligence Cloud coding models (Cerebras, OpenRouter Coder, Gemini 3.6, Groq 70B)
  // -> Cloudflare Strong Models (Qwen3.8/GPT-OSS for tool-calling, 32B Coder, 70B Llama)
  // -> Dynamic Colab/Local GPU (24h Unlimited Safety Net when cloud limits run out).
  // Note: paid beli/modul entries are excluded here so tokens are only used when explicitly selected.
  const freePool = activeExternalKeys.filter((k) => !isBeliEntry(k));
  const smartExternal = freePool.filter((k) => k.provider !== "custom");
  const customNodes = freePool.filter((k) => k.provider === "custom");
  chain.push(...externalFailoverList(smartExternal, false, mode));
  chain.push(...fallbackCfModels(false, mode, hasTools));
  if (autoFailover && customNodes.length > 0) {
    chain.push(...externalFailoverList(customNodes, false, mode));
  }
  return chain;
}

function isVisionCfModel(model: string): boolean {
  return (
    model.includes("llama-4-scout") ||
    model.includes("mistral-small-3.1") ||
    model.includes("vision")
  );
}

function fallbackCfModels(
  hasImages: boolean,
  mode: ChatCompletionRequest["mode"],
  hasTools = false,
): CandidateRoute[] {
  if (hasImages) {
    return [
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/meta/llama-4-scout-17b-16e-instruct",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/mistralai/mistral-small-3.1-24b-instruct",
      },
    ];
  }
  if (mode === "bebas") {
    return [
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/mistralai/mistral-small-3.1-24b-instruct",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/openai/gpt-oss-120b",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/qwen/qwen2.5-coder-32b-instruct",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/google/gemma-4-26b-a4b-it",
      },
    ];
  }
  if (hasTools) {
    return [
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/qwen/qwen3.8-27b",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/openai/gpt-oss-120b",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/qwen/qwen2.5-coder-32b-instruct",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/google/gemma-4-26b-a4b-it",
      },
      {
        type: "cloudflare",
        provider: "cloudflare",
        model: "@cf/zai-org/glm-4.7-flash",
      },
    ];
  }
  return [
    {
      type: "cloudflare",
      provider: "cloudflare",
      model: "@cf/qwen/qwen2.5-coder-32b-instruct",
    },
    {
      type: "cloudflare",
      provider: "cloudflare",
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    },
    {
      type: "cloudflare",
      provider: "cloudflare",
      model: "@cf/google/gemma-4-26b-a4b-it",
    },
    {
      type: "cloudflare",
      provider: "cloudflare",
      model: "@cf/mistralai/mistral-small-3.1-24b-instruct",
    },
    {
      type: "cloudflare",
      provider: "cloudflare",
      model: "@cf/openai/gpt-oss-120b",
    },
    {
      type: "cloudflare",
      provider: "cloudflare",
      model: "@cf/zai-org/glm-4.7-flash",
    },
    {
      type: "cloudflare",
      provider: "cloudflare",
      model: "@cf/openai/gpt-oss-20b",
    },
  ];
}

function externalFailoverList(
  keys: ProviderKeyEntry[],
  hasImages: boolean,
  mode: ChatCompletionRequest["mode"],
): CandidateRoute[] {
  const order: ProviderId[] = [
    "cerebras",
    "openrouter",
    "gemini",
    "groq",
    "github",
    "venice",
    "huggingface",
    "custom",
  ];
  const primary: CandidateRoute[] = [];
  const secondary: CandidateRoute[] = [];

  for (const p of order) {
    for (const entry of keys.filter((k) => k.provider === p)) {
      const cand = buildExternalCandidate(entry, undefined, hasImages, mode);
      if (cand) primary.push(cand);
      if ((!hasImages || entry.provider === "gemini") && entry.provider !== "cloudflare") {
        const meta = PROVIDER_CATALOG[entry.provider];
        for (const altModel of meta.fallbackModels ?? []) {
          if (cand && altModel !== cand.model) {
            secondary.push({
              type: "external",
              provider: entry.provider,
              model: altModel,
              entry,
            });
          }
        }
      }
    }
  }
  return [...primary, ...secondary];
}

interface CfAiRunner {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

function extractWorkersAiResult(raw: unknown): {
  content: string;
  toolCalls?: unknown[];
  reasoning?: string;
} {
  if (!raw || typeof raw !== "object") {
    return { content: typeof raw === "string" ? raw : "" };
  }
  const rec = raw as Record<string, unknown>;
  if (Array.isArray(rec.choices) && rec.choices.length > 0) {
    const first = rec.choices[0] as Record<string, unknown>;
    const message = (first?.message as Record<string, unknown>) ?? {};
    return {
      content: typeof message.content === "string" ? message.content : "",
      toolCalls: Array.isArray(message.tool_calls) ? message.tool_calls : undefined,
      reasoning:
        typeof message.reasoning_content === "string" ? message.reasoning_content : undefined,
    };
  }
  return {
    content: typeof rec.response === "string" ? rec.response : "",
    toolCalls: Array.isArray(rec.tool_calls) ? rec.tool_calls : undefined,
  };
}

/**
 * Converts Cloudflare Workers AI streaming SSE payloads into strict OpenAI
 * `chat.completion.chunk` SSE events so CLI coding agents stream seamlessly.
 */
function workersAiStreamToOpenAiSse(
  source: ReadableStream<Uint8Array>,
  servedModel: string,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const completionId = `chatcmpl-${crypto.randomUUID().slice(0, 12)}`;
  const created = Math.floor(Date.now() / 1000);
  let buffer = "";
  let sentDone = false;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = source.getReader();
      const pushChunk = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      const finish = () => {
        if (sentDone) return;
        sentDone = true;
        pushChunk({
          id: completionId,
          object: "chat.completion.chunk",
          created,
          model: servedModel,
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
        });
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nlIdx = buffer.indexOf("\n");
          while (nlIdx >= 0) {
            const line = buffer.slice(0, nlIdx).trim();
            buffer = buffer.slice(nlIdx + 1);
            nlIdx = buffer.indexOf("\n");
            if (!line.startsWith("data:")) continue;
            const dataStr = line.slice(5).trim();
            if (!dataStr) continue;
            if (dataStr === "[DONE]") {
              finish();
              continue;
            }
            try {
              const parsed = JSON.parse(dataStr) as Record<string, unknown>;
              if (Array.isArray(parsed.choices)) {
                pushChunk({
                  id: typeof parsed.id === "string" ? parsed.id : completionId,
                  object: "chat.completion.chunk",
                  created: typeof parsed.created === "number" ? parsed.created : created,
                  model: servedModel,
                  choices: parsed.choices,
                });
                continue;
              }
              const textDelta = typeof parsed.response === "string" ? parsed.response : "";
              const reasonDelta =
                typeof parsed.reasoning_content === "string" ? parsed.reasoning_content : "";
              const delta: Record<string, unknown> = {};
              if (textDelta) delta.content = textDelta;
              if (reasonDelta) delta.reasoning_content = reasonDelta;
              if (Array.isArray(parsed.tool_calls)) delta.tool_calls = parsed.tool_calls;
              if (Object.keys(delta).length > 0) {
                pushChunk({
                  id: completionId,
                  object: "chat.completion.chunk",
                  created,
                  model: servedModel,
                  choices: [{ index: 0, delta, finish_reason: null }],
                });
              }
            } catch {
              // Ignore non-JSON heartbeat fragments
            }
          }
        }
        finish();
        controller.close();
      } catch (err) {
        controller.error(err);
      } finally {
        reader.releaseLock();
      }
    },
  });
}

function sanitizeMessagesForProvider(messages: ChatMessage[], provider: ProviderId): ChatMessage[] {
  const out: ChatMessage[] = [];
  const activeToolCallIds = new Set<string>();
  const flattenedToolCallIds = new Set<string>();

  for (const m of messages) {
    if (m.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
      const hasThoughtSig = m.tool_calls.some((tc) => {
        const rec = tc as Record<string, unknown> | null;
        const extra = rec?.extra_content as Record<string, unknown> | undefined;
        const google = extra?.google as Record<string, unknown> | undefined;
        return typeof google?.thought_signature === "string" && google.thought_signature.length > 0;
      });

      if (provider === "gemini" && !hasThoughtSig) {
        activeToolCallIds.clear();
        flattenedToolCallIds.clear();
        const callsText = m.tool_calls
          .map((tc) => {
            const rec = tc as Record<string, unknown> | null;
            if (typeof rec?.id === "string") flattenedToolCallIds.add(rec.id);
            const fn = rec?.function as Record<string, unknown> | undefined;
            const fnName = typeof fn?.name === "string" ? fn.name : "tool";
            const rawArgs =
              typeof fn?.arguments === "string"
                ? fn.arguments.slice(0, 400)
                : JSON.stringify(fn?.arguments ?? {});
            return `${fnName}(${rawArgs})`;
          })
          .join(", ");
        const baseText =
          typeof m.content === "string" && m.content.trim() ? `${m.content.trim()}\n` : "";
        out.push({ role: "assistant", content: `${baseText}[Menjalankan tool: ${callsText}]` });
        continue;
      }

      flattenedToolCallIds.clear();
      activeToolCallIds.clear();
      const cleanedCalls = m.tool_calls.map((tc) => {
        const rec = (
          tc && typeof tc === "object" ? { ...(tc as Record<string, unknown>) } : {}
        ) as Record<string, unknown>;
        if (typeof rec.id === "string") activeToolCallIds.add(rec.id);
        if (provider !== "gemini" && "extra_content" in rec) {
          delete rec.extra_content;
        }
        return rec;
      });
      out.push({ ...m, tool_calls: cleanedCalls });
      continue;
    }

    if (m.role === "tool") {
      const tcId = typeof m.tool_call_id === "string" ? m.tool_call_id : "";
      if (
        flattenedToolCallIds.has(tcId) ||
        (tcId && !activeToolCallIds.has(tcId)) ||
        activeToolCallIds.size === 0
      ) {
        const body = typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "");
        out.push({
          role: "user",
          content: `[Hasil tool ${m.name || "tool"}]:\n${body}`,
        });
        continue;
      }
      out.push(m);
      continue;
    }

    activeToolCallIds.clear();
    flattenedToolCallIds.clear();
    out.push(m);
  }
  return out;
}

function buildOpenAiPayload(
  model: string,
  messages: ChatMessage[],
  req: ChatCompletionRequest,
  provider: ProviderId = "custom",
): Record<string, unknown> {
  const safeMessages = sanitizeMessagesForProvider(messages, provider);
  const payload: Record<string, unknown> = {
    model,
    messages: safeMessages,
    stream: Boolean(req.stream),
  };
  if (typeof req.temperature === "number") payload.temperature = req.temperature;
  const maxTok = req.max_tokens ?? req.max_completion_tokens;
  payload.max_tokens = typeof maxTok === "number" ? maxTok : 8192;
  if (Array.isArray(req.tools) && req.tools.length > 0) {
    payload.tools = req.tools;
    if (req.tool_choice !== undefined) payload.tool_choice = req.tool_choice;
  }
  return payload;
}

export async function handleChatCompletions(
  reqBody: ChatCompletionRequest,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  if (!Array.isArray(reqBody.messages) || reqBody.messages.length === 0) {
    return Response.json({ error: { message: "messages array is required" } }, { status: 400 });
  }

  const [settings, keys] = await Promise.all([getStudioSettings(), getRawProviderKeys()]);
  const hasImages = messagesContainImages(reqBody.messages);
  const hasTools = Array.isArray(reqBody.tools) && reqBody.tools.length > 0;

  let effectiveMode: ResolvedModule = "coding";
  if (reqBody.mode && reqBody.mode !== "auto") {
    effectiveMode = reqBody.mode;
  } else if (reqBody.model === "beli/modul" || reqBody.model === "beli") effectiveMode = "beli";
  else if (reqBody.model === "bebas/android-debug") effectiveMode = "android";
  else if (reqBody.model === "bebas/web-debug") effectiveMode = "web";
  else if (reqBody.model === "bebas/security-audit") effectiveMode = "security";
  else if (reqBody.model === "bebas/browse") effectiveMode = "browse";
  else if (reqBody.model === "bebas/uncensored" || reqBody.model === "bebas/abliterated") {
    effectiveMode = "bebas";
  } else if (reqBody.model === "bebas/deepseek" || reqBody.model === "bebas/reasoning")
    effectiveMode = "reasoning";
  else if (hasImages || reqBody.model === "bebas/vision-coding") effectiveMode = "vision";
  else if (!reqBody.mode || reqBody.mode === "auto" || reqBody.model === "bebas/auto") {
    effectiveMode = classifyAutoMode(reqBody.messages, hasImages, hasTools);
  }

  let workingMessages = reqBody.messages;
  if (effectiveMode === "browse") {
    const queryText = lastUserText(reqBody.messages);
    const browseRes = await runLiveBrowse(queryText);
    if (browseRes.sources.length > 0) {
      const contextBlock = browseRes.sources
        .map((s, idx) => `[${idx + 1}] ${s.title}\nURL: ${s.url}\nRingkasan: ${s.snippet}`)
        .join("\n\n");
      workingMessages = [
        ...reqBody.messages.slice(0, -1),
        {
          role: "user",
          content: `${queryText}\n\n--- HASIL BROWSING WEB LANGSUNG (${browseRes.query}) ---\n${contextBlock}`,
        },
      ];
    }
  }

  const preparedMessages = injectModeSystemPrompt(workingMessages, effectiveMode, {
    coding: settings.codingSystemPrompt,
    android: settings.androidSystemPrompt,
    web: settings.webSystemPrompt,
    security: settings.securitySystemPrompt,
    bebas: settings.bebasSystemPrompt,
  });
  const routingModel =
    reqBody.model === "bebas/auto" || reqBody.model === "bebas/browse" ? undefined : reqBody.model;
  const chain = resolveCandidateChain(
    routingModel,
    hasImages,
    effectiveMode,
    keys,
    settings.autoFailover,
    hasTools,
  );

  const errors: string[] = [];
  let lastRefusalResponse: Response | null = null;
  let cfQuotaExhausted = false;
  const failedEntries = new Map<string, { cooldown: number; err: string }>();
  const flushCooldowns = () => {
    for (const [entryId, info] of failedEntries.entries()) {
      ctx.waitUntil(markProviderUsage(entryId, info.cooldown, info.err));
    }
  };
  let attemptIndex = 0;

  for (const candidate of chain) {
    if (candidate.type === "cloudflare" && cfQuotaExhausted) {
      continue;
    }
    const isFailover = attemptIndex > 0;
    attemptIndex += 1;

    if (candidate.type === "cloudflare") {
      if (!env.AI) {
        errors.push("cloudflare: env.AI binding unavailable");
        continue;
      }
      try {
        const cfMessages = isVisionCfModel(candidate.model)
          ? await normalizeMessagesForWorkersAi(preparedMessages)
          : flattenTextOnlyMessages(preparedMessages);

        const runner = env.AI as unknown as CfAiRunner;
        const cfPayload: Record<string, unknown> = {
          messages: cfMessages,
          stream: Boolean(reqBody.stream),
        };
        if (typeof reqBody.temperature === "number") cfPayload.temperature = reqBody.temperature;
        const maxTok = reqBody.max_tokens ?? reqBody.max_completion_tokens;
        cfPayload.max_tokens = typeof maxTok === "number" ? maxTok : 8192;
        if (Array.isArray(reqBody.tools) && reqBody.tools.length > 0) {
          cfPayload.tools = reqBody.tools;
        }
        if (
          effectiveMode !== "reasoning" &&
          (candidate.model.includes("qwen3.8") || candidate.model.includes("glm-4.7"))
        ) {
          cfPayload.chat_template_kwargs = { enable_thinking: false };
        }

        const result = await runner.run(candidate.model, cfPayload);
        flushCooldowns();
        ctx.waitUntil(
          incrementStats({
            provider: `cloudflare:${candidate.model}`,
            failover: isFailover,
          }),
        );

        if (reqBody.stream && result instanceof ReadableStream) {
          return new Response(workersAiStreamToOpenAiSse(result, candidate.model), {
            status: 200,
            headers: {
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache, no-transform",
              "X-Bebas-Provider": "cloudflare",
              "X-Bebas-Model": candidate.model,
              "X-Bebas-Module": effectiveMode,
              "X-Bebas-Failover": String(isFailover),
            },
          });
        }

        const extracted = extractWorkersAiResult(result);
        const cfContent = extracted.content || extracted.reasoning || "";
        const completion = {
          id: `chatcmpl-${crypto.randomUUID().slice(0, 12)}`,
          object: "chat.completion",
          created: Math.floor(Date.now() / 1000),
          model: candidate.model,
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: cfContent,
                ...(extracted.toolCalls ? { tool_calls: extracted.toolCalls } : {}),
                ...(extracted.reasoning ? { reasoning_content: extracted.reasoning } : {}),
              },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
          bebas_meta: {
            provider: "cloudflare",
            model: candidate.model,
            module: effectiveMode,
            failover: isFailover,
          },
        };
        const cfResp = Response.json(completion, {
          headers: {
            "X-Bebas-Provider": "cloudflare",
            "X-Bebas-Model": candidate.model,
            "X-Bebas-Module": effectiveMode,
            "X-Bebas-Failover": String(isFailover),
          },
        });
        if (
          effectiveMode === "bebas" &&
          attemptIndex < chain.length &&
          isBoilerplateRefusal(cfContent)
        ) {
          lastRefusalResponse = cfResp;
          errors.push(`cloudflare(${candidate.model}): boilerplate_refusal`);
          continue;
        }
        return cfResp;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/\b4006\b|used up|free allocation/i.test(msg)) {
          cfQuotaExhausted = true;
        }
        errors.push(`cloudflare(${candidate.model}): ${msg}`);
        continue;
      }
    }

    // External OpenAI-compatible provider with key rotation/cooldown
    const entry = candidate.entry;
    if (!entry) continue;
    const meta = PROVIDER_CATALOG[candidate.provider as Exclude<ProviderId, "cloudflare">];
    const baseUrl = (entry.baseUrl || meta.baseUrl).replace(/\/+$/, "");
    const url = `${baseUrl}/chat/completions`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (entry.apiKey) headers.Authorization = `Bearer ${entry.apiKey}`;
    if (candidate.provider === "openrouter") {
      headers["HTTP-Referer"] = "https://ai.falahw.my.id";
      headers["X-Title"] = "Bebas AI Studio";
    }

    try {
      const payload = buildOpenAiPayload(
        candidate.model,
        preparedMessages,
        reqBody,
        candidate.provider,
      );
      const upstream = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => "");
        const cooldown =
          upstream.status === 429 || upstream.status === 402
            ? 60_000
            : upstream.status === 400 || upstream.status === 422
              ? 0
              : 15_000;
        if (cooldown > 0) {
          failedEntries.set(entry.id, {
            cooldown,
            err: `HTTP ${upstream.status}: ${errText.slice(0, 120)}`,
          });
        }
        errors.push(`${candidate.provider}(${candidate.model}): HTTP ${upstream.status}`);
        continue;
      }

      failedEntries.delete(entry.id);
      flushCooldowns();
      ctx.waitUntil(
        Promise.all([
          markProviderUsage(entry.id, 0, null),
          incrementStats({
            provider: `${candidate.provider}:${candidate.model}`,
            failover: isFailover,
          }),
        ]),
      );

      if (reqBody.stream && upstream.body) {
        return new Response(upstream.body, {
          status: 200,
          headers: {
            "Content-Type":
              upstream.headers.get("content-type") || "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "X-Bebas-Provider": candidate.provider,
            "X-Bebas-Model": candidate.model,
            "X-Bebas-Module": effectiveMode,
            "X-Bebas-Failover": String(isFailover),
          },
        });
      }

      const data = (await upstream.json()) as {
        choices?: { message?: { content?: string } }[];
        [k: string]: unknown;
      };
      const extContent = data.choices?.[0]?.message?.content || "";
      const extResp = Response.json(
        {
          ...data,
          bebas_meta: {
            provider: candidate.provider,
            model: candidate.model,
            module: effectiveMode,
            failover: isFailover,
          },
        },
        {
          headers: {
            "X-Bebas-Provider": candidate.provider,
            "X-Bebas-Model": candidate.model,
            "X-Bebas-Module": effectiveMode,
            "X-Bebas-Failover": String(isFailover),
          },
        },
      );
      if (
        effectiveMode === "bebas" &&
        attemptIndex < chain.length &&
        isBoilerplateRefusal(extContent)
      ) {
        lastRefusalResponse = extResp;
        errors.push(`${candidate.provider}(${candidate.model}): boilerplate_refusal`);
        continue;
      }
      return extResp;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failedEntries.set(entry.id, { cooldown: 20_000, err: msg.slice(0, 120) });
      errors.push(`${candidate.provider}(${candidate.model}): ${msg}`);
    }
  }

  flushCooldowns();
  if (lastRefusalResponse) {
    return lastRefusalResponse;
  }
  console.error(JSON.stringify({ event: "all_providers_failed", errors }));
  return Response.json(
    {
      error: {
        message: "Semua provider dalam pool gagal atau mencapai limit sementara.",
        details: errors,
      },
    },
    { status: 502 },
  );
}

export async function testProviderEntry(
  entry: ProviderKeyEntry,
  env: Env,
): Promise<{ ok: boolean; status: number; detail: string; latencyMs: number }> {
  const start = Date.now();
  if (entry.provider === "huggingface") {
    const r = await fetch("https://huggingface.co/api/whoami-v2", {
      headers: { Authorization: `Bearer ${entry.apiKey}` },
    });
    const text = await r.text();
    return {
      ok: r.ok,
      status: r.status,
      detail: r.ok ? text.slice(0, 140) : `HTTP ${r.status}: ${text.slice(0, 120)}`,
      latencyMs: Date.now() - start,
    };
  }

  if (entry.provider === "cloudflare") {
    const runner = env.AI as unknown as CfAiRunner;
    await runner.run("@cf/qwen/qwen2.5-coder-32b-instruct", {
      messages: [{ role: "user", content: "Reply with: ok" }],
      max_tokens: 8,
    });
    return { ok: true, status: 200, detail: "Workers AI active", latencyMs: Date.now() - start };
  }

  const meta = PROVIDER_CATALOG[entry.provider];
  const baseUrl = (entry.baseUrl || meta.baseUrl).replace(/\/+$/, "");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (entry.apiKey) headers.Authorization = `Bearer ${entry.apiKey}`;
  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: entry.defaultModel || meta.defaultModel,
      messages: [{ role: "user", content: "Reply with only: OK" }],
      max_tokens: 10,
    }),
  });
  const bodyText = await resp.text();
  return {
    ok: resp.ok,
    status: resp.status,
    detail: resp.ok ? "Koneksi aktif & siap" : `HTTP ${resp.status}: ${bodyText.slice(0, 160)}`,
    latencyMs: Date.now() - start,
  };
}
