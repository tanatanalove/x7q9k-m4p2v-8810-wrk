import crypto from "node:crypto";
import http from "node:http";

const PORT = Number(process.env.PORT || 8788);
const OLLAMA_BASE = (process.env.OLLAMA_BASE || "http://127.0.0.1:11434/v1").replace(/\/+$/, "");
const LOCAL_API_KEY = process.env.LOCAL_API_KEY || "";

function safeBearerEquals(headerValue, expectedSecret) {
  const provided = (headerValue || "").startsWith("Bearer ") ? headerValue.slice(7).trim() : "";
  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(expectedSecret).digest();
  return crypto.timingSafeEqual(a, b);
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(payload);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    });
    return res.end();
  }

  if (LOCAL_API_KEY && url.pathname.startsWith("/v1/")) {
    if (!safeBearerEquals(req.headers.authorization, LOCAL_API_KEY)) {
      return sendJson(res, 401, { error: { message: "Invalid LOCAL_API_KEY" } });
    }
  }

  if (url.pathname === "/health") {
    let ollamaReachable = false;
    try {
      const r = await fetch(`${OLLAMA_BASE}/models`);
      ollamaReachable = r.ok;
    } catch {
      ollamaReachable = false;
    }
    return sendJson(res, 200, {
      ok: true,
      service: "bebas-ai-local-gateway",
      ollamaBase: OLLAMA_BASE,
      ollamaReachable,
    });
  }

  if (url.pathname.startsWith("/v1/")) {
    try {
      const bodyText =
        req.method === "GET" || req.method === "HEAD" ? undefined : await readBody(req);
      const upstream = await fetch(`${OLLAMA_BASE}${url.pathname.slice(3)}${url.search}`, {
        method: req.method,
        headers: { "Content-Type": "application/json" },
        body: bodyText,
      });
      const headers = {
        "Content-Type": upstream.headers.get("content-type") || "application/json",
        "Access-Control-Allow-Origin": "*",
      };
      res.writeHead(upstream.status, headers);
      if (!upstream.body) return res.end();
      for await (const chunk of upstream.body) {
        res.write(chunk);
      }
      return res.end();
    } catch (err) {
      return sendJson(res, 502, {
        error: {
          message: `Ollama lokal tidak aktif di ${OLLAMA_BASE}. Jalankan 'ollama serve' atau install Ollama dulu.`,
          detail: err instanceof Error ? err.message : String(err),
        },
      });
    }
  }

  return sendJson(res, 404, { error: "Not Found" });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[bebas-ai local] listening at http://127.0.0.1:${PORT}/v1 -> ${OLLAMA_BASE}`);
});
