import type { Bot } from "grammy";
import type { Logger } from "pino";
import { createBot } from "./bot/bot.js";
import { MemoryUpdateStore, type UpdateStore } from "./bot/middleware/dedupe.js";
import type { Env } from "./config/env.js";
import { createDb } from "./db/client.js";
import { SupabaseUpdateStore } from "./db/updateStore.js";

export function buildBot(env: Env, logger: Logger): Bot {
  let updates: UpdateStore;
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    updates = new SupabaseUpdateStore(createDb(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY));
  } else {
    logger.warn("Supabase not configured, using in-memory update dedupe");
    updates = new MemoryUpdateStore();
  }
  return createBot({
    token: env.TELEGRAM_BOT_TOKEN,
    ownerId: env.OWNER_TELEGRAM_ID,
    updates,
    logger,
  });
}
