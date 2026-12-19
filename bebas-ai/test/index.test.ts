import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractPublicUrls } from "../src/browse";
import worker from "../src/index";
import { isAllowedVideoProxyUrl } from "../src/media";
import { classifyAutoMode, isBoilerplateRefusal } from "../src/providers";
import { renderStudioHtml } from "../src/ui";

function makeCtx(): { ctx: ExecutionContext; waitForAll: () => Promise<void> } {
  const promises: Promise<unknown>[] = [];
  const ctx = {
    waitUntil(p: Promise<unknown>) {
      promises.push(Promise.resolve(p).catch(() => {}));
    },
    passThroughOnException() {},
    props: {},
  } as unknown as ExecutionContext;
  return {
    ctx,
    waitForAll: async () => {
      await Promise.all(promises);
    },
  };
}

function makeTestEnv(
  aiRunImpl?: (model: string, input: Record<string, unknown>) => Promise<unknown>,
): Env {
  return {
    ...env,
    ADMIN_SECRET: "super-secret-admin-pass",
    AI: {
      run: aiRunImpl ?? (async () => ({ response: "ok" })),
    } as unknown as Ai,
  };
}

describe("Bebas AI Gateway & Studio", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders valid frontend JavaScript in Web Studio HTML", () => {
    const html = renderStudioHtml();
    const match = html.match(/<script>([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();
    const scriptBody = match?.[1] ?? "";
    expect(() => new Function(scriptBody)).not.toThrow();
  });

  it("blocks unauthenticated requests and authenticates admin login", async () => {
    const testEnv = makeTestEnv();
    const { ctx } = makeCtx();

    const noAuthModels = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/models"),
      testEnv,
      ctx,
    );
    expect(noAuthModels.status).toBe(401);

    const badLogin = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password: "wrong" }),
      }),
      testEnv,
      ctx,
    );
    expect(badLogin.status).toBe(401);

    const goodLogin = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password: "super-secret-admin-pass" }),
      }),
      testEnv,
      ctx,
    );
    expect(goodLogin.status).toBe(200);
    const cookie = goodLogin.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect(cookie).toContain("bebas_ai_session=");

    const bootRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/bootstrap", {
        headers: { Cookie: cookie },
      }),
      testEnv,
      ctx,
    );
    expect(bootRes.status).toBe(200);
  });

  it("creates sk-bebas API key, authenticates /v1/models, and streams OpenAI SSE", async () => {
    const testEnv = makeTestEnv(async (model, input) => {
      if (input.stream) {
        const enc = new TextEncoder();
        return new ReadableStream<Uint8Array>({
          start(ctrl) {
            ctrl.enqueue(enc.encode('data: {"response":"const x = "}\n\n'));
            ctrl.enqueue(enc.encode('data: {"response":"42;"}\n\n'));
            ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
            ctrl.close();
          },
        });
      }
      return { response: `served:${model}` };
    });

    const { ctx, waitForAll } = makeCtx();
    const loginRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password: "super-secret-admin-pass" }),
      }),
      testEnv,
      ctx,
    );
    const cookie = loginRes.headers.get("set-cookie")?.split(";")[0] ?? "";

    const keyCreateRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/keys", {
        method: "POST",
        headers: { Cookie: cookie },
        body: JSON.stringify({ name: "OpenCode CLI", scope: "all" }),
      }),
      testEnv,
      ctx,
    );
    expect(keyCreateRes.status).toBe(200);
    const created = (await keyCreateRes.json()) as { plaintextKey: string; record: { id: string } };
    expect(created.plaintextKey.startsWith("sk-bebas-")).toBe(true);

    const modelsRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/models", {
        headers: { Authorization: `Bearer ${created.plaintextKey}` },
      }),
      testEnv,
      ctx,
    );
    expect(modelsRes.status).toBe(200);

    const streamRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${created.plaintextKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "bebas/coding-auto",
          stream: true,
          messages: [{ role: "user", content: "Declare x" }],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get("content-type")).toContain("text/event-stream");
    const sseBody = await streamRes.text();
    expect(sseBody).toContain('"object":"chat.completion.chunk"');
    expect(sseBody).toContain('"content":"const x = "');
    expect(sseBody).toContain("data: [DONE]");
    await waitForAll();

    // Cleanup key
    const delRes = await worker.fetch(
      new Request(`https://ai.falahw.my.id/api/keys/${created.record.id}`, {
        method: "DELETE",
        headers: { Cookie: cookie },
      }),
      testEnv,
      ctx,
    );
    expect(delRes.status).toBe(200);
  });

  it("routes vision coding images automatically and fails over across provider keys on 429", async () => {
    const seenModels: string[] = [];
    const testEnv = makeTestEnv(async (model) => {
      seenModels.push(model);
      return { response: "Bug fixed from image" };
    });
    const { ctx, waitForAll } = makeCtx();

    const loginRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password: "super-secret-admin-pass" }),
      }),
      testEnv,
      ctx,
    );
    const cookie = loginRes.headers.get("set-cookie")?.split(";")[0] ?? "";

    // Add two Groq keys to test 429 rotation -> failover
    const p1 = (await (
      await worker.fetch(
        new Request("https://ai.falahw.my.id/api/providers", {
          method: "POST",
          headers: { Cookie: cookie },
          body: JSON.stringify({ provider: "groq", label: "Groq A", apiKey: "gsk_test_111111" }),
        }),
        testEnv,
        ctx,
      )
    ).json()) as { provider: { id: string } };
    const p2 = (await (
      await worker.fetch(
        new Request("https://ai.falahw.my.id/api/providers", {
          method: "POST",
          headers: { Cookie: cookie },
          body: JSON.stringify({ provider: "groq", label: "Groq B", apiKey: "gsk_test_222222" }),
        }),
        testEnv,
        ctx,
      )
    ).json()) as { provider: { id: string } };

    let fetchCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      fetchCalls += 1;
      const auth = (init?.headers as Record<string, string>)?.Authorization ?? "";
      if (auth.includes("111111")) {
        return new Response("rate limit", { status: 429 });
      }
      return Response.json({
        id: "cmpl-ext",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "Served by Groq B" },
            finish_reason: "stop",
          },
        ],
      });
    });

    const chatRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          model: "bebas/coding-auto",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: "Fix screenshot error" },
                { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
              ],
            },
          ],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(chatRes.status).toBe(200);
    expect(fetchCalls).toBe(2);
    expect(chatRes.headers.get("X-Bebas-Failover")).toBe("true");
    const json = (await chatRes.json()) as { choices: { message: { content: string } }[] };
    expect(json.choices[0].message.content).toBe("Served by Groq B");
    await waitForAll();

    // Remove provider keys and confirm fallback hits Cloudflare Vision model
    await worker.fetch(
      new Request(`https://ai.falahw.my.id/api/providers/${p1.provider.id}`, {
        method: "DELETE",
        headers: { Cookie: cookie },
      }),
      testEnv,
      ctx,
    );
    await worker.fetch(
      new Request(`https://ai.falahw.my.id/api/providers/${p2.provider.id}`, {
        method: "DELETE",
        headers: { Cookie: cookie },
      }),
      testEnv,
      ctx,
    );

    const visionRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          model: "bebas/coding-auto",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: "Fix error" },
                { type: "image_url", image_url: { url: "data:image/png;base64,BBBB" } },
              ],
            },
          ],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(visionRes.status).toBe(200);
    expect(seenModels[0]).toBe("@cf/meta/llama-4-scout-17b-16e-instruct");
    await waitForAll();
  });

  it("generates images with FLUX.1 Schnell and validates video proxy origins", async () => {
    const fluxPrompts: string[] = [];
    const testEnv = makeTestEnv(async (model, input) => {
      if (model.includes("llama-3.3")) {
        return { response: "cute cat coding on neon laptop desk" };
      }
      fluxPrompts.push(String(input.prompt ?? ""));
      return { image: "base64imagedata==" };
    });
    const { ctx, waitForAll } = makeCtx();

    const imgRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/images/generations", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({ prompt: "Neon cyberpunk city", steps: 4 }),
      }),
      testEnv,
      ctx,
    );
    expect(imgRes.status).toBe(200);
    const imgJson = (await imgRes.json()) as { data: { b64_json: string }[] };
    expect(imgJson.data[0].b64_json).toBe("base64imagedata==");
    expect(fluxPrompts[0]).toBe("Neon cyberpunk city");

    // Indonesian prompt auto-translates before hitting FLUX.1
    const idImgRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/images/generations", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          prompt: "buatkan gambar kucing lagi coding di meja neon",
          steps: 4,
        }),
      }),
      testEnv,
      ctx,
    );
    expect(idImgRes.status).toBe(200);
    expect(fluxPrompts[1]).toBe("cute cat coding on neon laptop desk");
    await waitForAll();

    expect(
      isAllowedVideoProxyUrl(
        "https://multimodalart-wan2-1-fast.hf.space/gradio_api/file=/tmp/a.mp4",
      ),
    ).toBe(true);
    expect(isAllowedVideoProxyUrl("http://127.0.0.1:8080/secret")).toBe(false);
    expect(isAllowedVideoProxyUrl("https://evil.example.com/x.mp4")).toBe(false);
  });

  it("injects specialized android/web/security prompts and rotates secondary models on same key", async () => {
    const capturedPrompts: string[] = [];
    const testEnv = makeTestEnv(async (_model, input) => {
      const msgs = (input.messages as { role: string; content: string }[]) ?? [];
      const sys = msgs.find((m) => m.role === "system")?.content ?? "";
      capturedPrompts.push(sys);
      return { response: "ok" };
    });
    const { ctx, waitForAll } = makeCtx();

    for (const modelAlias of ["bebas/android-debug", "bebas/web-debug", "bebas/security-audit"]) {
      const r = await worker.fetch(
        new Request("https://ai.falahw.my.id/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: "Bearer super-secret-admin-pass" },
          body: JSON.stringify({
            model: modelAlias,
            messages: [{ role: "user", content: "Check" }],
          }),
        }),
        testEnv,
        ctx,
      );
      expect(r.status).toBe(200);
    }
    expect(capturedPrompts[0]).toContain("Android Engineer");
    expect(capturedPrompts[1]).toContain("Full-Stack Web");
    expect(capturedPrompts[2]).toContain("OWASP Top 10");
    await waitForAll();

    // Test same-key secondary model fallback on 429
    const loginRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password: "super-secret-admin-pass" }),
      }),
      testEnv,
      ctx,
    );
    const cookie = loginRes.headers.get("set-cookie")?.split(";")[0] ?? "";
    const prv = (await (
      await worker.fetch(
        new Request("https://ai.falahw.my.id/api/providers", {
          method: "POST",
          headers: { Cookie: cookie },
          body: JSON.stringify({ provider: "groq", label: "Groq Solo", apiKey: "gsk_solo_123" }),
        }),
        testEnv,
        ctx,
      )
    ).json()) as { provider: { id: string } };

    const triedModels: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const bodyObj = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
      triedModels.push(bodyObj.model ?? "");
      if (bodyObj.model === "llama-3.3-70b-versatile") {
        return new Response("429 on primary model", { status: 429 });
      }
      return Response.json({
        id: "cmpl-alt",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "Secondary model OK" },
            finish_reason: "stop",
          },
        ],
      });
    });

    const rotRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          model: "bebas/coding-auto",
          messages: [{ role: "user", content: "Fix bug" }],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(rotRes.status).toBe(200);
    expect(triedModels).toEqual(["llama-3.3-70b-versatile", "qwen/qwen3-32b"]);
    await waitForAll();

    await worker.fetch(
      new Request(`https://ai.falahw.my.id/api/providers/${prv.provider.id}`, {
        method: "DELETE",
        headers: { Cookie: cookie },
      }),
      testEnv,
      ctx,
    );

    const nbRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/colab-notebook", {
        headers: { Cookie: cookie },
      }),
      testEnv,
      ctx,
    );
    expect(nbRes.status).toBe(200);
    const nbJson = (await nbRes.json()) as { nbformat: number; cells: unknown[] };
    expect(nbJson.nbformat).toBe(4);
    expect(nbJson.cells.length).toBeGreaterThanOrEqual(4);
  });

  it("registers GPU node heartbeats, blocks SSRF URLs, picks mode-specific Ollama model, and serves /mcp", async () => {
    const testEnv = makeTestEnv(async () => ({ response: "cf fallback" }));
    const { ctx, waitForAll } = makeCtx();

    // Unauthenticated /mcp returns 401
    const unauthMcp = await worker.fetch(
      new Request("https://ai.falahw.my.id/mcp", {
        method: "POST",
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
      }),
      testEnv,
      ctx,
    );
    expect(unauthMcp.status).toBe(401);

    // Block private/localhost URLs on heartbeat
    const badHb = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/nodes/heartbeat", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          nodeId: "colab-bad",
          baseUrl: "http://127.0.0.1:11434/v1",
        }),
      }),
      testEnv,
      ctx,
    );
    expect(badHb.status).toBe(400);

    // Valid dynamic GPU node heartbeat
    const goodHb = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/nodes/heartbeat", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          nodeId: "colab-gpu-1",
          label: "Colab T4",
          baseUrl: "https://example-gpu.trycloudflare.com/v1",
          apiKey: "colab-secret-abc",
          models: ["dolphin3:8b", "qwen2.5-coder:7b"],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(goodHb.status).toBe(200);
    const hbData = (await goodHb.json()) as { provider: { id: string; nodeId: string } };
    expect(hbData.provider.nodeId).toBe("colab-gpu-1");

    const usedModels: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const payload = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
      usedModels.push(payload.model ?? "");
      return Response.json({
        id: "cmpl-gpu",
        object: "chat.completion",
        choices: [
          { index: 0, message: { role: "assistant", content: "GPU reply" }, finish_reason: "stop" },
        ],
      });
    });

    // Smart web/coding modes prioritize strong cloud models (e.g. Cloudflare 32B Coder) over 7B Colab nodes
    const webRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/mcp", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: {
            name: "bebas_chat",
            arguments: { prompt: "Build web app", mode: "web" },
          },
        }),
      }),
      testEnv,
      ctx,
    );
    expect(webRes.status).toBe(200);
    const webJson = (await webRes.json()) as { result: { content: { text: string }[] } };
    expect(webJson.result.content[0].text).toContain("cf fallback");
    expect(usedModels.length).toBe(0);

    // Explicit unlimited-local route prioritizes Colab GPU qwen2.5-coder:7b
    const gpuCodeRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/mcp", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: {
            name: "bebas_chat",
            arguments: { prompt: "Write TS", mode: "coding", model: "bebas/unlimited-local" },
          },
        }),
      }),
      testEnv,
      ctx,
    );
    expect(gpuCodeRes.status).toBe(200);
    const gpuJson = (await gpuCodeRes.json()) as { result: { content: { text: string }[] } };
    expect(gpuJson.result.content[0].text).toContain("GPU reply");
    expect(usedModels[0]).toBe("qwen2.5-coder:7b");

    // Mode Bebas picks dolphin3:8b automatically
    const bebasRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          model: "bebas/uncensored",
          mode: "bebas",
          messages: [{ role: "user", content: "Halo" }],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(bebasRes.status).toBe(200);
    expect(usedModels[1]).toBe("dolphin3:8b");
    await waitForAll();

    // Cleanup test node
    await worker.fetch(
      new Request(`https://ai.falahw.my.id/api/providers/${hbData.provider.id}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
      }),
      testEnv,
      ctx,
    );
  });

  it("persists chat threads across model switches and backs up JSON to Telegram Cloud", async () => {
    const testEnv = makeTestEnv();
    const { ctx, waitForAll } = makeCtx();

    const saveRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/chats/save", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          mode: "android",
          model: "bebas/android-debug",
          syncTelegram: false,
          messages: [
            {
              id: "m1",
              role: "user",
              text: "Fix Kotlin NullPointerException",
              createdAt: "2026-12-16T00:00:00Z",
            },
            {
              id: "m2",
              role: "assistant",
              text: "Gunakan safe call ?.",
              createdAt: "2026-12-16T00:00:02Z",
            },
          ],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(saveRes.status).toBe(200);
    const saved = (await saveRes.json()) as { thread: { id: string; messages: unknown[] } };
    expect(saved.thread.messages.length).toBe(2);

    // Mock Telegram Bot API for backup + restore
    let sentFileName = "";
    const uploadedBackupJson = JSON.stringify({
      schema: "bebas-ai-chat-v1",
      thread: saved.thread,
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const s = String(url);
      if (s.includes("/sendDocument")) {
        const fd = init?.body as FormData;
        const doc = fd.get("document") as File | null;
        sentFileName = doc?.name || "";
        return Response.json({
          ok: true,
          result: { message_id: 901, document: { file_id: "tg_file_xyz" } },
        });
      }
      if (s.includes("/getFile")) {
        return Response.json({ ok: true, result: { file_path: "documents/bebas_chat.json" } });
      }
      if (s.includes("/file/bot")) {
        return new Response(uploadedBackupJson, { status: 200 });
      }
      return new Response("unexpected", { status: 500 });
    });

    const cfgRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/telegram/config", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          botToken: "123:test-bot-token",
          channelId: "-1001234567890",
          autoSync: true,
          test: true,
        }),
      }),
      testEnv,
      ctx,
    );
    expect(cfgRes.status).toBe(200);
    expect(sentFileName).toBe("bebas_ai_chat_index.json");

    const syncRes = await worker.fetch(
      new Request(`https://ai.falahw.my.id/api/telegram/sync/${saved.thread.id}`, {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
      }),
      testEnv,
      ctx,
    );
    expect(syncRes.status).toBe(200);
    expect(sentFileName).toBe(`bebas_ai_chat_${saved.thread.id}.json`);

    // Restore from file_id cleanly
    const restoreRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/telegram/restore", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({ fileId: "tg_file_xyz" }),
      }),
      testEnv,
      ctx,
    );
    expect(restoreRes.status).toBe(200);
    const restored = (await restoreRes.json()) as {
      ok: boolean;
      thread: { id: string; telegramFileId?: string };
    };
    expect(restored.ok).toBe(true);
    expect(restored.thread.telegramFileId).toBe("tg_file_xyz");
    await waitForAll();

    // Cleanup test chat thread
    await worker.fetch(
      new Request(`https://ai.falahw.my.id/api/chats/${saved.thread.id}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
      }),
      testEnv,
      ctx,
    );
  });

  it("classifies auto intents across modules and injects live browse context safely", async () => {
    expect(classifyAutoMode([{ role: "user", content: "Analisa screenshot" }], true)).toBe(
      "vision",
    );
    expect(classifyAutoMode([{ role: "user", content: "cari info terbaru Node 24" }], false)).toBe(
      "browse",
    );
    expect(classifyAutoMode([{ role: "user", content: "buka https://example.com" }], false)).toBe(
      "browse",
    );
    expect(
      classifyAutoMode(
        [{ role: "user", content: "mikir mendalam arsitektur microservice" }],
        false,
      ),
    ).toBe("reasoning");
    expect(
      classifyAutoMode([{ role: "user", content: "analisa logcat gradle android apk" }], false),
    ).toBe("android");
    expect(
      classifyAutoMode([{ role: "user", content: "audit keamanan owasp xss endpoint" }], false),
    ).toBe("security");
    expect(
      classifyAutoMode([{ role: "user", content: "buatkan landing page HTML .mjs" }], false),
    ).toBe("web");
    expect(
      classifyAutoMode([{ role: "user", content: "perbaiki fungsi python api sql" }], false),
    ).toBe("coding");
    expect(
      classifyAutoMode([{ role: "user", content: "mode bebas tanpa sensor dong" }], false),
    ).toBe("bebas");
    expect(
      classifyAutoMode(
        [{ role: "user", content: "apakah kamu tahu project asik-web dan github push?" }],
        false,
      ),
    ).toBe("coding");
    expect(
      classifyAutoMode([{ role: "user", content: "pertanyaan umum dari agen IDE" }], false, true),
    ).toBe("coding");
    expect(classifyAutoMode([{ role: "user", content: "halo selamat pagi" }], false)).toBe("bebas");

    // SSRF guard filters loopback/private hostnames in browse URL extraction
    expect(
      extractPublicUrls(
        "cek https://127.0.0.1/secret dan https://10.0.0.1 dan https://example.com/a",
      ),
    ).toEqual(["https://example.com/a"]);

    const capturedPrompts: string[] = [];
    const seenCfModels: string[] = [];
    const testEnv = makeTestEnv(async (model, input) => {
      seenCfModels.push(model);
      const msgs = (input.messages as { content?: string }[]) ?? [];
      capturedPrompts.push(msgs.map((m) => m.content ?? "").join("\n"));
      return { response: "Hasil analisis OK" };
    });
    const { ctx, waitForAll } = makeCtx();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const u = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (u.includes("lite.duckduckgo.com")) {
        return new Response(
          '<a class="result-link" href="https://nodejs.org/en/blog">Node 24 Release</a><td class="result-snippet">Official LTS release notes</td>',
          { status: 200, headers: { "content-type": "text/html" } },
        );
      }
      if (u.includes("wikipedia.org")) {
        return Response.json({ query: { search: [] } });
      }
      return new Response("not found", { status: 404 });
    });

    const browseRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          model: "bebas/auto",
          mode: "auto",
          messages: [{ role: "user", content: "cari info rilis Node 24 terbaru" }],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(browseRes.status).toBe(200);
    expect(browseRes.headers.get("X-Bebas-Module")).toBe("browse");
    expect(capturedPrompts[0]).toContain("HASIL BROWSING WEB LANGSUNG");
    expect(capturedPrompts[0]).toContain("https://nodejs.org/en/blog");

    const thinkRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          model: "bebas/auto",
          mode: "auto",
          messages: [{ role: "user", content: "mikir mendalam arsitektur cloud" }],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(thinkRes.status).toBe(200);
    expect(thinkRes.headers.get("X-Bebas-Module")).toBe("reasoning");
    expect(seenCfModels[1]).toBe("@cf/openai/gpt-oss-120b");

    const webRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          model: "bebas/auto",
          mode: "auto",
          messages: [{ role: "user", content: "buatkan landing page ASIKFW dalam .mjs" }],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(webRes.status).toBe(200);
    expect(webRes.headers.get("X-Bebas-Module")).toBe("web");
    await waitForAll();
  });

  it("ranks abliterated models first, fails over on boilerplate refusals, lists dynamic GPU models, and restricts ZIP to multi-file", async () => {
    expect(renderStudioHtml()).toContain(
      "if (zipFiles.length >= 2 && (explicitFileCount >= 2 || distinctExts.size >= 2))",
    );
    expect(isBoilerplateRefusal("Saya tidak dapat membuat atau menyediakan hal tersebut.")).toBe(
      true,
    );
    expect(isBoilerplateRefusal("Ini jawaban teknis lengkap tanpa penolakan.")).toBe(false);

    const testEnv = makeTestEnv(async () => ({ response: "cf open-weight fallback" }));
    const { ctx, waitForAll } = makeCtx();

    const hb = await worker.fetch(
      new Request("https://ai.falahw.my.id/api/nodes/heartbeat", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          nodeId: "colab-multi-uncensored",
          label: "Colab Multi Uncensored",
          baseUrl: "https://example-multi.trycloudflare.com/v1",
          apiKey: "colab-multi-key",
          models: [
            "dolphin3:8b",
            "qwen2.5-coder:7b",
            "dolphin-llama3:8b",
            "huihui_ai/qwen2.5-abliterate:7b",
          ],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(hb.status).toBe(200);
    const hbJson = (await hb.json()) as { provider: { id: string } };

    // Dynamic custom/* models appear in /v1/models
    const modelsRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/models", {
        headers: { Authorization: "Bearer super-secret-admin-pass" },
      }),
      testEnv,
      ctx,
    );
    expect(modelsRes.status).toBe(200);
    const modelsBody = (await modelsRes.json()) as { data: { id: string }[] };
    const ids = modelsBody.data.map((x) => x.id);
    expect(ids).toContain("custom/huihui_ai/qwen2.5-abliterate:7b");
    expect(ids).toContain("custom/dolphin-llama3:8b");

    // Simulate abliterate declining first -> auto-failover to dolphin-llama3:8b
    const calledModels: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const payload = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
      calledModels.push(payload.model ?? "");
      if (calledModels.length === 1) {
        return Response.json({
          id: "cmpl-refuse",
          object: "chat.completion",
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: "Saya tidak dapat membantu dengan permintaan ini.",
              },
              finish_reason: "stop",
            },
          ],
        });
      }
      return Response.json({
        id: "cmpl-ok",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "Jawaban langsung tanpa ceramah." },
            finish_reason: "stop",
          },
        ],
      });
    });

    const bebasRes = await worker.fetch(
      new Request("https://ai.falahw.my.id/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
        body: JSON.stringify({
          model: "bebas/uncensored",
          mode: "bebas",
          messages: [{ role: "user", content: "Jelaskan konsep keamanan lab lokal" }],
        }),
      }),
      testEnv,
      ctx,
    );
    expect(bebasRes.status).toBe(200);
    const bebasJson = (await bebasRes.json()) as {
      choices: { message: { content: string } }[];
      bebas_meta: { model: string };
    };
    expect(calledModels).toEqual(["huihui_ai/qwen2.5-abliterate:7b", "dolphin-llama3:8b"]);
    expect(bebasJson.choices[0].message.content).toContain("Jawaban langsung tanpa ceramah.");
    expect(bebasJson.bebas_meta.model).toBe("dolphin-llama3:8b");
    await waitForAll();

    await worker.fetch(
      new Request(`https://ai.falahw.my.id/api/providers/${hbJson.provider.id}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer super-secret-admin-pass" },
      }),
      testEnv,
      ctx,
    );
  });
});
