import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

function loadCredentials() {
  const cfgPath = path.join(os.homedir(), ".bebas-ai.json");
  let fileCfg = {};
  try {
    if (fs.existsSync(cfgPath)) {
      fileCfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    }
  } catch {
    fileCfg = {};
  }
  return {
    baseUrl: (process.env.BEBAS_AI_URL || fileCfg.baseUrl || "https://ai.falahw.my.id").replace(
      /\/+$/,
      "",
    ),
    apiKey: (process.env.BEBAS_AI_KEY || fileCfg.apiKey || "").trim(),
  };
}

const creds = loadCredentials();
const rl = readline.createInterface({ input: process.stdin, terminal: false });

function writeJsonRpc(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }

  if (msg.method && msg.method.startsWith("notifications/")) {
    return;
  }

  if (!creds.apiKey) {
    if (msg.method === "initialize") {
      writeJsonRpc({
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "bebas-ai", version: "1.0.0" },
        },
      });
      return;
    }
    writeJsonRpc({
      jsonrpc: "2.0",
      id: msg.id ?? null,
      error: {
        code: -32001,
        message: "BEBAS_AI_KEY belum diatur. Set env BEBAS_AI_KEY atau jalankan bebas setup.",
      },
    });
    return;
  }

  try {
    const resp = await fetch(`${creds.baseUrl}/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "BebasAI-MCP/1.0",
      },
      body: JSON.stringify(msg),
    });
    if (resp.status === 204) return;
    const data = await resp.json();
    writeJsonRpc(data);
  } catch (err) {
    writeJsonRpc({
      jsonrpc: "2.0",
      id: msg.id ?? null,
      error: {
        code: -32603,
        message: err instanceof Error ? err.message : String(err),
      },
    });
  }
});
