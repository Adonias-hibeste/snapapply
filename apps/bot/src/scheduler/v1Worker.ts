import { InlineKeyboard, type Api } from "grammy";
import type { Logger } from "pino";
import type { AiProvider } from "@applyvue/ai/provider";
import { pdfText, storageDownloader } from "@applyvue/worker/sources/files";
import { startWorker, type Worker } from "@applyvue/worker/worker";
import type { Env } from "../config/env.js";

/**
 * Starts the v1 background worker inside this process when its database is configured. It sends
 * reminders for accounts linked on the web app; the owner's old reminders keep running from
 * scheduler/followups.ts until the cut-over.
 */
export async function startV1Worker(
  env: Env,
  api: Api,
  logger: Logger,
  provider: AiProvider,
): Promise<Worker | undefined> {
  if (!env.SUPABASE_V1_DB_URL) return undefined;
  const appUrl = env.APPLYVUE_WEB_URL?.startsWith("https://") ? env.APPLYVUE_WEB_URL : undefined;
  return startWorker({
    connectionString: env.SUPABASE_V1_DB_URL,
    appUrl,
    logger: logger.child({ part: "worker" }),
    // Reading CVs and websites needs the storage key to fetch uploaded files.
    sources:
      env.SUPABASE_V1_URL && env.SUPABASE_V1_SECRET_KEY
        ? {
            provider,
            model: env.MODEL_EXTRACT,
            downloadFile: storageDownloader(env.SUPABASE_V1_URL, env.SUPABASE_V1_SECRET_KEY),
            pdfText,
          }
        : undefined,
    notify: ({ chatId, text, url }) =>
      api.sendMessage(chatId, text, {
        ...(url ? { reply_markup: new InlineKeyboard().url("Open in Applyvue", url) } : {}),
      }),
  });
}
