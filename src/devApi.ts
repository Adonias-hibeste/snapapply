import { createServer } from "node:http";
import { join } from "node:path";
import { Api } from "grammy";
import { loadEnv } from "./config/env.js";
import { createDb } from "./db/client.js";
import { MemoryRepository } from "./db/memoryRepository.js";
import type { Repository } from "./db/repository.js";
import { SupabaseRepository } from "./db/supabaseRepository.js";
import { createWeb } from "./http/web.js";
import { createLogger } from "./logger.js";

// The app's API on its own, without the bot, so the app can be worked on while the live bot runs.
const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, pretty: true });
if (env.NODE_ENV === "production") throw new Error("dev:api is for local development only");

const repo: Repository =
  env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? new SupabaseRepository(createDb(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY))
    : new MemoryRepository();
// Only the Telegram login button needs the username, so the API still starts without Telegram.
const botUsername = await new Api(env.TELEGRAM_BOT_TOKEN)
  .getMe()
  .then((me) => me.username ?? "")
  .catch(() => {
    logger.warn("could not reach Telegram, the login button is disabled");
    return "";
  });

const web = createWeb({
  botToken: env.TELEGRAM_BOT_TOKEN,
  botUsername,
  ownerId: env.OWNER_TELEGRAM_ID,
  repo,
  production: false,
  appDir: join(process.cwd(), "dist", "web"),
});

createServer(web.handle).listen(env.PORT, () => {
  logger.info({ port: env.PORT }, "app api listening");
});
