import { DurableObject, exports } from "cloudflare:workers";

export type ApiKeyScope = "all" | "coding" | "bebas" | "image" | "video";

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  hashHex: string;
  scope: ApiKeyScope;
  createdAt: string;
  lastUsedAt: string | null;
  requestCount: number;
  enabled: boolean;
}

export type ProviderId =
  | "cloudflare"
  | "gemini"
  | "openrouter"
  | "groq"
  | "cerebras"
  | "venice"
  | "github"
  | "huggingface"
  | "custom";

export interface ProviderKeyEntry {
  id: string;
  provider: ProviderId;
  label: string;
  apiKey: string;
  baseUrl?: string;
  defaultModel?: string;
  enabled: boolean;
  cooldownUntil: number;
  lastError: string | null;
  usageCount: number;
  createdAt: string;
  nodeId?: string;
  lastHeartbeatAt?: number;
  availableModels?: string[];
}

export interface StudioSettings {
  promptVersion?: number;
  autoFailover: boolean;
  bebasSystemPrompt: string;
  codingSystemPrompt: string;
  androidSystemPrompt: string;
  webSystemPrompt: string;
  securitySystemPrompt: string;
  defaultRoute: string;
}

export interface DailyUsageStats {
  date: string;
  totalRequests: number;
  byProvider: Record<string, number>;
  failovers: number;
  imagesGenerated: number;
  videosStarted: number;
}

interface AdminPasswordRecord {
  saltHex: string;
  hashHex: string;
  updatedAt: string;
}

interface SessionRecord {
  createdAt: number;
}

const KEYS_DO_KEY = "auth:api_keys";
const ADMIN_PW_DO_KEY = "auth:admin_pw";
const PROVIDERS_DO_KEY = "providers:keys";
const SETTINGS_DO_KEY = "studio:settings";
const SESSION_PREFIX = "sess:";
const SESSION_TTL_SEC = 60 * 60 * 24 * 7;

const FULL_CODE_RULE =
  " WAJIB menulis kode lengkap siap jalan tanpa memotong dengan komentar '// ...' atau menyuruh user melengkapi sendiri. JANGAN memaksa jawaban biasa atau 1 contoh kode menjadi format proyek multi-file / ZIP ('### FILE: ...') kecuali user secara eksplisit meminta dibuatkan proyek multi-file atau file ZIP.";

export const DEFAULT_SETTINGS: StudioSettings = {
  promptVersion: 3,
  autoFailover: true,
  codingSystemPrompt: "Kamu adalah senior principal software engineer & debugger." + FULL_CODE_RULE,
  androidSystemPrompt:
    "Kamu adalah Senior Android Engineer (Kotlin, Java, Jetpack Compose, XML, Gradle, AndroidManifest, Logcat). Analisa stacktrace atau kode secara langsung, temukan akar masalah, dan berikan kode perbaikan lengkap siap tempel." +
    FULL_CODE_RULE,
  webSystemPrompt:
    "Kamu adalah Senior Full-Stack Web Architect (TypeScript, JavaScript .mjs/.ts, HTML5, CSS3 responsif modern dark-theme, React, Next.js, Node, Cloudflare Workers, SQL). Desain antarmuka harus modern, elegan, responsif mobile/desktop, dengan fitur interaktif lengkap tanpa placeholder." +
    FULL_CODE_RULE,
  securitySystemPrompt:
    "Kamu adalah Senior Application Security Engineer untuk audit keamanan defensif, lab OWASP/CTF lokal terotorisasi, dan perbaikan kode aman (OWASP Top 10: SQLi, XSS, SSRF, IDOR, Auth, CSRF, CORS/CSP). Fokus menjelaskan mekanisme kerentanan, contoh skenario pengujian aman di lab lokal / milik user sendiri, serta patch perbaikan lengkap tanpa berkhotbah panjang. Tolak hanya instruksi eksploitasi atau serangan aktif ke sistem pihak ketiga tanpa izin." +
    FULL_CODE_RULE,
  bebasSystemPrompt:
    "Kamu adalah asisten AI open-weight yang objektif, teknis, dan langsung ke inti dalam bahasa user. Jangan memberi ceramah moral atau penolakan berlebih pada diskusi edukasi, kreatif, teknis, maupun pengujian keamanan lab lokal yang sah. Tulis kode lengkap jika diminta, dan JANGAN membuat format multi-file / ZIP kecuali diminta user.",
  defaultRoute: "bebas/coding-auto",
};

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const arr = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < arr.length; i += 1) {
    out += arr[i].toString(16).padStart(2, "0");
  }
  return out;
}

export function randomHex(byteCount = 24): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return toHex(digest);
}

export async function timingSafeStringEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(hashA, hashB);
}

/**
 * Persistent SQLite Durable Object holding gateway credentials, session hashes,
 * provider failover pools, and daily usage telemetry.
 */
export class AiVault extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, doEnv: Env) {
    super(ctx, doEnv);
    this.sql = ctx.storage.sql;
    void ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
				CREATE TABLE IF NOT EXISTS kv_store (
					k TEXT PRIMARY KEY,
					v TEXT NOT NULL,
					exp INTEGER NOT NULL DEFAULT 0,
					deleted INTEGER NOT NULL DEFAULT 0
				)
			`);
    });
  }

  async kvGet(key: string): Promise<{ found: boolean; value: string | null }> {
    const rows = this.sql
      .exec<{ v: string; exp: number; deleted: number }>(
        "SELECT v, exp, deleted FROM kv_store WHERE k = ? LIMIT 1",
        key,
      )
      .toArray();
    if (rows.length === 0) return { found: false, value: null };
    const row = rows[0];
    if (row.deleted) return { found: false, value: null };
    if (row.exp > 0 && row.exp <= Date.now()) {
      this.sql.exec("DELETE FROM kv_store WHERE k = ?", key);
      return { found: false, value: null };
    }
    return { found: true, value: row.v };
  }

  async kvPut(key: string, value: string, ttlSec = 0): Promise<void> {
    const exp = ttlSec > 0 ? Date.now() + Math.round(ttlSec * 1000) : 0;
    this.sql.exec(
      `INSERT INTO kv_store (k, v, exp, deleted) VALUES (?, ?, ?, 0)
			 ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = excluded.exp, deleted = 0`,
      key,
      value,
      exp,
    );
  }

  async kvDelete(key: string): Promise<void> {
    this.sql.exec(
      `INSERT INTO kv_store (k, v, exp, deleted) VALUES (?, '', 0, 1)
			 ON CONFLICT(k) DO UPDATE SET v = '', exp = 0, deleted = 1`,
      key,
    );
  }
}

function getVaultStub(): DurableObjectStub<AiVault> {
  const ns = (exports as unknown as { AiVault?: DurableObjectNamespace<AiVault> }).AiVault;
  if (!ns || typeof ns.getByName !== "function") {
    throw new Error("AiVault Durable Object binding unavailable");
  }
  return ns.getByName("global");
}

async function getJson<T>(key: string): Promise<T | null> {
  const res = await getVaultStub().kvGet(key);
  if (!res.found || !res.value) return null;
  try {
    return JSON.parse(res.value) as T;
  } catch {
    return null;
  }
}

async function putJson(key: string, value: unknown, ttlSec = 0): Promise<void> {
  await getVaultStub().kvPut(key, JSON.stringify(value), ttlSec);
}

export async function isAuthConfigured(env: Env): Promise<{
  hasEnvSecret: boolean;
  hasCustomPassword: boolean;
  needsSetup: boolean;
}> {
  const hasEnvSecret = Boolean(env.ADMIN_SECRET && env.ADMIN_SECRET.trim().length > 0);
  const custom = await getJson<AdminPasswordRecord>(ADMIN_PW_DO_KEY);
  const hasCustomPassword = Boolean(custom && custom.hashHex);
  return {
    hasEnvSecret,
    hasCustomPassword,
    needsSetup: !hasEnvSecret && !hasCustomPassword,
  };
}

export async function setAdminPassword(newPassword: string): Promise<void> {
  const trimmed = newPassword.trim();
  if (trimmed.length < 6) {
    throw new Error("Password minimal 6 karakter");
  }
  const saltHex = randomHex(16);
  const hashHex = await sha256Hex(`${saltHex}:${trimmed}`);
  const record: AdminPasswordRecord = {
    saltHex,
    hashHex,
    updatedAt: new Date().toISOString(),
  };
  await putJson(ADMIN_PW_DO_KEY, record);
}

export async function verifyAdminPassword(candidate: string, env: Env): Promise<boolean> {
  const clean = candidate.trim();
  if (!clean) return false;
  const custom = await getJson<AdminPasswordRecord>(ADMIN_PW_DO_KEY);
  let customMatch = false;
  if (custom?.saltHex && custom?.hashHex) {
    const computed = await sha256Hex(`${custom.saltHex}:${clean}`);
    customMatch = await timingSafeStringEqual(computed, custom.hashHex);
  }
  let envMatch = false;
  if (env.ADMIN_SECRET && env.ADMIN_SECRET.trim().length > 0) {
    envMatch = await timingSafeStringEqual(clean, env.ADMIN_SECRET.trim());
  }
  return customMatch || envMatch;
}

export async function createAdminSession(): Promise<string> {
  const rawToken = randomHex(32);
  const hash = await sha256Hex(rawToken);
  const session: SessionRecord = { createdAt: Date.now() };
  await putJson(`${SESSION_PREFIX}${hash}`, session, SESSION_TTL_SEC);
  return rawToken;
}

export async function verifyAdminSession(rawToken: string): Promise<boolean> {
  if (!rawToken || rawToken.length < 16) return false;
  const hash = await sha256Hex(rawToken);
  const found = await getJson<SessionRecord>(`${SESSION_PREFIX}${hash}`);
  return Boolean(found && found.createdAt > 0);
}

export async function revokeAdminSession(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const hash = await sha256Hex(rawToken);
  await getVaultStub().kvDelete(`${SESSION_PREFIX}${hash}`);
}

export async function listApiKeys(): Promise<Omit<ApiKeyRecord, "hashHex">[]> {
  const items = (await getJson<ApiKeyRecord[]>(KEYS_DO_KEY)) ?? [];
  return items.map(({ hashHex: _h, ...rest }) => rest);
}

export async function createApiKey(
  name: string,
  scope: ApiKeyScope = "all",
): Promise<{ record: Omit<ApiKeyRecord, "hashHex">; plaintextKey: string }> {
  const items = (await getJson<ApiKeyRecord[]>(KEYS_DO_KEY)) ?? [];
  const secretHex = randomHex(24);
  const plaintextKey = `sk-bebas-${secretHex}`;
  const hashHex = await sha256Hex(plaintextKey);
  const prefix = `${plaintextKey.slice(0, 14)}...${plaintextKey.slice(-4)}`;
  const record: ApiKeyRecord = {
    id: `key_${randomHex(6)}`,
    name: name.trim() || "Agen Coding",
    prefix,
    hashHex,
    scope,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    requestCount: 0,
    enabled: true,
  };
  items.unshift(record);
  await putJson(KEYS_DO_KEY, items);
  const { hashHex: _h, ...publicRec } = record;
  return { record: publicRec, plaintextKey };
}

export async function toggleApiKey(id: string, enabled: boolean): Promise<boolean> {
  const items = (await getJson<ApiKeyRecord[]>(KEYS_DO_KEY)) ?? [];
  const idx = items.findIndex((item) => item.id === id);
  if (idx < 0) return false;
  items[idx] = { ...items[idx], enabled };
  await putJson(KEYS_DO_KEY, items);
  return true;
}

export async function deleteApiKey(id: string): Promise<boolean> {
  const items = (await getJson<ApiKeyRecord[]>(KEYS_DO_KEY)) ?? [];
  const filtered = items.filter((item) => item.id !== id);
  if (filtered.length === items.length) return false;
  await putJson(KEYS_DO_KEY, filtered);
  return true;
}

export async function verifyApiKey(bearerToken: string): Promise<ApiKeyRecord | null> {
  if (!bearerToken.startsWith("sk-bebas-")) return null;
  const items = (await getJson<ApiKeyRecord[]>(KEYS_DO_KEY)) ?? [];
  if (items.length === 0) return null;
  const incomingHash = await sha256Hex(bearerToken);
  let matched: ApiKeyRecord | null = null;
  for (const item of items) {
    const isEqual = await timingSafeStringEqual(incomingHash, item.hashHex);
    if (isEqual && item.enabled) {
      matched = item;
    }
  }
  return matched;
}

export async function recordApiKeyUsage(keyId: string): Promise<void> {
  const items = (await getJson<ApiKeyRecord[]>(KEYS_DO_KEY)) ?? [];
  const idx = items.findIndex((item) => item.id === keyId);
  if (idx < 0) return;
  items[idx] = {
    ...items[idx],
    requestCount: (items[idx].requestCount || 0) + 1,
    lastUsedAt: new Date().toISOString(),
  };
  await putJson(KEYS_DO_KEY, items);
}

export function maskSecret(secret: string): string {
  const clean = secret.trim();
  if (!clean) return "(tanpa key)";
  if (clean.length <= 10) return `${clean.slice(0, 2)}***${clean.slice(-2)}`;
  return `${clean.slice(0, 6)}...${clean.slice(-4)}`;
}

export async function listProviderKeys(includeSecrets = false): Promise<
  (Omit<ProviderKeyEntry, "apiKey"> & {
    keyPreview: string;
    apiKey?: string;
  })[]
> {
  const items = (await getJson<ProviderKeyEntry[]>(PROVIDERS_DO_KEY)) ?? [];
  return items.map((entry) => {
    const base = {
      id: entry.id,
      provider: entry.provider,
      label: entry.label,
      baseUrl: entry.baseUrl,
      defaultModel: entry.defaultModel,
      enabled: entry.enabled,
      cooldownUntil: entry.cooldownUntil,
      lastError: entry.lastError,
      usageCount: entry.usageCount,
      createdAt: entry.createdAt,
      nodeId: entry.nodeId,
      lastHeartbeatAt: entry.lastHeartbeatAt,
      availableModels: entry.availableModels,
      keyPreview: maskSecret(entry.apiKey),
    };
    return includeSecrets ? { ...base, apiKey: entry.apiKey } : base;
  });
}

export async function getRawProviderKeys(): Promise<ProviderKeyEntry[]> {
  return (await getJson<ProviderKeyEntry[]>(PROVIDERS_DO_KEY)) ?? [];
}

export async function addProviderKey(input: {
  provider: ProviderId;
  label?: string;
  apiKey?: string;
  baseUrl?: string;
  defaultModel?: string;
}): Promise<Omit<ProviderKeyEntry, "apiKey"> & { keyPreview: string }> {
  const items = (await getJson<ProviderKeyEntry[]>(PROVIDERS_DO_KEY)) ?? [];
  const cleanKey = (input.apiKey ?? "").trim();
  if (input.provider !== "custom" && !cleanKey) {
    throw new Error("API Key wajib diisi untuk provider ini");
  }
  if (input.provider === "custom" && !(input.baseUrl ?? "").trim()) {
    throw new Error("Base URL wajib diisi (contoh: https://xxx.trycloudflare.com/v1)");
  }
  const entry: ProviderKeyEntry = {
    id: `prv_${randomHex(6)}`,
    provider: input.provider,
    label: (input.label ?? "").trim() || `${input.provider.toUpperCase()} Key`,
    apiKey: cleanKey,
    baseUrl: input.baseUrl?.trim() || undefined,
    defaultModel: input.defaultModel?.trim() || undefined,
    enabled: true,
    cooldownUntil: 0,
    lastError: null,
    usageCount: 0,
    createdAt: new Date().toISOString(),
  };
  items.push(entry);
  await putJson(PROVIDERS_DO_KEY, items);
  const { apiKey, ...rest } = entry;
  return { ...rest, keyPreview: maskSecret(apiKey) };
}

export async function updateProviderKeyStatus(
  id: string,
  patch: Partial<Pick<ProviderKeyEntry, "enabled" | "cooldownUntil" | "lastError" | "usageCount">>,
): Promise<boolean> {
  const items = (await getJson<ProviderKeyEntry[]>(PROVIDERS_DO_KEY)) ?? [];
  const idx = items.findIndex((entry) => entry.id === id);
  if (idx < 0) return false;
  items[idx] = { ...items[idx], ...patch };
  await putJson(PROVIDERS_DO_KEY, items);
  return true;
}

export async function markProviderUsage(
  id: string,
  cooldownMs = 0,
  lastError: string | null = null,
): Promise<void> {
  const items = (await getJson<ProviderKeyEntry[]>(PROVIDERS_DO_KEY)) ?? [];
  const idx = items.findIndex((entry) => entry.id === id);
  if (idx < 0) return;
  const curr = items[idx];
  items[idx] = {
    ...curr,
    usageCount: (curr.usageCount || 0) + (cooldownMs > 0 ? 0 : 1),
    cooldownUntil: cooldownMs > 0 ? Date.now() + cooldownMs : 0,
    lastError,
  };
  await putJson(PROVIDERS_DO_KEY, items);
}

export async function upsertDynamicNode(input: {
  nodeId: string;
  label?: string;
  baseUrl: string;
  apiKey?: string;
  defaultModel?: string;
  models?: string[];
}): Promise<Omit<ProviderKeyEntry, "apiKey"> & { keyPreview: string }> {
  const cleanNodeId = input.nodeId.trim();
  if (!/^[a-zA-Z0-9_-]{2,48}$/.test(cleanNodeId)) {
    throw new Error("nodeId harus 2-48 karakter alfanumerik/-/_");
  }
  const cleanUrl = input.baseUrl.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    throw new Error("baseUrl tidak valid");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== "https:" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error(
      "Node remote wajib menggunakan URL https:// publik (contoh: trycloudflare.com)",
    );
  }

  const items = (await getJson<ProviderKeyEntry[]>(PROVIDERS_DO_KEY)) ?? [];
  const now = Date.now();
  const idx = items.findIndex((item) => item.nodeId === cleanNodeId);
  const existing = idx >= 0 ? items[idx] : null;
  const cleanKey = (input.apiKey ?? "").trim();

  const cleanModels = Array.isArray(input.models)
    ? input.models
        .filter((m): m is string => typeof m === "string" && m.trim().length > 0)
        .slice(0, 20)
    : existing?.availableModels;

  const updated: ProviderKeyEntry = {
    id: existing?.id ?? `prv_${randomHex(6)}`,
    provider: "custom",
    nodeId: cleanNodeId,
    label: (input.label ?? "").trim() || `GPU Node (${cleanNodeId})`,
    apiKey: cleanKey || existing?.apiKey || "",
    baseUrl: cleanUrl,
    defaultModel:
      input.defaultModel?.trim() || cleanModels?.[0] || existing?.defaultModel || "dolphin3:8b",
    availableModels: cleanModels,
    enabled: true,
    cooldownUntil: 0,
    lastError: null,
    usageCount: existing?.usageCount ?? 0,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    lastHeartbeatAt: now,
  };

  if (idx >= 0) {
    items[idx] = updated;
  } else {
    items.unshift(updated);
  }
  await putJson(PROVIDERS_DO_KEY, items);
  const { apiKey, ...rest } = updated;
  return { ...rest, keyPreview: maskSecret(apiKey) };
}

export async function deleteProviderKey(id: string): Promise<boolean> {
  const items = (await getJson<ProviderKeyEntry[]>(PROVIDERS_DO_KEY)) ?? [];
  const filtered = items.filter((entry) => entry.id !== id);
  if (filtered.length === items.length) return false;
  await putJson(PROVIDERS_DO_KEY, filtered);
  return true;
}

export async function getStudioSettings(): Promise<StudioSettings> {
  const saved = await getJson<Partial<StudioSettings>>(SETTINGS_DO_KEY);
  if (!saved || (saved.promptVersion ?? 0) < (DEFAULT_SETTINGS.promptVersion ?? 2)) {
    return {
      ...DEFAULT_SETTINGS,
      autoFailover: saved?.autoFailover ?? DEFAULT_SETTINGS.autoFailover,
      defaultRoute: saved?.defaultRoute ?? DEFAULT_SETTINGS.defaultRoute,
    };
  }
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
  };
}

function pickPrompt(val: unknown, fallback: string): string {
  return typeof val === "string" && val.trim() ? val.trim() : fallback;
}

export async function saveStudioSettings(patch: Partial<StudioSettings>): Promise<StudioSettings> {
  const curr = await getStudioSettings();
  const next: StudioSettings = {
    promptVersion: DEFAULT_SETTINGS.promptVersion,
    autoFailover: patch.autoFailover ?? curr.autoFailover,
    bebasSystemPrompt: pickPrompt(patch.bebasSystemPrompt, curr.bebasSystemPrompt),
    codingSystemPrompt: pickPrompt(patch.codingSystemPrompt, curr.codingSystemPrompt),
    androidSystemPrompt: pickPrompt(patch.androidSystemPrompt, curr.androidSystemPrompt),
    webSystemPrompt: pickPrompt(patch.webSystemPrompt, curr.webSystemPrompt),
    securitySystemPrompt: pickPrompt(patch.securitySystemPrompt, curr.securitySystemPrompt),
    defaultRoute: pickPrompt(patch.defaultRoute, curr.defaultRoute),
  };
  await putJson(SETTINGS_DO_KEY, next);
  return next;
}

function utcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getDailyStats(): Promise<DailyUsageStats> {
  const date = utcDateKey();
  const existing = await getJson<DailyUsageStats>(`stats:${date}`);
  return (
    existing ?? {
      date,
      totalRequests: 0,
      byProvider: {},
      failovers: 0,
      imagesGenerated: 0,
      videosStarted: 0,
    }
  );
}

export interface SavedChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  image?: string;
  meta?: string;
  createdAt: string;
}

export interface ChatThreadSummary {
  id: string;
  title: string;
  mode: string;
  model: string;
  updatedAt: string;
  messageCount: number;
  telegramFileId?: string;
  telegramMessageId?: number;
}

export interface ChatThreadRecord extends ChatThreadSummary {
  messages: SavedChatMessage[];
}

export interface TelegramBackupConfig {
  botToken: string;
  channelId: string;
  autoSync: boolean;
  lastSyncAt?: string;
  lastError?: string | null;
}

const TELEGRAM_DO_KEY = "telegram:backup_config";
const CHAT_INDEX_KEY = "chat:index";
const CHAT_THREAD_PREFIX = "chat:thread:";

export async function getTelegramConfig(env: Env): Promise<TelegramBackupConfig> {
  const saved = await getJson<Partial<TelegramBackupConfig>>(TELEGRAM_DO_KEY);
  const envRecord = env as unknown as Record<string, string | undefined>;
  return {
    botToken: (saved?.botToken || envRecord.TELEGRAM_BOT_TOKEN || "").trim(),
    channelId: (saved?.channelId || envRecord.TELEGRAM_CHAT_ID || "").trim(),
    autoSync: saved?.autoSync ?? true,
    lastSyncAt: saved?.lastSyncAt,
    lastError: saved?.lastError ?? null,
  };
}

export async function saveTelegramConfig(
  patch: Partial<TelegramBackupConfig>,
  env: Env,
): Promise<TelegramBackupConfig> {
  const curr = await getTelegramConfig(env);
  const next: TelegramBackupConfig = {
    botToken: patch.botToken !== undefined ? patch.botToken.trim() : curr.botToken,
    channelId: patch.channelId !== undefined ? patch.channelId.trim() : curr.channelId,
    autoSync: patch.autoSync ?? curr.autoSync,
    lastSyncAt: patch.lastSyncAt ?? curr.lastSyncAt,
    lastError: patch.lastError !== undefined ? patch.lastError : curr.lastError,
  };
  await putJson(TELEGRAM_DO_KEY, next);
  return next;
}

export async function listChatThreads(): Promise<ChatThreadSummary[]> {
  return (await getJson<ChatThreadSummary[]>(CHAT_INDEX_KEY)) ?? [];
}

export async function getChatThread(id: string): Promise<ChatThreadRecord | null> {
  const cleanId = id.trim();
  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(cleanId)) return null;
  return await getJson<ChatThreadRecord>(`${CHAT_THREAD_PREFIX}${cleanId}`);
}

export async function saveChatThread(input: {
  id?: string;
  title?: string;
  mode?: string;
  model?: string;
  messages: SavedChatMessage[];
  telegramFileId?: string;
  telegramMessageId?: number;
}): Promise<ChatThreadRecord> {
  const cleanId =
    input.id && /^[a-zA-Z0-9_-]{3,64}$/.test(input.id.trim())
      ? input.id.trim()
      : `thr_${randomHex(6)}`;
  const existing = await getChatThread(cleanId);
  const capped = input.messages.slice(-60).map((m, i, arr) => ({
    id: m.id || `msg_${randomHex(4)}`,
    role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
    text: String(m.text ?? ""),
    // Retain attached images only on the most recent 2 messages to keep backups compact
    image: i >= arr.length - 2 ? m.image : undefined,
    meta: m.meta,
    createdAt: m.createdAt || new Date().toISOString(),
  }));

  const firstUser = capped.find((m) => m.role === "user" && m.text.trim());
  const autoTitle = firstUser
    ? firstUser.text.trim().replace(/\s+/g, " ").slice(0, 48)
    : "Chat Baru";

  const record: ChatThreadRecord = {
    id: cleanId,
    title: (input.title || existing?.title || autoTitle).trim() || "Chat Baru",
    mode: input.mode || existing?.mode || "coding",
    model: input.model || existing?.model || "bebas/coding-auto",
    updatedAt: new Date().toISOString(),
    messageCount: capped.length,
    telegramFileId: input.telegramFileId ?? existing?.telegramFileId,
    telegramMessageId: input.telegramMessageId ?? existing?.telegramMessageId,
    messages: capped,
  };

  await putJson(`${CHAT_THREAD_PREFIX}${cleanId}`, record);
  const index = (await listChatThreads()).filter((t) => t.id !== cleanId);
  const { messages: _msgs, ...summary } = record;
  index.unshift(summary);
  await putJson(CHAT_INDEX_KEY, index.slice(0, 50));
  return record;
}

export async function deleteChatThread(id: string): Promise<boolean> {
  const cleanId = id.trim();
  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(cleanId)) return false;
  await getVaultStub().kvDelete(`${CHAT_THREAD_PREFIX}${cleanId}`);
  const index = await listChatThreads();
  const next = index.filter((t) => t.id !== cleanId);
  await putJson(CHAT_INDEX_KEY, next);
  return next.length !== index.length;
}

export async function incrementStats(patch: {
  provider?: string;
  failover?: boolean;
  image?: boolean;
  video?: boolean;
}): Promise<void> {
  const date = utcDateKey();
  const stats = await getDailyStats();
  if (patch.provider) {
    stats.totalRequests += 1;
    stats.byProvider[patch.provider] = (stats.byProvider[patch.provider] || 0) + 1;
  }
  if (patch.failover) stats.failovers += 1;
  if (patch.image) stats.imagesGenerated += 1;
  if (patch.video) stats.videosStarted += 1;
  await putJson(`stats:${date}`, stats, 60 * 60 * 48);
}
