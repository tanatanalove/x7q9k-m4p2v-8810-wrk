import { buildCloudVmScript, buildColabNotebookJson } from "./colabTemplate";
import { handleMcpRequest } from "./mcp";
import {
  handleImageGeneration,
  isAllowedVideoProxyUrl,
  pollVideoGeneration,
  startVideoGeneration,
  streamVideoGeneration,
  type VideoEngineId,
} from "./media";
import {
  buildDynamicModelsList,
  BUILTIN_MODELS,
  handleChatCompletions,
  PROVIDER_CATALOG,
  testProviderEntry,
  type ChatCompletionRequest,
} from "./providers";
import {
  AiVault,
  addProviderKey,
  createAdminSession,
  createApiKey,
  deleteApiKey,
  deleteChatThread,
  deleteProviderKey,
  getChatThread,
  getDailyStats,
  getRawProviderKeys,
  getStudioSettings,
  getTelegramConfig,
  isAuthConfigured,
  listApiKeys,
  listChatThreads,
  listProviderKeys,
  maskSecret,
  revokeAdminSession,
  recordApiKeyUsage,
  saveChatThread,
  saveStudioSettings,
  saveTelegramConfig,
  setAdminPassword,
  toggleApiKey,
  updateProviderKeyStatus,
  upsertDynamicNode,
  verifyAdminPassword,
  verifyAdminSession,
  verifyApiKey,
  type ApiKeyScope,
  type ProviderId,
  type SavedChatMessage,
} from "./store";
import {
  restoreThreadFromTelegramFileId,
  syncThreadToTelegram,
  testTelegramChannel,
} from "./telegram";
import { renderStudioHtml } from "./ui";

export { AiVault };

const SESSION_COOKIE = "bebas_ai_session";

function parseCookie(header: string | null, name: string): string {
  if (!header) return "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return "";
}

function buildSessionCookieHeader(token: string, requestUrl: string, maxAgeSec: number): string {
  const isHttps = new URL(requestUrl).protocol === "https:";
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

function extractBearerToken(request: Request): string {
  const auth = request.headers.get("Authorization") ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return (request.headers.get("x-api-key") ?? "").trim();
}

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key",
    "Access-Control-Max-Age": "86400",
  };
}

function withCors(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(corsHeaders(request))) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function isAdminSessionAuthed(request: Request, env: Env): Promise<boolean> {
  const cookieTok = parseCookie(request.headers.get("Cookie"), SESSION_COOKIE);
  if (cookieTok && (await verifyAdminSession(cookieTok))) {
    return true;
  }
  const bearer = extractBearerToken(request);
  if (bearer && (await verifyAdminPassword(bearer, env))) {
    return true;
  }
  return false;
}

async function authenticateOpenAiRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<{ ok: boolean; keyId?: string }> {
  const token = extractBearerToken(request);
  if (!token) return { ok: false };
  if (token.startsWith("sk-bebas-")) {
    const matched = await verifyApiKey(token);
    if (!matched) return { ok: false };
    ctx.waitUntil(recordApiKeyUsage(matched.id));
    return { ok: true, keyId: matched.id };
  }
  const isAdmin = await verifyAdminPassword(token, env);
  return { ok: isAdmin };
}

async function readJsonBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (method === "OPTIONS" && path.startsWith("/v1/")) {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    try {
      if (path === "/health") {
        return Response.json({
          ok: true,
          service: "bebas-ai",
          aiBinding: Boolean(env.AI),
          timestamp: new Date().toISOString(),
        });
      }

      if (path === "/" && method === "GET") {
        return new Response(renderStudioHtml(), {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      }

      // ===================== AUTH ROUTES =====================
      if (path === "/api/auth/status" && method === "GET") {
        const [authenticated, authState] = await Promise.all([
          isAdminSessionAuthed(request, env),
          isAuthConfigured(env),
        ]);
        return Response.json({
          ok: true,
          authenticated,
          needsSetup: authState.needsSetup,
        });
      }

      if (path === "/api/auth/setup" && method === "POST") {
        const authState = await isAuthConfigured(env);
        if (!authState.needsSetup) {
          return Response.json(
            { error: "Password admin sudah dikonfigurasi. Gunakan halaman login." },
            { status: 409 },
          );
        }
        const body = await readJsonBody<{ password?: string }>(request);
        if (!body?.password || body.password.trim().length < 6) {
          return Response.json({ error: "Password minimal 6 karakter" }, { status: 400 });
        }
        await setAdminPassword(body.password);
        const session = await createAdminSession();
        return Response.json(
          { ok: true },
          {
            headers: {
              "Set-Cookie": buildSessionCookieHeader(session, request.url, 60 * 60 * 24 * 7),
            },
          },
        );
      }

      if (path === "/api/auth/login" && method === "POST") {
        const body = await readJsonBody<{ password?: string }>(request);
        const valid = body?.password ? await verifyAdminPassword(body.password, env) : false;
        if (!valid) {
          return Response.json({ error: "Password salah" }, { status: 401 });
        }
        const session = await createAdminSession();
        return Response.json(
          { ok: true },
          {
            headers: {
              "Set-Cookie": buildSessionCookieHeader(session, request.url, 60 * 60 * 24 * 7),
            },
          },
        );
      }

      if (path === "/api/auth/logout" && method === "POST") {
        const cookieTok = parseCookie(request.headers.get("Cookie"), SESSION_COOKIE);
        if (cookieTok) await revokeAdminSession(cookieTok);
        return Response.json(
          { ok: true },
          { headers: { "Set-Cookie": buildSessionCookieHeader("", request.url, 0) } },
        );
      }

      if (path === "/mcp" && method === "POST") {
        const auth = await authenticateOpenAiRequest(request, env, ctx);
        if (!auth.ok) {
          return withCors(
            Response.json({ error: { message: "Invalid API key" } }, { status: 401 }),
            request,
          );
        }
        return withCors(await handleMcpRequest(request, env, ctx), request);
      }

      if (path === "/api/nodes/heartbeat" && method === "POST") {
        const auth = await authenticateOpenAiRequest(request, env, ctx);
        if (!auth.ok) {
          return Response.json({ error: { message: "Invalid API key" } }, { status: 401 });
        }
        const body = await readJsonBody<{
          nodeId?: string;
          label?: string;
          baseUrl?: string;
          apiKey?: string;
          defaultModel?: string;
          models?: string[];
        }>(request);
        if (!body?.nodeId || !body?.baseUrl) {
          return Response.json(
            { error: { message: "nodeId dan baseUrl wajib diisi" } },
            { status: 400 },
          );
        }
        try {
          const provider = await upsertDynamicNode({
            nodeId: body.nodeId,
            label: body.label,
            baseUrl: body.baseUrl,
            apiKey: body.apiKey,
            defaultModel: body.defaultModel,
            models: body.models,
          });
          return Response.json({ ok: true, provider });
        } catch (err) {
          return Response.json(
            { error: { message: err instanceof Error ? err.message : "Heartbeat ditolak" } },
            { status: 400 },
          );
        }
      }

      // ===================== OPENAI GATEWAY (/v1/*) =====================
      if (path === "/v1/models" && method === "GET") {
        const auth = await authenticateOpenAiRequest(request, env, ctx);
        if (!auth.ok) {
          return withCors(
            Response.json({ error: { message: "Invalid API key" } }, { status: 401 }),
            request,
          );
        }
        const providers = await listProviderKeys(false);
        const merged = [...BUILTIN_MODELS, ...buildDynamicModelsList(providers)];
        const data = merged.map((m) => ({
          id: m.id,
          object: "model",
          created: 1735689600,
          owned_by: m.provider,
          description: m.description,
        }));
        return withCors(Response.json({ object: "list", data }), request);
      }

      if (path === "/v1/chat/completions" && method === "POST") {
        const auth = await authenticateOpenAiRequest(request, env, ctx);
        if (!auth.ok) {
          return withCors(
            Response.json({ error: { message: "Invalid API key" } }, { status: 401 }),
            request,
          );
        }
        const body = await readJsonBody<ChatCompletionRequest>(request);
        if (!body) {
          return withCors(
            Response.json({ error: { message: "Invalid JSON body" } }, { status: 400 }),
            request,
          );
        }
        const resp = await handleChatCompletions(body, env, ctx);
        return withCors(resp, request);
      }

      if (path === "/v1/images/generations" && method === "POST") {
        const auth = await authenticateOpenAiRequest(request, env, ctx);
        if (!auth.ok) {
          return withCors(
            Response.json({ error: { message: "Invalid API key" } }, { status: 401 }),
            request,
          );
        }
        const body = await readJsonBody<{ prompt?: string; model?: string; steps?: number }>(
          request,
        );
        if (!body?.prompt) {
          return withCors(
            Response.json({ error: { message: "prompt wajib diisi" } }, { status: 400 }),
            request,
          );
        }
        const resp = await handleImageGeneration(
          { prompt: body.prompt, model: body.model, steps: body.steps },
          env,
          ctx,
        );
        return withCors(resp, request);
      }

      // ===================== ADMIN STUDIO API (/api/*) =====================
      if (path.startsWith("/api/")) {
        const authed = await isAdminSessionAuthed(request, env);
        if (!authed) {
          const authState = await isAuthConfigured(env);
          return Response.json(
            { error: "Unauthorized", needsSetup: authState.needsSetup },
            { status: 401 },
          );
        }

        if (path === "/api/bootstrap" && method === "GET") {
          const [keys, providers, settings, stats, chats, tgCfg] = await Promise.all([
            listApiKeys(),
            listProviderKeys(false),
            getStudioSettings(),
            getDailyStats(),
            listChatThreads(),
            getTelegramConfig(env),
          ]);
          return Response.json({
            ok: true,
            models: [...BUILTIN_MODELS, ...buildDynamicModelsList(providers)],
            providerCatalog: PROVIDER_CATALOG,
            keys,
            providers,
            settings,
            stats,
            chats,
            telegram: {
              configured: Boolean(tgCfg.botToken && tgCfg.channelId),
              channelId: tgCfg.channelId,
              botPreview: maskSecret(tgCfg.botToken),
              autoSync: tgCfg.autoSync,
              lastSyncAt: tgCfg.lastSyncAt,
              lastError: tgCfg.lastError,
            },
          });
        }

        if (path === "/api/chats" && method === "GET") {
          return Response.json({ ok: true, chats: await listChatThreads() });
        }

        if (path.startsWith("/api/chats/") && method === "GET") {
          const id = path.slice("/api/chats/".length);
          const thread = await getChatThread(id);
          if (!thread) return Response.json({ error: "Riwayat tidak ditemukan" }, { status: 404 });
          return Response.json({ ok: true, thread });
        }

        if (path === "/api/chats/save" && method === "POST") {
          const body = await readJsonBody<{
            id?: string;
            title?: string;
            mode?: string;
            model?: string;
            messages?: SavedChatMessage[];
            syncTelegram?: boolean;
          }>(request);
          if (!Array.isArray(body?.messages)) {
            return Response.json({ error: "messages wajib array" }, { status: 400 });
          }
          const saved = await saveChatThread({
            id: body.id,
            title: body.title,
            mode: body.mode,
            model: body.model,
            messages: body.messages,
          });
          if (body.syncTelegram !== false) {
            const tgCfg = await getTelegramConfig(env);
            if (tgCfg.autoSync && tgCfg.botToken && tgCfg.channelId) {
              ctx.waitUntil(syncThreadToTelegram(saved, env));
            }
          }
          return Response.json({ ok: true, thread: saved });
        }

        if (path.startsWith("/api/chats/") && method === "DELETE") {
          const id = path.slice("/api/chats/".length);
          const ok = await deleteChatThread(id);
          return Response.json({ ok }, { status: ok ? 200 : 404 });
        }

        if (path === "/api/telegram/config" && method === "POST") {
          const body = await readJsonBody<{
            botToken?: string;
            channelId?: string;
            autoSync?: boolean;
            test?: boolean;
          }>(request);
          const curr = await getTelegramConfig(env);
          const botToken = body?.botToken?.trim() || curr.botToken;
          const channelId = body?.channelId?.trim() || curr.channelId;
          const autoSync = body?.autoSync ?? curr.autoSync;
          await saveTelegramConfig({ botToken, channelId, autoSync }, env);
          if (body?.test) {
            const testRes = await testTelegramChannel(botToken, channelId, env);
            return Response.json(testRes, { status: testRes.ok ? 200 : 400 });
          }
          return Response.json({ ok: true });
        }

        if (path.startsWith("/api/telegram/sync/") && method === "POST") {
          const id = path.slice("/api/telegram/sync/".length);
          const thread = await getChatThread(id);
          if (!thread) return Response.json({ error: "Thread tidak ditemukan" }, { status: 404 });
          const res = await syncThreadToTelegram(thread, env);
          return Response.json(res, { status: res.ok ? 200 : 400 });
        }

        if (path === "/api/telegram/restore" && method === "POST") {
          const body = await readJsonBody<{ fileId?: string }>(request);
          const res = await restoreThreadFromTelegramFileId(body?.fileId || "", env);
          return Response.json(res, { status: res.ok ? 200 : 400 });
        }

        if (path === "/api/auth/change-password" && method === "POST") {
          const body = await readJsonBody<{ password?: string }>(request);
          if (!body?.password || body.password.trim().length < 6) {
            return Response.json({ error: "Password baru minimal 6 karakter" }, { status: 400 });
          }
          await setAdminPassword(body.password);
          return Response.json({ ok: true });
        }

        if (path === "/api/studio/chat" && method === "POST") {
          const body = await readJsonBody<ChatCompletionRequest>(request);
          if (!body) {
            return Response.json({ error: { message: "Invalid JSON body" } }, { status: 400 });
          }
          return await handleChatCompletions(body, env, ctx);
        }

        if (path === "/api/media/image" && method === "POST") {
          const body = await readJsonBody<{ prompt?: string; steps?: number }>(request);
          return await handleImageGeneration(
            { prompt: body?.prompt || "", steps: body?.steps },
            env,
            ctx,
          );
        }

        if (path === "/api/media/video-start" && method === "POST") {
          const body = await readJsonBody<{
            engine?: VideoEngineId;
            prompt?: string;
            imageDataUrl?: string;
            durationSeconds?: number;
          }>(request);
          return await startVideoGeneration(
            {
              engine: body?.engine,
              prompt: body?.prompt || "",
              imageDataUrl: body?.imageDataUrl,
              durationSeconds: body?.durationSeconds,
            },
            ctx,
          );
        }

        if (path === "/api/media/video-poll" && method === "GET") {
          const engine = (url.searchParams.get("engine") || "wan21") as VideoEngineId;
          const fnName = url.searchParams.get("fnName") || "generate_video";
          const eventId = url.searchParams.get("eventId") || "";
          return await pollVideoGeneration(engine, fnName, eventId);
        }

        if (path === "/api/media/video-stream" && method === "GET") {
          const engine = (url.searchParams.get("engine") || "wan21") as VideoEngineId;
          const fnName = url.searchParams.get("fnName") || "generate_video";
          const eventId = url.searchParams.get("eventId") || "";
          return await streamVideoGeneration(engine, fnName, eventId);
        }

        if (path === "/api/media/proxy-video" && method === "GET") {
          const target = url.searchParams.get("url") || "";
          if (!isAllowedVideoProxyUrl(target)) {
            return Response.json({ error: "URL video tidak diizinkan" }, { status: 400 });
          }
          const upstream = await fetch(target);
          if (!upstream.ok || !upstream.body) {
            return Response.json(
              { error: `Gagal mengunduh video (HTTP ${upstream.status})` },
              { status: 502 },
            );
          }
          return new Response(upstream.body, {
            status: 200,
            headers: {
              "Content-Type": upstream.headers.get("content-type") || "video/mp4",
              "Content-Disposition": 'inline; filename="bebas-ai-video.mp4"',
            },
          });
        }

        if (path === "/api/keys" && method === "POST") {
          const body = await readJsonBody<{ name?: string; scope?: ApiKeyScope }>(request);
          const created = await createApiKey(body?.name || "CLI Key", body?.scope || "all");
          return Response.json({ ok: true, ...created });
        }

        if (path.startsWith("/api/keys/") && method === "PATCH") {
          const id = path.slice("/api/keys/".length);
          const body = await readJsonBody<{ enabled?: boolean }>(request);
          const ok = await toggleApiKey(id, Boolean(body?.enabled));
          return Response.json({ ok }, { status: ok ? 200 : 404 });
        }

        if (path.startsWith("/api/keys/") && method === "DELETE") {
          const id = path.slice("/api/keys/".length);
          const ok = await deleteApiKey(id);
          return Response.json({ ok }, { status: ok ? 200 : 404 });
        }

        if (path === "/api/providers" && method === "POST") {
          const body = await readJsonBody<{
            provider?: ProviderId;
            label?: string;
            apiKey?: string;
            baseUrl?: string;
            defaultModel?: string;
          }>(request);
          if (!body?.provider || body.provider === "cloudflare") {
            return Response.json({ error: "Provider tidak valid" }, { status: 400 });
          }
          try {
            const added = await addProviderKey({
              provider: body.provider,
              label: body.label,
              apiKey: body.apiKey,
              baseUrl: body.baseUrl,
              defaultModel: body.defaultModel,
            });
            return Response.json({ ok: true, provider: added });
          } catch (e) {
            return Response.json(
              { error: e instanceof Error ? e.message : "Gagal menyimpan key" },
              { status: 400 },
            );
          }
        }

        if (path.startsWith("/api/providers/") && path.endsWith("/test") && method === "POST") {
          const id = path.slice("/api/providers/".length, -"/test".length);
          const rawList = await getRawProviderKeys();
          const entry = rawList.find((x) => x.id === id);
          if (!entry) return Response.json({ error: "Provider tidak ditemukan" }, { status: 404 });
          const result = await testProviderEntry(entry, env);
          await updateProviderKeyStatus(id, {
            cooldownUntil: 0,
            lastError: result.ok ? null : result.detail,
          });
          return Response.json(result);
        }

        if (path.startsWith("/api/providers/") && method === "DELETE") {
          const id = path.slice("/api/providers/".length);
          const ok = await deleteProviderKey(id);
          return Response.json({ ok }, { status: ok ? 200 : 404 });
        }

        if (path === "/api/settings" && method === "POST") {
          const body = await readJsonBody<{
            autoFailover?: boolean;
            codingSystemPrompt?: string;
            androidSystemPrompt?: string;
            webSystemPrompt?: string;
            securitySystemPrompt?: string;
            bebasSystemPrompt?: string;
          }>(request);
          const saved = await saveStudioSettings(body ?? {});
          return Response.json({ ok: true, settings: saved });
        }

        if (path === "/api/colab-notebook" && method === "GET") {
          return new Response(buildColabNotebookJson(), {
            status: 200,
            headers: {
              "Content-Type": "application/x-ipynb+json; charset=utf-8",
              "Content-Disposition": 'attachment; filename="bebas_ai_colab_ollama.ipynb"',
            },
          });
        }

        if (path === "/api/cloud-vm-script" && method === "GET") {
          return new Response(buildCloudVmScript(), {
            status: 200,
            headers: {
              "Content-Type": "text/x-shellscript; charset=utf-8",
              "Content-Disposition": 'attachment; filename="setup-cloud-vm-ollama.sh"',
            },
          });
        }

        return Response.json({ error: "Endpoint tidak ditemukan" }, { status: 404 });
      }

      return Response.json({ error: "Not Found" }, { status: 404 });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unknown error";
      console.error(JSON.stringify({ event: "unhandled_error", path, error: msg }));
      return Response.json({ error: { message: msg } }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;
