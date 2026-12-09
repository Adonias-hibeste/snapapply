import { Api, type Bot } from "grammy";
import type { Logger } from "pino";
import { OpenRouterProvider } from "./ai/openrouter.js";
import { createBot } from "./bot/bot.js";
import { telegramDownloader } from "./bot/download.js";
import { Intake } from "./bot/intake.js";
import { MemoryUpdateStore, type UpdateStore } from "./bot/middleware/dedupe.js";
import type { Env } from "./config/env.js";
import { createDb } from "./db/client.js";
import { SupabaseUpdateStore } from "./db/updateStore.js";
import { ProfileCommands } from "./bot/profileCommands.js";
import { Drafting } from "./bot/drafting.js";
import { Tracking } from "./bot/tracking.js";
import { MemoryRepository } from "./db/memoryRepository.js";
import type { Repository } from "./db/repository.js";
import { SupabaseRepository } from "./db/supabaseRepository.js";
import { ProfileStore } from "./profile/store.js";
import { DatabaseDocs, type ProfileDocs } from "./profile/docs.js";

export interface App {
  bot: Bot;
  intake: Intake;
  repo: Repository;
  appUrl: string | undefined;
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
    source === "database" && databaseDocs ? databaseDocs : env.PROFILE_DIR,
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
  });
  return { bot, intake, repo, appUrl: appUrlFor(env) };
}
