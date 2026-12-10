import { InlineKeyboard, type Api } from "grammy";
import type { Logger } from "pino";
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
): Promise<Worker | undefined> {
  if (!env.SUPABASE_V1_DB_URL) return undefined;
  const appUrl = env.APPLYVUE_WEB_URL?.startsWith("https://") ? env.APPLYVUE_WEB_URL : undefined;
  return startWorker({
    connectionString: env.SUPABASE_V1_DB_URL,
    appUrl,
    logger: logger.child({ part: "worker" }),
    notify: ({ chatId, text, url }) =>
      api.sendMessage(chatId, text, {
        ...(url ? { reply_markup: new InlineKeyboard().url("Open in Applyvue", url) } : {}),
      }),
  });
}
