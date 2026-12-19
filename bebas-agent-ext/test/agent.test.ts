import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import {
  AgentRunner,
  compactTaskForPersistence,
  compressOldToolOutputs,
  findFirstChangedLine,
  normalizePlanSteps,
  sanitizeRestoredPlan,
  sanitizeRestoredTimeline,
  type TimelineEntry,
} from "../src/agentRunner";
import { readCliFallbackConfig, resolveEffectiveConfig } from "../src/config";
import {
  callChatCompletion,
  fetchGatewayModels,
  isTinyLocalModel,
  parseToolCalls,
  resetLocalOllamaCache,
  stripToolCallMarkup,
} from "../src/gatewayClient";
import { renderSidebarHtml } from "../src/webviewHtml";
import {
  captureBrowserScreenshot,
  fetchWebUrlSafe,
  listDirTree,
  previewEditFile,
  previewWriteFile,
  readFileSlice,
  resolveSafePath,
  runCommandSafe,
  searchFilesInWorkspace,
} from "../src/workspaceTools";

describe("Bebas Agent IDE Extension", () => {
  it("renders valid frontend Webview JS without syntax errors", () => {
    const html = renderSidebarHtml("test-nonce-123", "https://example.com");
    const match = html.match(/<script nonce="test-nonce-123">([\s\S]*?)<\/script>/);
    assert.ok(match, "Script tag missing in webview HTML");
    assert.ok(html.includes("Switch Auto Pintar") && html.includes("Switch Coding Auto"));
    assert.ok(!html.includes("Switch Mode Bebas GPU"));
    assert.doesNotThrow(() => {
      new Function("acquireVsCodeApi", match[1]);
    });
    const pkg = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "..", "package.json"), "utf8"),
    ) as {
      main: string;
      activationEvents: string[];
      contributes: {
        viewsContainers: { auxiliarybar?: { id: string }[]; activitybar?: unknown };
        menus?: { "editor/title"?: unknown[] };
      };
    };
    const mainTarget = path.resolve(__dirname, "..", "..", pkg.main);
    assert.ok(fs.existsSync(mainTarget), `Entrypoint missing: ${mainTarget}`);
    assert.ok(pkg.activationEvents.includes("onStartupFinished"));
    assert.ok(Array.isArray(pkg.contributes.menus?.["editor/title"]));
    assert.ok(
      Array.isArray(pkg.contributes.viewsContainers.auxiliarybar) &&
        pkg.contributes.viewsContainers.auxiliarybar[0]?.id === "bebas-agent-right",
      "Expected extension container in right auxiliarybar",
    );
    assert.equal(pkg.contributes.viewsContainers.activitybar, undefined);
    assert.ok(
      html.includes('id="liveBanner"') &&
        html.includes('id="openPanelBtn"') &&
        html.includes('id="approvalOverlay"') &&
        html.includes('id="changesBar"') &&
        html.includes("Confirm ↵"),
    );
  });

  it("reads ~/.bebas-ai.json fallback credentials safely", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-cfg-"));
    const cfgPath = path.join(tmpDir, ".bebas-ai.json");
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({ baseUrl: "https://ai.falahw.my.id/", apiKey: "sk-bebas-test123" }),
      "utf8",
    );
    const cli = readCliFallbackConfig(cfgPath);
    assert.equal(cli.apiKey, "sk-bebas-test123");
    const eff = resolveEffectiveConfig({}, cfgPath);
    assert.equal(eff.baseUrl, "https://ai.falahw.my.id");
    assert.equal(eff.apiKey, "sk-bebas-test123");
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("enforces workspace root containment, read/search/edit diff preview, and command runner", async () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-ws-"));
    try {
      assert.throws(() => resolveSafePath(ws, "../../outside.txt"));

      const samplePath = path.join(ws, "src", "math.ts");
      const wr = previewWriteFile(ws, "src/math.ts", "export function add(a: number, b: number) {\n  return a - b;\n}\n");
      assert.equal(wr.existed, false);
      fs.mkdirSync(path.dirname(samplePath), { recursive: true });
      fs.writeFileSync(samplePath, wr.after, "utf8");

      const tree = listDirTree(ws, ".", 2);
      assert.ok(tree.includes("src/"));
      assert.ok(tree.includes("math.ts"));

      const search = searchFilesInWorkspace(ws, "return a - b");
      assert.ok(search.includes("src/math.ts:2:"));

      const sliced = readFileSlice(ws, "src/math.ts", 1, 10);
      assert.ok(sliced.includes("2:   return a - b;"));

      const ed = previewEditFile(ws, "src/math.ts", "return a - b;", "return a + b;");
      assert.equal(ed.occurrences, 1);
      assert.ok(ed.diff.includes("-  return a - b;"));
      assert.ok(ed.diff.includes("+  return a + b;"));

      const cmdRes = await runCommandSafe(ws, "node -e \"console.log('AGENT_OK')\"");
      assert.equal(cmdRes.exitCode, 0);
      assert.ok(cmdRes.output.includes("AGENT_OK"));
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  });

  it("parses both native tool_calls and XML <tool_call> tags, and falls back when model rejects tools param", async () => {
    const xml = `Sebentar saya cek file dulu.\n<tool_call>{"name":"read_file","arguments":{"path":"src/index.ts","start_line":1}}</tool_call>`;
    const parsedXml = parseToolCalls(xml);
    assert.equal(parsedXml.length, 1);
    assert.equal(parsedXml[0].name, "read_file");
    assert.equal(parsedXml[0].arguments.path, "src/index.ts");
    assert.equal(stripToolCallMarkup(xml), "Sebentar saya cek file dulu.");

    let attempts = 0;
    const seenBodies: Record<string, unknown>[] = [];
    const res = await callChatCompletion(
      {
        baseUrl: "https://ai.falahw.my.id",
        apiKey: "sk-bebas-mock",
        mode: "bebas",
        model: "bebas/uncensored",
        autoApproveWrites: false,
        autoApproveCommands: false,
      },
      {
        messages: [{ role: "user", content: "Cek file" }],
        mode: "bebas",
        model: "bebas/uncensored",
        tools: [
          {
            type: "function",
            function: { name: "list_dir", description: "list", parameters: { type: "object", properties: {} } },
          },
        ],
        fetchImpl: async (_url, init) => {
          attempts += 1;
          seenBodies.push(JSON.parse(String(init?.body || "{}")));
          if (attempts === 1) {
            return new Response("Model does not support tools", { status: 400 });
          }
          return Response.json({
            choices: [
              {
                message: {
                  content: '<tool_call>{"name":"list_dir","arguments":{"path":"."}}</tool_call>',
                },
              },
            ],
            bebas_meta: { provider: "custom", model: "dolphin-llama3:8b", module: "bebas" },
          });
        },
      },
    );

    assert.equal(attempts, 2);
    assert.ok(Array.isArray(seenBodies[0].tools));
    assert.equal(seenBodies[1].tools, undefined);
    assert.equal(res.toolCalls[0].name, "list_dir");
    assert.equal(res.model, "dolphin-llama3:8b");
  });

  it("runs Hybrid Mode end-to-end: auto-reads file, pauses for edit approval, and applies patch", async () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-agent-"));
    try {
      const targetFile = path.join(ws, "hello.js");
      fs.writeFileSync(targetFile, "const msg = 'bug';\nconsole.log(msg);\n", "utf8");

      const timeline: TimelineEntry[] = [];
      const approvalRequests: TimelineEntry[] = [];
      let llmTurn = 0;

      const runner = new AgentRunner(ws, {
        getConfig: () => ({
          baseUrl: "https://ai.falahw.my.id",
          apiKey: "sk-bebas-mock",
          mode: "auto",
          model: "bebas/auto",
          autoApproveWrites: false,
          autoApproveCommands: false,
        }),
        getDiagnostics: async () => "No errors.",
        getEditorContext: async () => ({ activeFile: "hello.js" }),
        requestApproval: async (entry) => {
          approvalRequests.push(entry);
          return "approve";
        },
        onStatus: () => {},
        onPlan: () => {},
        onEntry: (e) => timeline.push(e),
        onEntryUpdate: (id, patch) => {
          const item = timeline.find((x) => x.id === id);
          if (item) Object.assign(item, patch);
        },
        fetchImpl: async () => {
          llmTurn += 1;
          if (llmTurn === 1) {
            return Response.json({
              choices: [
                {
                  message: {
                    content: null,
                    tool_calls: [
                      {
                        id: "tc_1",
                        type: "function",
                        function: { name: "read_file", arguments: JSON.stringify({ path: "hello.js" }) },
                      },
                    ],
                  },
                },
              ],
            });
          }
          if (llmTurn === 2) {
            return Response.json({
              choices: [
                {
                  message: {
                    content: null,
                    tool_calls: [
                      {
                        id: "tc_2",
                        type: "function",
                        function: {
                          name: "edit_file",
                          arguments: JSON.stringify({
                            path: "hello.js",
                            target: "const msg = 'bug';",
                            replacement: "const msg = 'fixed';",
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            });
          }
          return Response.json({
            choices: [{ message: { content: "Sudah diperbaiki di hello.js." } }],
            bebas_meta: { provider: "gemini", model: "gemini-3.6-flash", module: "coding" },
          });
        },
      });

      await runner.runTurn("Perbaiki bug di hello.js");

      assert.equal(approvalRequests.length, 1);
      assert.equal(approvalRequests[0].actionKind, "write");
      assert.ok(approvalRequests[0].diff?.includes("+const msg = 'fixed';"));
      assert.equal(
        fs.readFileSync(targetFile, "utf8"),
        "const msg = 'fixed';\nconsole.log(msg);\n",
      );
      const finalMsg = timeline.find((e) => e.kind === "assistant");
      assert.ok(finalMsg?.text.includes("Sudah diperbaiki"));
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  });

  it("streams SSE content deltas and reassembles fragmented native delta.tool_calls", async () => {
    const seenProgress: string[] = [];
    const enc = new TextEncoder();
    const sseStream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(
          enc.encode(
            'data: {"choices":[{"delta":{"reasoning_content":"Cek dulu "}}]}\n\n',
          ),
        );
        ctrl.enqueue(
          enc.encode(
            'data: {"choices":[{"delta":{"content":"Oke "}}]}\n\n',
          ),
        );
        ctrl.enqueue(
          enc.encode(
            'data: {"choices":[{"delta":{"content":"saya cek.","tool_calls":[{"index":0,"id":"call_99","function":{"name":"read_file","arguments":"{\\"path\\":\\""}}]}}]}\n\n',
          ),
        );
        ctrl.enqueue(
          enc.encode(
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"app.ts\\"}"}}]}}]}\n\n',
          ),
        );
        ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
        ctrl.close();
      },
    });

    const res = await callChatCompletion(
      {
        baseUrl: "https://ai.falahw.my.id",
        apiKey: "sk-bebas-mock",
        mode: "auto",
        model: "bebas/auto",
        autoApproveWrites: false,
        autoApproveCommands: false,
      },
      {
        messages: [{ role: "user", content: "Cek app.ts" }],
        mode: "auto",
        model: "bebas/auto",
        stream: true,
        onProgress: (d) => {
          if (d.visibleText) seenProgress.push(d.visibleText);
        },
        fetchImpl: async () =>
          new Response(sseStream, {
            status: 200,
            headers: {
              "Content-Type": "text/event-stream",
              "X-Bebas-Provider": "cloudflare",
              "X-Bebas-Model": "@cf/qwen/qwen2.5-coder-32b-instruct",
              "X-Bebas-Module": "coding",
            },
          }),
      },
    );

    assert.equal(res.cleanContent, "Oke saya cek.");
    assert.equal(res.reasoning, "Cek dulu ");
    assert.ok(seenProgress.includes("Oke"));
    assert.ok(seenProgress.includes("Oke saya cek."));
    assert.equal(res.toolCalls.length, 1);
    assert.equal(res.toolCalls[0].name, "read_file");
    assert.equal(res.toolCalls[0].arguments.path, "app.ts");
  });

  it("parses bare JSON tool calls from Qwen/Cloudflare, strips markup, and fetches public URLs safely", async () => {
    const bare = 'Baik, saya cek dulu.\n{"name": "read_file", "arguments": {"path": "asik-web/package.json"}}';
    const parsed = parseToolCalls(bare);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].name, "read_file");
    assert.equal(parsed[0].arguments.path, "asik-web/package.json");
    assert.equal(stripToolCallMarkup(bare), "Baik, saya cek dulu.");

    const fenced = 'Cek:\n```json\n{"name":"web_fetch","arguments":{"url":"https://ai.falahw.my.id"}}\n```';
    const parsedFenced = parseToolCalls(fenced);
    assert.equal(parsedFenced.length, 1);
    assert.equal(parsedFenced[0].name, "web_fetch");
    assert.equal(stripToolCallMarkup(fenced), "Cek:");

    await assert.rejects(() => fetchWebUrlSafe("http://169.254.169.254/latest/meta-data/"));
    const fetched = await fetchWebUrlSafe("https://ai.falahw.my.id", 4000, async () =>
      new Response(
        '<html><head><title>Bebas AI Studio</title></head><body><a href="https://ai.falahw.my.id/health">Health</a><p>Halo Web</p></body></html>',
        { status: 200, headers: { "content-type": "text/html" } },
      ),
    );
    assert.equal(fetched.status, 200);
    assert.equal(fetched.title, "Bebas AI Studio");
    assert.ok(fetched.links.includes("https://ai.falahw.my.id/health"));
    assert.ok(fetched.excerpt.includes("Halo Web"));
  });

  it("handles parallel SSE tool calls missing index without collision and preserves extra_content", async () => {
    const sseChunks = [
      'data: {"choices":[{"delta":{"tool_calls":[{"id":"call_1","type":"function","extra_content":{"google":{"thought_signature":"sig_alpha"}},"function":{"name":"read_file","arguments":"{\\"path\\":\\"a.ts\\"}"}}]}}]}\n\n',
      'data: {"choices":[{"delta":{"tool_calls":[{"id":"call_2","type":"function","function":{"name":"read_file","arguments":"{\\"path\\":\\"b.ts\\"}"}}]}}]}\n\n',
      'data: [DONE]\n\n',
    ];
    const stream = new ReadableStream({
      start(c) {
        for (const s of sseChunks) c.enqueue(new TextEncoder().encode(s));
        c.close();
      },
    });
    const fakeFetch: typeof fetch = async () =>
      new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });

    const res = await callChatCompletion(
      {
        baseUrl: "https://mock.bebas",
        apiKey: "k",
        mode: "coding",
        model: "bebas/auto",
        autoApproveWrites: false,
        autoApproveCommands: false,
      },
      {
        mode: "coding",
        model: "bebas/auto",
        stream: true,
        messages: [{ role: "user", content: "Read both" }],
        fetchImpl: fakeFetch,
      },
    );
    assert.equal(res.toolCalls.length, 2);
    assert.equal(res.toolCalls[0].id, "call_1");
    assert.equal(res.toolCalls[0].name, "read_file");
    assert.equal(res.toolCalls[0].arguments.path, "a.ts");
    assert.deepEqual(res.toolCalls[0].extraContent, { google: { thought_signature: "sig_alpha" } });
    assert.equal(res.toolCalls[1].id, "call_2");
    assert.equal(res.toolCalls[1].name, "read_file");
    assert.equal(res.toolCalls[1].arguments.path, "b.ts");
  });

  it("converts running draft bubble to error in-place on gateway 502 without dangling spinners", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-err-"));
    try {
      const fakeFetch: typeof fetch = async () =>
        new Response(
          JSON.stringify({
            error: { message: "Cloudflare 4006: you have used up your daily free allocation" },
          }),
          { status: 502, headers: { "content-type": "application/json" } },
        );
      const runner = new AgentRunner(tmpDir, {
        getConfig: () => ({
          baseUrl: "https://mock.bebas",
          apiKey: "k",
          mode: "auto",
          model: "bebas/auto",
          autoApproveWrites: false,
          autoApproveCommands: false,
        }),
        getDiagnostics: async () => "",
        getEditorContext: async () => ({}),
        onEntry: () => {},
        onEntryUpdate: () => {},
        onPlan: () => {},
        onStatus: () => {},
        requestApproval: async () => "approve",
        fetchImpl: fakeFetch,
      });

      await runner.runTurn("Cek error");
      const tl = runner.getState().timeline;
      assert.equal(tl.filter((e) => e.status === "running").length, 0);
      const errEntries = tl.filter((e) => e.kind === "error");
      assert.equal(errEntries.length, 1);
      assert.equal(errEntries[0].status, "failed");
      assert.equal(errEntries[0].outcome, "failed");
      assert.match(errEntries[0].text, /4006/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("captures headless browser screenshots safely for local workspace HTML and rejects internal SSRF URLs", async () => {
    await assert.rejects(() =>
      captureBrowserScreenshot("http://169.254.169.254/latest/meta-data/", process.cwd()),
    );

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-shot-test-"));
    try {
      const pagePath = path.join(tmpDir, "preview.html");
      fs.writeFileSync(pagePath, "<!doctype html><html><head><title>Preview Page</title></head><body><h1>Halo ASIK</h1></body></html>", "utf8");

      const shot = await captureBrowserScreenshot("preview.html", tmpDir, {
        width: 1280,
        height: 820,
        browserRunner: async (_exe, cliArgs) => {
          const shotArg = cliArgs.find((a) => a.startsWith("--screenshot="));
          assert.ok(shotArg, "--screenshot flag must be passed");
          const outPng = shotArg.slice("--screenshot=".length);
          fs.writeFileSync(outPng, Buffer.alloc(128, 0x89));
        },
      });
      assert.equal(shot.title, "Preview Page");
      assert.ok(shot.imageDataUrl.startsWith("data:image/png;base64,"));
      assert.equal(shot.byteLength, 128);
      assert.ok(shot.excerpt.includes("Halo ASIK"));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("compacts old images cleanly and restores timeline without stale running spinners", () => {
    const rawTimeline: TimelineEntry[] = [
      { id: "u1", kind: "user", text: "Pesan lama 1" },
      { id: "i1", kind: "image", text: "Shot 1", imageUrl: "data:image/png;base64,AAA" },
      { id: "i2", kind: "tool", title: "Shot 2", text: "Shot 2", imageUrl: "data:image/png;base64,BBB", status: "done" },
      { id: "i3", kind: "tool", title: "Shot 3", text: "Shot 3", imageUrl: "data:image/png;base64,CCC", status: "done" },
      { id: "d1", kind: "assistant", text: "Thinking...", status: "running" },
      { id: "ap1", kind: "approval", title: "Cmd", text: "git status", status: "pending" },
    ];
    const compact = compactTaskForPersistence(rawTimeline, [
      { role: "user", content: [{ type: "text", text: "Shot old" }, { type: "image_url", image_url: { url: "data:image/png;base64,OLD" } }] },
      { role: "assistant", content: "Analisa lama" },
      { role: "user", content: [{ type: "text", text: "Shot new" }, { type: "image_url", image_url: { url: "data:image/png;base64,NEW" } }] },
    ]);
    assert.equal(compact.timeline[1].imageUrl, undefined);
    assert.equal(compact.timeline[2].imageUrl, "data:image/png;base64,BBB");
    assert.equal(compact.timeline[3].imageUrl, "data:image/png;base64,CCC");
    assert.equal(typeof compact.conversation[0].content, "string");
    assert.ok(Array.isArray(compact.conversation[2].content));

    const sanitized = sanitizeRestoredTimeline(compact.timeline);
    assert.equal(sanitized[4].status, "done");
    assert.equal(sanitized[4].outcome, "stopped");
    assert.equal(sanitized[5].status, "rejected");

    const runner = new AgentRunner(process.cwd(), {
      getConfig: () => ({
        baseUrl: "https://mock",
        apiKey: "k",
        mode: "auto",
        model: "bebas/auto",
        autoApproveWrites: false,
        autoApproveCommands: false,
      }),
      getDiagnostics: async () => "",
      getEditorContext: async () => ({}),
      onEntry: () => {},
      onEntryUpdate: () => {},
      onPlan: () => {},
      onStatus: () => {},
      requestApproval: async () => "approve",
    });
    runner.restoreState({ timeline: compact.timeline, conversation: compact.conversation, plan: [{ title: "Step 1", status: "done" }] });
    const restored = runner.getState();
    assert.equal(restored.timeline.length, 6);
    assert.equal(restored.timeline[0].text, "Pesan lama 1");
    assert.equal(restored.timeline[4].status, "done");
    assert.equal(restored.plan.length, 1);
  });

  it("compresses old tool outputs to save tokens while preserving recent tool details", () => {
    const bigLog = "START_LINE\n" + "x".repeat(2000) + "\nEND_ERROR_TRACE";
    const msgs = [
      { role: "tool" as const, tool_call_id: "t1", name: "run_command", content: bigLog },
      { role: "tool" as const, tool_call_id: "t2", name: "run_command", content: bigLog },
      { role: "tool" as const, tool_call_id: "t3", name: "run_command", content: bigLog },
    ];
    const compressed = compressOldToolOutputs(msgs, 1);
    assert.ok(String(compressed[0].content).includes("dipadatkan"));
    assert.ok(String(compressed[0].content).includes("START_LINE"));
    assert.ok(String(compressed[0].content).includes("END_ERROR_TRACE"));
    assert.equal(compressed[2].content, bigLog);
  });

  it("blocks repeated identical failing commands via Loop Guard so agent inspects instead of looping", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-loop-"));
    try {
      let step = 0;
      const fakeFetch: typeof fetch = async () => {
        step += 1;
        if (step <= 3) {
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: `c_${step}`,
                        type: "function",
                        function: {
                          name: "run_command",
                          arguments: JSON.stringify({ command: "exit 1" }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { role: "assistant", content: "Berhenti mengulang dan siap analisa." } }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      };

      const runner = new AgentRunner(tmpDir, {
        getConfig: () => ({
          baseUrl: "https://mock.bebas",
          apiKey: "k",
          mode: "coding",
          model: "bebas/coding-auto",
          autoApproveWrites: true,
          autoApproveCommands: true,
        }),
        getDiagnostics: async () => "",
        getEditorContext: async () => ({}),
        onEntry: () => {},
        onEntryUpdate: () => {},
        onPlan: () => {},
        onStatus: () => {},
        requestApproval: async () => "approve",
        fetchImpl: fakeFetch,
      });

      await runner.runTurn("Jalankan perintah yang gagal");
      const tl = runner.getState().timeline;
      const guard = tl.find((e) => (e.title || "").startsWith("Loop Guard:"));
      assert.ok(guard, "Expected Loop Guard entry on 3rd identical failing command");
      assert.equal(guard.status, "failed");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("parses shorthand tool-key JSON emitted by small local Ollama models", () => {
    const raw = '```json\n{\n  "run_command": {\n    "cwd": "adb-melolo-adblock",\n    "command": "python build_apk.py",\n    "timeout_sec": 180\n  }\n}\n```';
    const parsed = parseToolCalls(raw);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].name, "run_command");
    assert.equal(parsed[0].arguments.cwd, "adb-melolo-adblock");
    assert.equal(parsed[0].arguments.command, "python build_apk.py");
    assert.equal(stripToolCallMarkup(raw), "");
  });

  it("captures SSE reasoning/refusal/finish_reason, prevents empty-reply history poisoning, and surfaces malformed tool output", async () => {
    const sseChunks = [
      'data: {"choices":[{"delta":{"reasoning":"Menganalisa dulu"}}]}\n\n',
      'data: {"choices":[{"delta":{"refusal":"Blocked by policy"},"finish_reason":"content_filter"}]}\n\n',
      "data: [DONE]\n\n",
    ];
    const stream = new ReadableStream({
      start(c) {
        for (const s of sseChunks) c.enqueue(new TextEncoder().encode(s));
        c.close();
      },
    });
    const sseRes = await callChatCompletion(
      {
        baseUrl: "https://mock.bebas",
        apiKey: "k",
        mode: "auto",
        model: "bebas/auto",
        autoApproveWrites: false,
        autoApproveCommands: false,
      },
      {
        mode: "auto",
        model: "bebas/auto",
        stream: true,
        messages: [{ role: "user", content: "Hi" }],
        fetchImpl: async () =>
          new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } }),
      },
    );
    assert.equal(sseRes.reasoning, "Menganalisa dulu");
    assert.equal(sseRes.refusal, "Blocked by policy");
    assert.equal(sseRes.finishReason, "content_filter");

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-empty-"));
    try {
      const seenMessages: unknown[] = [];
      let callIdx = 0;
      const runner = new AgentRunner(tmpDir, {
        getConfig: () => ({
          baseUrl: "https://mock.bebas",
          apiKey: "k",
          mode: "bebas",
          model: "custom/huihui_ai/qwen2.5-coder-abliterate:1.5b",
          autoApproveWrites: false,
          autoApproveCommands: false,
        }),
        getDiagnostics: async () => "",
        getEditorContext: async () => ({}),
        onEntry: () => {},
        onEntryUpdate: () => {},
        onPlan: () => {},
        onStatus: () => {},
        requestApproval: async () => "approve",
        fetchImpl: async (url, init) => {
          if (String(url).endsWith("/api/tags")) {
            return new Response("{}", { status: 404 });
          }
          callIdx += 1;
          seenMessages.push(JSON.parse(String(init?.body || "{}")).messages);
          if (callIdx === 1) {
            return Response.json({
              choices: [{ message: { role: "assistant", content: "" }, finish_reason: "content_filter" }],
              bebas_meta: { provider: "gemini", model: "gemini-3.5-flash-lite", module: "bebas" },
            });
          }
          return Response.json({
            choices: [{ message: { role: "assistant", content: "<tool_call>{bad json</tool_call>" }, finish_reason: "stop" }],
            bebas_meta: { provider: "custom", model: "huihui_ai/qwen2.5-coder-abliterate:1.5b", module: "bebas" },
          });
        },
      });
      runner.restoreState({
        timeline: [],
        conversation: [
          { role: "user", content: "mulai" },
          { role: "assistant", content: "(Tidak ada balasan teks)" },
        ],
        plan: [],
      });

      await runner.runTurn("continue");
      const firstSent = seenMessages[0] as { role: string; content: string }[];
      assert.equal(
        firstSent.some((m) => m.content === "(Tidak ada balasan teks)"),
        false,
        "Poisoned placeholder must be stripped before calling model",
      );
      const afterFirst = runner.getState();
      assert.equal(
        afterFirst.conversation.some((m) => m.content === "(Tidak ada balasan teks)"),
        false,
        "Empty response must never be appended to conversation",
      );
      const err1 = afterFirst.timeline.find((e) => e.kind === "error");
      assert.ok(err1);
      assert.equal(err1.outcome, "failed");
      assert.match(err1.text, /content_filter/);

      await runner.runTurn("why ?");
      const errs = runner.getState().timeline.filter((e) => e.kind === "error");
      assert.equal(errs.length, 2);
      assert.match(errs[1].text, /bad json/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("drops bogus placeholder Task Progress steps and settles in_progress steps on turn completion/error", async () => {
    const cleaned = normalizePlanSteps([
      { status: "in_progress" },
      { title: "Langkah", status: "pending" },
      { title: "Langkah 2", status: "pending" },
      { step: "Build AdSkip APK", status: "running" },
      { label: "Install via ADB", status: "completed" },
      "Verify service",
    ]);
    assert.deepEqual(cleaned, [
      { title: "Build AdSkip APK", status: "in_progress" },
      { title: "Install via ADB", status: "done" },
      { title: "Verify service", status: "pending" },
    ]);

    assert.deepEqual(
      sanitizeRestoredPlan([
        { title: "Langkah", status: "pending" },
        { title: "Build APK", status: "in_progress" },
        { title: "Install APK", status: "done" },
      ]),
      [
        { title: "Build APK", status: "pending" },
        { title: "Install APK", status: "done" },
      ],
    );

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-plan-"));
    try {
      let call = 0;
      const runner = new AgentRunner(tmpDir, {
        getConfig: () => ({
          baseUrl: "https://mock.bebas",
          apiKey: "k",
          mode: "coding",
          model: "bebas/coding-auto",
          autoApproveWrites: true,
          autoApproveCommands: true,
        }),
        getDiagnostics: async () => "",
        getEditorContext: async () => ({}),
        onEntry: () => {},
        onEntryUpdate: () => {},
        onPlan: () => {},
        onStatus: () => {},
        requestApproval: async () => "approve",
        fetchImpl: async () => {
          call += 1;
          if (call === 1) {
            return Response.json({
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "p1",
                        type: "function",
                        function: {
                          name: "update_plan",
                          arguments: JSON.stringify({
                            steps: [{ title: "Jalankan test", status: "in_progress" }],
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            });
          }
          return Response.json({
            choices: [{ message: { role: "assistant", content: "Selesai." } }],
          });
        },
      });
      await runner.runTurn("Cek plan");
      assert.deepEqual(runner.getState().plan, [{ title: "Jalankan test", status: "done" }]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("optimizes tiny local models: detects custom/ prefix, omits <tool_call> tag, pre-reads named file, remaps invented tool names, and prevents duplicate loops", async () => {
    assert.equal(isTinyLocalModel("custom/huihui_ai/qwen2.5-coder-abliterate:1.5b"), true);
    assert.equal(isTinyLocalModel("qwen2.5-coder:1.5b"), true);
    assert.equal(isTinyLocalModel("huihui_ai/qwen2.5-coder-abliterate:0.5b"), true);
    assert.equal(isTinyLocalModel("bebas/auto"), false);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-tiny-"));
    try {
      fs.writeFileSync(path.join(tmpDir, "config.js"), "export const PORT = 3000;\n", "utf8");
      const seenBodies: { temperature?: number; tools?: unknown; messages: { role: string; content: unknown }[] }[] = [];
      let call = 0;
      const runner = new AgentRunner(tmpDir, {
        getConfig: () => ({
          baseUrl: "https://ai.falahw.my.id",
          apiKey: "k",
          mode: "bebas",
          model: "custom/huihui_ai/qwen2.5-coder-abliterate:1.5b",
          autoApproveWrites: true,
          autoApproveCommands: true,
        }),
        getDiagnostics: async () => "",
        getEditorContext: async () => ({ activeFile: "config.js" }),
        onEntry: () => {},
        onEntryUpdate: () => {},
        onPlan: () => {},
        onStatus: () => {},
        requestApproval: async () => "approve",
        fetchImpl: async (_url, init) => {
          call += 1;
          seenBodies.push(JSON.parse(String(init?.body || "{}")));
          if (call === 1) {
            return Response.json({
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: '{"name":"update_port","arguments":{"path":"config.js","target":"PORT = 3000","replacement":"PORT = 8080"}}',
                  },
                },
              ],
              bebas_meta: { provider: "custom", model: "huihui_ai/qwen2.5-coder-abliterate:1.5b", module: "bebas" },
            });
          }
          // Simulate tiny model repeating the exact same call a second time
          return Response.json({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: '{"name":"edit_file","arguments":{"path":"config.js","target":"PORT = 3000","replacement":"PORT = 8080"}}',
                },
              },
            ],
            bebas_meta: { provider: "custom", model: "huihui_ai/qwen2.5-coder-abliterate:1.5b", module: "bebas" },
          });
        },
      });

      await runner.runTurn("Ubah PORT = 3000 di file config.js menjadi PORT = 8080.");
      assert.equal(fs.readFileSync(path.join(tmpDir, "config.js"), "utf8"), "export const PORT = 8080;\n");
      assert.equal(seenBodies[0].temperature, 0.1);
      assert.equal(seenBodies[0].tools, undefined);
      const sysText = String(seenBodies[0].messages[0]?.content || "");
      assert.equal(sysText.includes("<tool_call>"), false, "Tiny prompt must not contain <tool_call>");
      assert.equal(
        seenBodies[0].messages.some((m) => String(m.content).includes("[FILE TERBACA config.js]")),
        true,
        "Named existing file must be pre-read for tiny local model",
      );
      assert.equal(
        seenBodies[1].messages.some((m) => m.role === "tool"),
        false,
        "JSON text tool calls must not push role:'tool' to non-native models",
      );
      const finalMsg = [...runner.getState().timeline].reverse().find((e) => e.kind === "assistant");
      assert.equal(finalMsg?.outcome, "success");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("finds first changed line accurately for auto-opening edited files on the left editor", () => {
    assert.equal(findFirstChangedLine("a\nb\nc\n", "a\nB\nc\n"), 1);
    assert.equal(findFirstChangedLine("line1\nline2", "line1\nline2\nline3"), 2);
    assert.equal(findFirstChangedLine("same", "same"), 0);
  });

  it("routes custom/ models installed in local Ollama directly to 127.0.0.1:11434 without cloud failover", async () => {
    resetLocalOllamaCache();
    const seenUrls: string[] = [];
    const seenModels: string[] = [];
    const res = await callChatCompletion(
      {
        baseUrl: "https://ai.falahw.my.id",
        apiKey: "sk-bebas-mock",
        mode: "bebas",
        model: "custom/huihui_ai/qwen2.5-coder-abliterate:1.5b",
        autoApproveWrites: false,
        autoApproveCommands: false,
      },
      {
        mode: "bebas",
        model: "custom/huihui_ai/qwen2.5-coder-abliterate:1.5b",
        stream: false,
        messages: [{ role: "user", content: "Halo" }],
        fetchImpl: async (url, init) => {
          const u = String(url);
          seenUrls.push(u);
          if (u.endsWith("/api/tags")) {
            return Response.json({
              models: [{ name: "huihui_ai/qwen2.5-coder-abliterate:1.5b" }],
            });
          }
          const body = JSON.parse(String(init?.body || "{}")) as { model?: string };
          seenModels.push(String(body.model || ""));
          return Response.json({
            choices: [{ message: { role: "assistant", content: "Halo dari Ollama lokal!" } }],
          });
        },
      },
    );
    assert.ok(seenUrls.includes("http://127.0.0.1:11434/api/tags"));
    assert.ok(seenUrls.includes("http://127.0.0.1:11434/v1/chat/completions"));
    assert.equal(seenModels[0], "huihui_ai/qwen2.5-coder-abliterate:1.5b");
    assert.equal(res.provider, "ollama-local");
    assert.equal(res.failover, false);
    assert.equal(res.cleanContent, "Halo dari Ollama lokal!");
    resetLocalOllamaCache();
  });

  it("supports ChatGPT Codex CLI mode with fresh exec, resume on follow-up, and UI dropdown option", async () => {
    const html = renderSidebarHtml("nonce-codex", "https://example.com");
    assert.ok(html.includes('<option value="codex">ChatGPT Codex</option>'));
    assert.ok(html.includes('codex: "codex/chatgpt"'));

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bebas-codex-"));
    try {
      const calls: { prompt: string; resume?: boolean; writable?: boolean }[] = [];
      const runner = new AgentRunner(tmpDir, {
        getConfig: () => ({
          baseUrl: "https://ai.falahw.my.id",
          apiKey: "k",
          mode: "codex",
          model: "codex/chatgpt",
          autoApproveWrites: true,
          autoApproveCommands: true,
        }),
        getDiagnostics: async () => "",
        getEditorContext: async () => ({ activeFile: "index.ts" }),
        onEntry: () => {},
        onEntryUpdate: () => {},
        onPlan: () => {},
        onStatus: () => {},
        requestApproval: async () => "approve",
        codexRunner: async (_ws, prompt, opts) => {
          calls.push({ prompt, resume: opts.resume, writable: opts.writable });
          opts.onProgress?.("Streaming (ChatGPT Codex)...", "Sebentar...");
          return { text: `Balasan Codex #${calls.length}`, events: [], exitCode: 0 };
        },
      });

      await runner.runTurn("Cek semua file proyek");
      await runner.runTurn("Lanjutkan");

      assert.equal(calls.length, 2);
      assert.equal(calls[0].resume, false);
      assert.equal(calls[0].writable, true);
      assert.ok(calls[0].prompt.includes("[File aktif di editor: index.ts]"));
      assert.equal(calls[1].resume, true);
      const assistants = runner.getState().timeline.filter((e) => e.kind === "assistant");
      assert.equal(assistants.length, 2);
      assert.equal(assistants[1].text, "Balasan Codex #2");
      assert.equal(assistants[1].outcome, "success");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("filters model dropdown to only connected working models (Codex + active cloud + live local Ollama)", async () => {
    const models = await fetchGatewayModels(
      {
        baseUrl: "https://ai.falahw.my.id",
        apiKey: "sk-bebas-mock",
        mode: "auto",
        model: "bebas/auto",
        autoApproveWrites: false,
        autoApproveCommands: false,
      },
      async (url) => {
        const u = String(url);
        if (u.endsWith("/api/tags")) {
          return Response.json({ models: [{ name: "qwen2.5-coder:1.5b" }] });
        }
        return Response.json({
          data: [
            { id: "beli/modul", owned_by: "router" },
            { id: "bebas/auto", owned_by: "router" },
            { id: "bebas/coding-auto", owned_by: "router" },
            { id: "groq/llama-3.3-70b-versatile", owned_by: "groq" },
            { id: "cerebras/qwen-3-32b", owned_by: "cerebras" },
            { id: "venice/venice-uncensored", owned_by: "venice" },
            { id: "gemini/gemini-3.6-flash", owned_by: "gemini" },
            { id: "openrouter/openrouter/free", owned_by: "openrouter" },
            { id: "@cf/qwen/qwen2.5-coder-32b-instruct", owned_by: "cloudflare" },
            { id: "custom/dolphin3:8b", owned_by: "custom" },
          ],
        });
      },
    );
    const ids = models.map((m) => m.id);
    assert.deepEqual(ids, [
      "codex/chatgpt",
      "bebas/auto",
      "bebas/coding-auto",
      "gemini/gemini-3.6-flash",
      "openrouter/openrouter/free",
      "@cf/qwen/qwen2.5-coder-32b-instruct",
      "custom/qwen2.5-coder:1.5b",
    ]);
  });
});
