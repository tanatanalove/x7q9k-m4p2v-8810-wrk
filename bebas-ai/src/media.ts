import { getRawProviderKeys, incrementStats } from "./store";

export interface ImageGenRequest {
  prompt: string;
  model?: string;
  steps?: number;
  n?: number;
  response_format?: "b64_json" | "url";
}

interface CfImageAiRunner {
  run(
    model: string,
    inputs: Record<string, unknown>,
  ): Promise<{ image?: string; response?: string } | ReadableStream>;
}

function looksIndonesianPrompt(text: string): boolean {
  return /\b(buatkan|buat|bikin|gambar|sedang|lagi|yang|dengan|di|ke|dari|duduk|berdiri|rambut|langit|laut|pemandangan|kucing|anak|orang|gad[is]+|sekolah|selasar|tertiup|angin|mobil|kota)\b/i.test(
    text,
  );
}

async function normalizeImagePrompt(rawPrompt: string, env: Env): Promise<string> {
  const cleaned = rawPrompt
    .replace(
      /^(\/gambar|\/img|\/image|tolong\s+)?(buatkan|buat|bikin|bikinkan)?\s*(saya\s+)?gambar\s+/i,
      "",
    )
    .trim();
  const base = cleaned || rawPrompt.trim();
  if (!looksIndonesianPrompt(base) || !env.AI) return base;
  try {
    const runner = env.AI as unknown as CfImageAiRunner;
    const out = await runner.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
      messages: [
        {
          role: "system",
          content:
            "Translate the user's scene description into one concise, vivid English image-generation prompt (max 45 words, suitable for all audiences). Output ONLY the English prompt without quotes or explanations.",
        },
        { role: "user", content: base },
      ],
      max_tokens: 90,
      temperature: 0.2,
    });
    if (out && !(out instanceof ReadableStream) && typeof out.response === "string") {
      const en = out.response.trim().replace(/^["']|["']$/g, "");
      if (en.length >= 4) return en;
    }
  } catch {
    // Fallback cleanly to original prompt
  }
  return base;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let bin = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, Math.min(i + step, bytes.length)));
  }
  return btoa(bin);
}

/**
 * Generates an image from a text prompt using Cloudflare FLUX.1 Schnell,
 * translating Indonesian prompts automatically when needed.
 */
export async function handleImageGeneration(
  body: ImageGenRequest,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const rawPrompt = (body.prompt || "").trim();
  if (!rawPrompt) {
    return Response.json({ error: { message: "prompt wajib diisi" } }, { status: 400 });
  }
  const prompt = await normalizeImagePrompt(rawPrompt, env);
  const steps = Math.min(8, Math.max(1, Math.round(Number(body.steps) || 4)));

  let lastCfError = "";
  if (env.AI) {
    const runner = env.AI as unknown as CfImageAiRunner;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const out = await runner.run("@cf/black-forest-labs/flux-1-schnell", {
          prompt,
          steps,
        });
        let b64 = "";
        if (out instanceof ReadableStream) {
          const buf = await new Response(out).arrayBuffer();
          b64 = uint8ArrayToBase64(new Uint8Array(buf));
        } else if (out && typeof out.image === "string") {
          b64 = out.image;
        }
        if (b64) {
          ctx.waitUntil(incrementStats({ provider: "cloudflare:flux-1-schnell", image: true }));
          return Response.json({
            created: Math.floor(Date.now() / 1000),
            model: "@cf/black-forest-labs/flux-1-schnell",
            provider: "cloudflare",
            data: [{ b64_json: b64, revised_prompt: prompt }],
          });
        }
      } catch (cfErr) {
        lastCfError = cfErr instanceof Error ? cfErr.message : String(cfErr);
        console.warn(JSON.stringify({ event: "cf_flux_retry", attempt, error: lastCfError }));
      }
    }
  }

  // Optional Venice / HuggingFace image fallback if key exists
  const keys = await getRawProviderKeys();
  const hfKey = keys.find((k) => k.provider === "huggingface" && k.enabled && k.apiKey);
  if (hfKey) {
    const hfResp = await fetch(
      "https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${hfKey.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ inputs: prompt }),
      },
    );
    if (hfResp.ok) {
      const buf = await hfResp.arrayBuffer();
      ctx.waitUntil(incrementStats({ provider: "huggingface:flux-1-schnell", image: true }));
      return Response.json({
        created: Math.floor(Date.now() / 1000),
        model: "black-forest-labs/FLUX.1-schnell",
        provider: "huggingface",
        data: [{ b64_json: uint8ArrayToBase64(new Uint8Array(buf)), revised_prompt: prompt }],
      });
    }
  }

  return Response.json(
    {
      error: {
        message: lastCfError
          ? `Generate gambar gagal (${lastCfError}). Tambahkan token Hugging Face untuk cadangan.`
          : "Generate gambar gagal: layanan sementara sibuk. Tambahkan token Hugging Face gratis untuk cadangan.",
      },
    },
    { status: 502 },
  );
}

export type VideoEngineId = "wan21" | "ltx";

export interface VideoStartRequest {
  engine?: VideoEngineId;
  prompt: string;
  imageDataUrl?: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
  negativePrompt?: string;
  seed?: number;
}

const VIDEO_ENGINES: Record<
  VideoEngineId,
  {
    spaceUrl: string;
    imageToVideoFn: string;
    textToVideoFn?: string;
  }
> = {
  wan21: {
    spaceUrl: "https://multimodalart-wan2-1-fast.hf.space",
    imageToVideoFn: "generate_video",
  },
  ltx: {
    spaceUrl: "https://lightricks-ltx-video-distilled.hf.space",
    imageToVideoFn: "image_to_video",
    textToVideoFn: "text_to_video",
  },
};

function decodeDataUrlToBlob(dataUrl: string): { blob: Blob; filename: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) {
    throw new Error("Format gambar tidak valid (harus data:image/...;base64)");
  }
  const mime = match[1];
  const raw = atob(match[2]);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  return { blob: new Blob([bytes], { type: mime }), filename: `input.${ext}` };
}

async function getHfHeaders(): Promise<Record<string, string>> {
  const keys = await getRawProviderKeys();
  const hf = keys.find((k) => k.provider === "huggingface" && k.enabled && k.apiKey);
  return hf?.apiKey ? { Authorization: `Bearer ${hf.apiKey}` } : {};
}

async function uploadToGradioSpace(
  spaceUrl: string,
  dataUrl: string,
  hfHeaders: Record<string, string>,
): Promise<string> {
  const { blob, filename } = decodeDataUrlToBlob(dataUrl);
  const form = new FormData();
  form.append("files", blob, filename);

  const resp = await fetch(`${spaceUrl}/gradio_api/upload`, {
    method: "POST",
    headers: hfHeaders,
    body: form,
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    throw new Error(`Upload gambar ke ZeroGPU gagal (${resp.status}): ${txt.slice(0, 160)}`);
  }
  const uploaded = (await resp.json()) as string[];
  if (!Array.isArray(uploaded) || !uploaded[0]) {
    throw new Error("Respon upload Gradio tidak mengembalikan path file");
  }
  return uploaded[0];
}

function clampMultipleOf32(val: number, min: number, max: number, fallback: number): number {
  const num = Number.isFinite(val) ? val : fallback;
  const clamped = Math.min(max, Math.max(min, num));
  return Math.max(256, Math.round(clamped / 32) * 32);
}

/**
 * Starts an asynchronous Hugging Face ZeroGPU video generation task (Image-to-Video or
 * Text-to-Video) and returns an eventId that the client polls without Edge timeout.
 */
export async function startVideoGeneration(
  req: VideoStartRequest,
  ctx: ExecutionContext,
): Promise<Response> {
  const prompt = (req.prompt || "cinematic smooth motion, high quality").trim();
  const hasImage = Boolean(req.imageDataUrl && req.imageDataUrl.startsWith("data:image/"));
  const engine: VideoEngineId = req.engine === "ltx" || !hasImage ? "ltx" : "wan21";
  const spec = VIDEO_ENGINES[engine];
  const hfHeaders = await getHfHeaders();

  let uploadedPath = "";
  if (hasImage && req.imageDataUrl) {
    uploadedPath = await uploadToGradioSpace(spec.spaceUrl, req.imageDataUrl, hfHeaders);
  }

  const duration = Math.min(4, Math.max(1, Number(req.durationSeconds) || 2));
  const width = clampMultipleOf32(Number(req.width), 320, 896, engine === "wan21" ? 832 : 704);
  const height = clampMultipleOf32(Number(req.height), 256, 704, 480);
  const seed = Number.isFinite(req.seed) ? Number(req.seed) : 42;
  const negative =
    (req.negativePrompt || "").trim() || "blurry, distorted, low quality, jittery, watermark, ugly";

  let fnName = spec.imageToVideoFn;
  let data: unknown[];

  if (engine === "wan21") {
    if (!uploadedPath) {
      return Response.json(
        { error: { message: "Wan 2.1 membutuhkan gambar input untuk Gambar-ke-Video" } },
        { status: 400 },
      );
    }
    data = [
      { path: uploadedPath, meta: { _type: "gradio.FileData" } },
      prompt,
      height,
      width,
      negative,
      duration,
      1.0,
      4,
      seed,
      true,
    ];
  } else if (hasImage && uploadedPath) {
    fnName = "image_to_video";
    data = [
      prompt,
      negative,
      { path: uploadedPath, meta: { _type: "gradio.FileData" } },
      null,
      height,
      width,
      "image-to-video",
      duration,
      9,
      seed,
      true,
      1,
      true,
    ];
  } else {
    fnName = "text_to_video";
    data = [
      prompt,
      negative,
      null,
      null,
      height,
      width,
      "text-to-video",
      duration,
      9,
      seed,
      true,
      1,
      true,
    ];
  }

  const callResp = await fetch(`${spec.spaceUrl}/gradio_api/call/${fnName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...hfHeaders,
    },
    body: JSON.stringify({ data }),
  });
  if (!callResp.ok) {
    const txt = await callResp.text().catch(() => "");
    return Response.json(
      {
        error: {
          message: `Gagal memulai antrean GPU video (${callResp.status}): ${txt.slice(0, 180)}`,
        },
      },
      { status: 502 },
    );
  }

  const started = (await callResp.json()) as { event_id?: string };
  if (!started.event_id) {
    return Response.json(
      { error: { message: "Space video tidak mengembalikan event_id" } },
      { status: 502 },
    );
  }

  ctx.waitUntil(incrementStats({ provider: `hf-space:${engine}`, video: true }));
  return Response.json({
    ok: true,
    engine,
    fnName,
    spaceUrl: spec.spaceUrl,
    eventId: started.event_id,
  });
}

function extractVideoUrlFromSse(
  sseText: string,
  spaceUrl: string,
): {
  status: "pending" | "complete" | "error";
  videoUrl?: string;
  error?: string;
} {
  const blocks = sseText.split(/\r?\n\r?\n/);
  let currentStatus: "pending" | "complete" | "error" = "pending";
  let foundVideoUrl: string | undefined;
  let errorMsg: string | undefined;

  for (const block of blocks) {
    if (!block.trim()) continue;
    const lines = block.split(/\r?\n/);
    let eventName = "";
    let dataLine = "";
    for (const line of lines) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      if (line.startsWith("data:")) dataLine += line.slice(5).trim();
    }
    if (eventName === "error") {
      currentStatus = "error";
      errorMsg = dataLine || "ZeroGPU queue rate-limited or failed";
    } else if (eventName === "complete" && dataLine) {
      try {
        const parsed = JSON.parse(dataLine) as unknown[];
        if (Array.isArray(parsed) && parsed[0] && typeof parsed[0] === "object") {
          const obj = parsed[0] as {
            video?: { url?: string; path?: string };
            url?: string;
            path?: string;
          };
          const rawUrl = obj.video?.url || obj.url;
          const rawPath = obj.video?.path || obj.path;
          if (rawUrl) {
            foundVideoUrl = rawUrl;
          } else if (rawPath) {
            foundVideoUrl = `${spaceUrl}/gradio_api/file=${encodeURIComponent(rawPath)}`;
          }
          if (foundVideoUrl) currentStatus = "complete";
        }
      } catch {
        // Ignore incomplete SSE fragment
      }
    }
  }

  return { status: currentStatus, videoUrl: foundVideoUrl, error: errorMsg };
}

/**
 * Checks Gradio SSE stream cleanly with a short read budget so Edge requests return quickly.
 */
export async function pollVideoGeneration(
  engine: VideoEngineId,
  fnName: string,
  eventId: string,
): Promise<Response> {
  const spec = VIDEO_ENGINES[engine];
  if (!spec) {
    return Response.json({ error: { message: "Engine tidak dikenal" } }, { status: 400 });
  }
  const safeFn = /^[a-z0-9_]+$/i.test(fnName) ? fnName : spec.imageToVideoFn;
  const safeEvent = /^[a-zA-Z0-9_-]+$/.test(eventId) ? eventId : "";
  if (!safeEvent) {
    return Response.json({ error: { message: "eventId tidak valid" } }, { status: 400 });
  }

  const hfHeaders = await getHfHeaders();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort("poll-window"), 5500);

  let collected = "";
  try {
    const resp = await fetch(`${spec.spaceUrl}/gradio_api/call/${safeFn}/${safeEvent}`, {
      headers: hfHeaders,
      signal: controller.signal,
    });
    if (!resp.ok) {
      return Response.json(
        { status: "error", error: `ZeroGPU status HTTP ${resp.status}` },
        { status: 502 },
      );
    }
    if (resp.body) {
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      while (collected.length < 65_536) {
        const { done, value } = await reader.read();
        if (done) break;
        collected += decoder.decode(value, { stream: true });
        const check = extractVideoUrlFromSse(collected, spec.spaceUrl);
        if (check.status !== "pending") {
          controller.abort("done");
          clearTimeout(timer);
          return Response.json(check);
        }
      }
    }
  } catch {
    // Timeout or abort cleanly falls through to parse any collected events
  } finally {
    clearTimeout(timer);
  }

  const parsed = extractVideoUrlFromSse(collected, spec.spaceUrl);
  return Response.json(parsed);
}

export async function streamVideoGeneration(
  engine: VideoEngineId,
  fnName: string,
  eventId: string,
): Promise<Response> {
  const spec = VIDEO_ENGINES[engine];
  if (!spec) {
    return Response.json({ error: { message: "Engine tidak dikenal" } }, { status: 400 });
  }
  const safeFn = /^[a-z0-9_]+$/i.test(fnName) ? fnName : spec.imageToVideoFn;
  const safeEvent = /^[a-zA-Z0-9_-]+$/.test(eventId) ? eventId : "";
  if (!safeEvent) {
    return Response.json({ error: { message: "eventId tidak valid" } }, { status: 400 });
  }
  const hfHeaders = await getHfHeaders();
  const upstream = await fetch(`${spec.spaceUrl}/gradio_api/call/${safeFn}/${safeEvent}`, {
    headers: hfHeaders,
  });
  if (!upstream.ok || !upstream.body) {
    return Response.json(
      { error: { message: `ZeroGPU stream error HTTP ${upstream.status}` } },
      { status: 502 },
    );
  }
  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}

export function isAllowedVideoProxyUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return (
      u.protocol === "https:" &&
      (u.hostname === "multimodalart-wan2-1-fast.hf.space" ||
        u.hostname === "lightricks-ltx-video-distilled.hf.space" ||
        u.hostname.endsWith(".hf.space"))
    );
  } catch {
    return false;
  }
}
