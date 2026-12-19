import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";

const CONFIG_PATH = path.join(os.homedir(), ".bebas-ai.json");
const CLI_SESSION_PATH = path.join(os.homedir(), ".bebas-ai-session.json");
const DEFAULT_URL = "https://ai.falahw.my.id";

function loadSessionHistory() {
  try {
    if (fs.existsSync(CLI_SESSION_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CLI_SESSION_PATH, "utf8"));
      return Array.isArray(parsed.messages) ? parsed.messages : [];
    }
  } catch {
    return [];
  }
  return [];
}

function saveSessionHistory(messages) {
  fs.writeFileSync(
    CLI_SESSION_PATH,
    JSON.stringify({ updatedAt: new Date().toISOString(), messages: messages.slice(-40) }, null, 2),
    "utf8",
  );
}

function loadConfig() {
  let fileCfg = {};
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      fileCfg = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    }
  } catch {
    fileCfg = {};
  }
  return {
    baseUrl: (process.env.BEBAS_AI_URL || fileCfg.baseUrl || DEFAULT_URL).replace(/\/+$/, ""),
    apiKey: (process.env.BEBAS_AI_KEY || fileCfg.apiKey || "").trim(),
    defaultMode: fileCfg.defaultMode || "auto",
  };
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), "utf8");
}

function parseArgs(argv) {
  const opts = {
    mode: "",
    model: "",
    file: "",
    image: "",
    key: "",
    url: "",
    stream: true,
    positionals: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--mode" || arg === "-m") opts.mode = argv[++i] || "";
    else if (arg === "--model") opts.model = argv[++i] || "";
    else if (arg === "--file" || arg === "-f") opts.file = argv[++i] || "";
    else if (arg === "--image" || arg === "-i") opts.image = argv[++i] || "";
    else if (arg === "--key" || arg === "-k") opts.key = argv[++i] || "";
    else if (arg === "--url" || arg === "-u") opts.url = argv[++i] || "";
    else if (arg === "--continue" || arg === "-c") opts.continueSession = true;
    else if (arg === "--new") opts.resetSession = true;
    else if (arg === "--no-stream") opts.stream = false;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else opts.positionals.push(arg);
  }
  return opts;
}

function fileToDataUrl(imgPath) {
  const buf = fs.readFileSync(imgPath);
  const ext = path.extname(imgPath).toLowerCase();
  const mime =
    ext === ".png"
      ? "image/png"
      : ext === ".webp"
        ? "image/webp"
        : ext === ".gif"
          ? "image/gif"
          : "image/jpeg";
  return `data:${mime};base64,${buf.toString("base64")}`;
}

async function runPrompt(cfg, messages, { mode, model, stream }) {
  const chosenModel =
    model ||
    (mode === "auto"
      ? "bebas/auto"
      : mode === "browse"
        ? "bebas/browse"
        : mode === "bebas"
          ? "bebas/uncensored"
          : mode === "android"
            ? "bebas/android-debug"
            : mode === "web"
              ? "bebas/web-debug"
              : mode === "security"
                ? "bebas/security-audit"
                : mode === "vision"
                  ? "bebas/vision-coding"
                  : mode === "reasoning"
                    ? "bebas/deepseek"
                    : "bebas/coding-auto");

  const resp = await fetch(`${cfg.baseUrl}/v1/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "BebasAI-CLI/1.0",
    },
    body: JSON.stringify({ model: chosenModel, mode, stream, messages }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`HTTP ${resp.status}: ${errText}`);
  }

  const modUsed = resp.headers.get("X-Bebas-Module");
  const provider = resp.headers.get("X-Bebas-Provider") || "gateway";
  const servedModel = resp.headers.get("X-Bebas-Model") || chosenModel;
  process.stderr.write(`[${modUsed ? `modul:${modUsed} • ` : ""}${provider} • ${servedModel}]\n`);

  if (
    stream &&
    resp.body &&
    (resp.headers.get("content-type") || "").includes("text/event-stream")
  ) {
    const decoder = new TextDecoder();
    let buf = "";
    let full = "";
    for await (const chunk of resp.body) {
      buf += decoder.decode(chunk, { stream: true });
      let nl = buf.indexOf("\n");
      while (nl >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        nl = buf.indexOf("\n");
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed.choices?.[0]?.delta?.content || "";
          if (delta) {
            process.stdout.write(delta);
            full += delta;
          }
        } catch {
          // Ignore malformed keepalive fragment
        }
      }
    }
    process.stdout.write("\n");
    return full;
  }

  const json = await resp.json();
  const content = json.choices?.[0]?.message?.content || "";
  process.stdout.write(content + "\n");
  return content;
}

function printHelp() {
  console.log(`Bebas AI CLI — Terhubung ke Pool 24 Jam (https://ai.falahw.my.id)

Pemakaian:
  bebas setup --key sk-bebas-... [--url https://ai.falahw.my.id]
  bebas status
  bebas "pertanyaan coding atau bug"
  bebas --mode android --file logcat.txt "analisa crash ini"
  bebas --mode web --file app.ts "perbaiki error CORS"
  bebas --mode security --file auth.ts "audit OWASP Top 10"
  bebas --mode browse "cari info rilis Node 24"
  bebas --mode reasoning "mikir mendalam arsitektur microservice"
  bebas --mode bebas "pertanyaan open-weight tanpa sensor"
  bebas --image screenshot.png "kenapa build gagal?"
  bebas --continue "lanjutkan perbaikan tadi pakai model lain"
  bebas                  (masuk mode chat interaktif dengan riwayat tersimpan)`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const cfg = loadConfig();
  const cmd = opts.positionals[0];

  if (cmd === "setup") {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const url =
      opts.url || (await rl.question(`URL Gateway [${cfg.baseUrl}]: `)).trim() || cfg.baseUrl;
    const apiKey =
      opts.key ||
      (await rl.question("API Key (sk-bebas-... dari https://ai.falahw.my.id/): ")).trim();
    rl.close();
    if (!apiKey) {
      console.error("API Key wajib diisi.");
      process.exit(1);
    }
    saveConfig({ ...cfg, baseUrl: url.replace(/\/+$/, ""), apiKey });
    console.log(`Tersimpan di ${CONFIG_PATH}`);
    return;
  }

  if (cmd === "status") {
    const h = await fetch(`${cfg.baseUrl}/health`).then((r) => r.json());
    console.log("Health:", JSON.stringify(h));
    if (cfg.apiKey) {
      const mRes = await fetch(`${cfg.baseUrl}/v1/models`, {
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
      });
      if (mRes.ok) {
        const mJson = await mRes.json();
        console.log("Models available:", mJson.data?.length || 0);
      } else {
        console.log("Auth check HTTP:", mRes.status);
      }
    }
    return;
  }

  if (!cfg.apiKey) {
    console.error("Belum ada API key. Jalankan dulu: bebas setup --key sk-bebas-...");
    process.exit(1);
  }

  const mode = opts.mode || cfg.defaultMode || "auto";

  if (opts.positionals.length === 0 && !opts.file && !opts.image) {
    console.log(
      `Mode interaktif Bebas AI (${cfg.baseUrl}, mode=${mode}). Ketik /mode <nama>, /model <id>, /new, atau /exit`,
    );
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const history = opts.resetSession ? [] : loadSessionHistory();
    if (history.length > 0) {
      console.log(`Melanjutkan ${history.length} pesan sebelumnya (ketik /new untuk mulai baru).`);
    }
    let activeMode = mode;
    let activeModel = opts.model;
    try {
      while (true) {
        const line = (await rl.question(`\n[${activeMode}]> `)).trim();
        if (!line) continue;
        if (line === "/exit" || line === "/quit") break;
        if (line === "/new") {
          history.length = 0;
          saveSessionHistory(history);
          console.log("Riwayat sesi direset.");
          continue;
        }
        if (line.startsWith("/mode ")) {
          activeMode = line.slice(6).trim() || "coding";
          console.log(`Mode diubah ke: ${activeMode} (konteks chat tetap terbawa)`);
          continue;
        }
        if (line.startsWith("/model ")) {
          activeModel = line.slice(7).trim();
          console.log(`Model diubah ke: ${activeModel} (konteks chat tetap terbawa)`);
          continue;
        }
        history.push({ role: "user", content: line });
        const reply = await runPrompt(cfg, history, {
          mode: activeMode,
          model: activeModel,
          stream: true,
        });
        history.push({ role: "assistant", content: reply });
        saveSessionHistory(history);
      }
    } finally {
      rl.close();
    }
    return;
  }

  let prompt = opts.positionals.join(" ").trim();
  if (opts.file) {
    const fileContent = fs.readFileSync(opts.file, "utf8");
    prompt = `${prompt || "Analisa file berikut:"}\n\nFile: ${opts.file}\n\`\`\`\n${fileContent}\n\`\`\``;
  }

  const content = opts.image
    ? [
        { type: "text", text: prompt || "Analisa gambar error/kode ini dan berikan perbaikannya." },
        { type: "image_url", image_url: { url: fileToDataUrl(opts.image) } },
      ]
    : prompt;

  const prior = opts.resetSession ? [] : opts.continueSession ? loadSessionHistory() : [];
  const messages = [...prior, { role: "user", content }];
  const reply = await runPrompt(cfg, messages, {
    mode: opts.image && !opts.mode ? "vision" : mode,
    model: opts.model,
    stream: opts.stream,
  });
  saveSessionHistory([
    ...prior,
    { role: "user", content: typeof content === "string" ? content : prompt || "[Gambar]" },
    { role: "assistant", content: reply },
  ]);
}

main().catch((err) => {
  console.error("Error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
