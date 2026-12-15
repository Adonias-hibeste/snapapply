import { InlineKeyboard, type Api } from "grammy";
import type { Logger } from "pino";
import type { AiProvider } from "@applyvue/ai/provider";
import { createMailer } from "@applyvue/core/mail";
import { pdfText, storageDownloader } from "@applyvue/worker/sources/files";
import { startWorker, type Worker } from "@applyvue/worker/worker";
import { createV1Db } from "@applyvue/db/v1/client";
import { resetDemo } from "@applyvue/db/v1/demo";
import { storageClient } from "@applyvue/worker/export/storage";
import { chromiumRenderer } from "@applyvue/worker/deal/pdf";
import { reminderKeyboard } from "../bot/tracking.js";
import type { Env } from "../config/env.js";

/**
 * Starts the v1 background worker inside this process when its database is configured. It sends
 * reminders for accounts linked on the web app, the owner's included once their chat is linked;
 * until then the owner's reminders come from scheduler/followups.ts.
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
    mailer:
      env.RESEND_API_KEY && env.MAIL_FROM
        ? createMailer({
            live: true,
            resendKey: env.RESEND_API_KEY,
            from: env.MAIL_FROM,
            mailpitUrl: "",
          })
        : undefined,
    // The public demo, rebuilt every hour (D88).
    resetDemo:
      env.DEMO_MODE === "on" && env.SUPABASE_V1_URL && env.SUPABASE_V1_SECRET_KEY
        ? (() => {
            const db = createV1Db(env.SUPABASE_V1_URL, env.SUPABASE_V1_SECRET_KEY);
            return () => resetDemo(db);
          })()
        : undefined,
    // Signed deal PDFs, when the host has a Chromium.
    pdfRenderer: env.CHROMIUM_PATH ? chromiumRenderer(env.CHROMIUM_PATH) : undefined,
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
    // Jobs captured on the web: pasted posts, links and screenshots (8 MB each).
    captures:
      env.SUPABASE_V1_URL && env.SUPABASE_V1_SECRET_KEY
        ? {
            provider,
            model: env.MODEL_EXTRACT,
            downloadFile: storageDownloader(
              env.SUPABASE_V1_URL,
              env.SUPABASE_V1_SECRET_KEY,
              "captures",
              8 * 1024 * 1024,
            ),
          }
        : undefined,
    // Data exports: read the workspace's files and write the archive to storage.
    exports:
      env.SUPABASE_V1_URL && env.SUPABASE_V1_SECRET_KEY
        ? { files: storageClient(env.SUPABASE_V1_URL, env.SUPABASE_V1_SECRET_KEY) }
        : undefined,
    // Fit scores for jobs from the web and the bot, with the extraction model.
    fit:
      env.SUPABASE_V1_URL && env.SUPABASE_V1_SECRET_KEY
        ? { provider, model: env.MODEL_EXTRACT }
        : undefined,
    // Proposal drafts for the web app, with the bot's draft and check models.
    drafts:
      env.SUPABASE_V1_URL && env.SUPABASE_V1_SECRET_KEY
        ? { provider, draftModel: env.MODEL_DRAFT, checkModel: env.MODEL_CHECK }
        : undefined,
    // Voice profiles from the user's own messages, with the extraction model.
    voice:
      env.SUPABASE_V1_URL && env.SUPABASE_V1_SECRET_KEY
        ? { provider, model: env.MODEL_EXTRACT }
        : undefined,
    notify: ({ chatId, applicationId, text, url }) => {
      // The owner's chat drafts from Telegram, so it gets the same buttons as the old reminders.
      const keyboard =
        applicationId && chatId === String(env.OWNER_TELEGRAM_ID)
          ? reminderKeyboard(applicationId).row()
          : new InlineKeyboard();
      if (url) keyboard.url("Open in Applyvue", url);
      return api.sendMessage(chatId, text, {
        ...(keyboard.inline_keyboard.flat().length ? { reply_markup: keyboard } : {}),
      });
    },
  });
}
