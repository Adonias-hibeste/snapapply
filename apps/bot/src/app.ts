import { Api, type Bot } from "grammy";
import type { Logger } from "pino";
import { OpenRouterProvider } from "@applyvue/ai/openrouter";
import { createBot } from "./bot/bot.js";
import { telegramDownloader } from "./bot/download.js";
import { Intake, type Reply } from "./bot/intake.js";
import { MemoryUpdateStore, type UpdateStore } from "./bot/middleware/dedupe.js";
import type { Env } from "./config/env.js";
import { createDb } from "@applyvue/db/client";
import { createV1Db } from "@applyvue/db/v1/client";
import { SupabaseAccountLinks } from "@applyvue/db/v1/accountLinks";
import { SupabaseUpdateStore } from "@applyvue/db/updateStore";
import { ProfileCommands } from "./bot/profileCommands.js";
import { Drafting } from "./bot/drafting.js";
import { Tracking } from "./bot/tracking.js";
import { MemoryRepository } from "@applyvue/db/memoryRepository";
import type { Repository } from "@applyvue/core/repository";
import { SupabaseRepository } from "@applyvue/db/supabaseRepository";
import { ProfileStore } from "@applyvue/core/profile/store";
import type { ProfileDocs } from "@applyvue/core/profile/docs";
import { DatabaseDocs } from "@applyvue/db/databaseDocs";
import { FileDocs } from "@applyvue/db/fileDocs";

export interface App {
  bot: Bot;
  intake: Intake;
  repo: Repository;
  appUrl: string | undefined;
  // Drafts a follow-up from the app. The result arrives in the owner's Telegram chat.
  draftFollowUp: (id: string) => Promise<void>;
}

// The companion app needs a public https address, because Telegram only opens Mini Apps over https.
export function appUrlFor(env: Env): string | undefined {
  const base = env.PUBLIC_URL ?? env.RENDER_EXTERNAL_URL;
  return base?.startsWith("https://") ? new URL("/app/", base).toString() : undefined;
}

export async function assertDatabaseReady(repo: Repository): Promise<void> {
  try {
    await repo.getSettings();
  } catch (error) {
    throw new Error(
      "The database is not ready. Run the SQL in supabase/migrations on your Supabase project.",
      { cause: error },
    );
  }
}

export function buildApp(env: Env, logger: Logger): App {
  let updates: UpdateStore;
  let repo: Repository;
  let databaseDocs: ProfileDocs | null = null;
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const db = createDb(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    updates = new SupabaseUpdateStore(db);
    repo = new SupabaseRepository(db);
    databaseDocs = new DatabaseDocs(db);
  } else {
    logger.warn("Supabase not configured, jobs are kept in memory only");
    updates = new MemoryUpdateStore();
    repo = new MemoryRepository();
  }
  const provider = new OpenRouterProvider({ apiKey: env.OPENROUTER_API_KEY });
  const source = env.PROFILE_SOURCE ?? (env.NODE_ENV === "production" ? "database" : "files");
  if (source === "database" && !databaseDocs) {
    throw new Error("PROFILE_SOURCE=database needs Supabase");
  }
  const store = new ProfileStore(
    source === "database" && databaseDocs ? databaseDocs : new FileDocs(env.PROFILE_DIR),
  );
  const drafting = new Drafting({
    ai: {
      provider,
      draftModel: env.MODEL_DRAFT,
      checkModel: env.MODEL_CHECK,
    },
    extractModel: env.MODEL_EXTRACT,
    store,
    repo,
    logger,
  });
  const intake = new Intake({
    next: drafting,
    provider,
    model: env.MODEL_EXTRACT,
    download: telegramDownloader(new Api(env.TELEGRAM_BOT_TOKEN), env.TELEGRAM_BOT_TOKEN),
    logger,
  });
  const profiles = new ProfileCommands({
    store,
    provider,
    model: env.MODEL_DRAFT,
    logger,
  });
  const bot = createBot({
    token: env.TELEGRAM_BOT_TOKEN,
    ownerId: env.OWNER_TELEGRAM_ID,
    updates,
    intake,
    drafting,
    tracking: new Tracking(repo),
    profiles,
    logger,
    appUrl: appUrlFor(env),
    // Accounts from the v1 web app link their Telegram chat here.
    accountLinks:
      env.SUPABASE_V1_URL && env.SUPABASE_V1_SECRET_KEY
        ? new SupabaseAccountLinks(createV1Db(env.SUPABASE_V1_URL, env.SUPABASE_V1_SECRET_KEY))
        : undefined,
  });
  const chat = env.OWNER_TELEGRAM_ID;
  const toOwner: Reply = async (text, options) =>
    (
      await bot.api.sendMessage(chat, text, {
        ...(options?.html ? { parse_mode: "HTML" as const } : {}),
        ...(options?.keyboard ? { reply_markup: options.keyboard } : {}),
        link_preview_options: { is_disabled: true },
      })
    ).message_id;
  toOwner.edit = async (messageId, text, options) => {
    await bot.api.editMessageText(chat, messageId, text, {
      ...(options?.html ? { parse_mode: "HTML" as const } : {}),
      ...(options?.keyboard ? { reply_markup: options.keyboard } : {}),
      link_preview_options: { is_disabled: true },
    });
  };
  const draftFollowUp = (id: string): Promise<void> => {
    intake.run(toOwner, () => drafting.followUp(id, toOwner));
    return Promise.resolve();
  };

  return { bot, intake, repo, appUrl: appUrlFor(env), draftFollowUp };
}
