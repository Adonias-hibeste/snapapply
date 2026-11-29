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
import { ProfileStore } from "./profile/store.js";

export interface App {
  bot: Bot;
  intake: Intake;
}

export function buildApp(env: Env, logger: Logger): App {
  let updates: UpdateStore;
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    updates = new SupabaseUpdateStore(createDb(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY));
  } else {
    logger.warn("Supabase not configured, using in-memory update dedupe");
    updates = new MemoryUpdateStore();
  }
  const provider = new OpenRouterProvider({ apiKey: env.OPENROUTER_API_KEY });
  const intake = new Intake({
    provider,
    model: env.MODEL_EXTRACT,
    download: telegramDownloader(new Api(env.TELEGRAM_BOT_TOKEN), env.TELEGRAM_BOT_TOKEN),
    logger,
  });
  const profiles = new ProfileCommands({
    store: new ProfileStore(env.PROFILE_DIR),
    provider,
    model: env.MODEL_DRAFT,
    logger,
  });
  const bot = createBot({
    token: env.TELEGRAM_BOT_TOKEN,
    ownerId: env.OWNER_TELEGRAM_ID,
    updates,
    intake,
    profiles,
    logger,
  });
  return { bot, intake };
}
