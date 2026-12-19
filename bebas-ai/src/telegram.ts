import {
  getChatThread,
  getTelegramConfig,
  listChatThreads,
  saveChatThread,
  saveTelegramConfig,
  type ChatThreadRecord,
} from "./store";

interface TelegramSendDocResult {
  ok: boolean;
  description?: string;
  result?: {
    message_id?: number;
    document?: { file_id?: string };
  };
}

/**
 * Uploads an isolated Bebas AI chat thread JSON backup (`bebas_ai_chat_<id>.json`)
 * to the configured Telegram channel without touching unrelated channel documents.
 */
export async function syncThreadToTelegram(
  thread: ChatThreadRecord,
  env: Env,
): Promise<{ ok: boolean; fileId?: string; messageId?: number; error?: string }> {
  const cfg = await getTelegramConfig(env);
  if (!cfg.botToken || !cfg.channelId) {
    return { ok: false, error: "Bot Token atau Channel ID Telegram belum diatur" };
  }

  const payloadJson = JSON.stringify(
    {
      schema: "bebas-ai-chat-v1",
      syncedAt: new Date().toISOString(),
      thread,
    },
    null,
    2,
  );

  const form = new FormData();
  form.append("chat_id", cfg.channelId);
  form.append(
    "caption",
    `#BEBAS_AI_CHAT ${thread.id} | ${thread.title.slice(0, 60)} (${thread.model})`,
  );
  form.append(
    "document",
    new Blob([payloadJson], { type: "application/json" }),
    `bebas_ai_chat_${thread.id}.json`,
  );

  const resp = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(cfg.botToken)}/sendDocument`,
    { method: "POST", body: form },
  );
  const data = (await resp.json().catch(() => null)) as TelegramSendDocResult | null;
  if (!resp.ok || !data?.ok || !data.result?.document?.file_id) {
    const err = data?.description || `Telegram HTTP ${resp.status}`;
    await saveTelegramConfig({ lastError: err }, env);
    return { ok: false, error: err };
  }

  const fileId = data.result.document.file_id;
  const messageId = data.result.message_id;
  await Promise.all([
    saveChatThread({
      ...thread,
      telegramFileId: fileId,
      telegramMessageId: messageId,
    }),
    saveTelegramConfig({ lastSyncAt: new Date().toISOString(), lastError: null }, env),
  ]);
  return { ok: true, fileId, messageId };
}

export async function testTelegramChannel(
  botToken: string,
  channelId: string,
  env: Env,
): Promise<{ ok: boolean; fileId?: string; error?: string }> {
  const cleanToken = botToken.trim();
  const cleanChannel = channelId.trim();
  if (!cleanToken || !cleanChannel) {
    return { ok: false, error: "Bot Token dan Channel ID wajib diisi" };
  }

  const indexSnapshot = await listChatThreads();
  const form = new FormData();
  form.append("chat_id", cleanChannel);
  form.append("caption", "#BEBAS_AI_INDEX Sinkronisasi Bebas AI Chat JSON aktif");
  form.append(
    "document",
    new Blob(
      [
        JSON.stringify(
          {
            schema: "bebas-ai-index-v1",
            updatedAt: new Date().toISOString(),
            threads: indexSnapshot,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
    "bebas_ai_chat_index.json",
  );

  const resp = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(cleanToken)}/sendDocument`,
    { method: "POST", body: form },
  );
  const data = (await resp.json().catch(() => null)) as TelegramSendDocResult | null;
  if (!resp.ok || !data?.ok || !data.result?.document?.file_id) {
    const err = data?.description || `Telegram HTTP ${resp.status}`;
    await saveTelegramConfig({ lastError: err }, env);
    return { ok: false, error: err };
  }
  await saveTelegramConfig(
    {
      botToken: cleanToken,
      channelId: cleanChannel,
      lastSyncAt: new Date().toISOString(),
      lastError: null,
    },
    env,
  );
  return { ok: true, fileId: data.result.document.file_id };
}

export async function restoreThreadFromTelegramFileId(
  fileId: string,
  env: Env,
): Promise<{ ok: boolean; thread?: ChatThreadRecord; error?: string }> {
  const cfg = await getTelegramConfig(env);
  if (!cfg.botToken) {
    return { ok: false, error: "Bot Token Telegram belum dikonfigurasi" };
  }
  const cleanFileId = fileId.trim();
  if (!cleanFileId) return { ok: false, error: "file_id wajib diisi" };

  const metaResp = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(cfg.botToken)}/getFile?file_id=${encodeURIComponent(cleanFileId)}`,
  );
  const metaJson = (await metaResp.json().catch(() => null)) as {
    ok?: boolean;
    description?: string;
    result?: { file_path?: string };
  } | null;

  const filePath = metaJson?.result?.file_path;
  if (!metaResp.ok || !metaJson?.ok || !filePath) {
    return {
      ok: false,
      error: metaJson?.description || `Telegram getFile HTTP ${metaResp.status}`,
    };
  }

  const dlResp = await fetch(
    `https://api.telegram.org/file/bot${encodeURIComponent(cfg.botToken)}/${filePath}`,
  );
  if (!dlResp.ok) {
    return { ok: false, error: `Download JSON gagal (HTTP ${dlResp.status})` };
  }
  const parsed = (await dlResp.json().catch(() => null)) as {
    schema?: string;
    thread?: ChatThreadRecord;
  } | null;

  if (!parsed?.thread || !Array.isArray(parsed.thread.messages)) {
    return { ok: false, error: "Format file JSON bukan backup chat Bebas AI yang valid" };
  }

  const restored = await saveChatThread({
    ...parsed.thread,
    telegramFileId: cleanFileId,
  });
  const loaded = await getChatThread(restored.id);
  return { ok: true, thread: loaded ?? restored };
}
