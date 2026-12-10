import { createServer } from "node:http";
import { join } from "node:path";
import { Api } from "grammy";
import { loadEnv } from "./config/env.js";
import { createDb } from "@applyvue/db/client";
import { MemoryRepository } from "@applyvue/db/memoryRepository";
import type { Repository } from "@applyvue/core/repository";
import { SupabaseRepository } from "@applyvue/db/supabaseRepository";
import { createWeb } from "./http/web.js";
import { demoFollowUp, demoRepository } from "@applyvue/db/seed";
import { createLogger } from "./logger.js";
import { PACKAGE_ROOT } from "./paths.js";

// The app's API on its own, without the bot, so the app can be worked on while the live bot runs.
const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, pretty: true });
if (env.NODE_ENV === "production") throw new Error("dev:api is for local development only");

// DEMO=1 serves invented data only, for screenshots and the demo video.
const demo = process.env.DEMO === "1";
const demoRepo = demo ? await demoRepository() : null;
const repo: Repository = demoRepo
  ? demoRepo
  : env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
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
  demo,
  ...(demoRepo ? { draftFollowUp: (id: string) => demoFollowUp(demoRepo, id) } : {}),
  appDir: join(PACKAGE_ROOT, "dist", "web"),
});

createServer(web.handle).listen(env.PORT, () => {
  logger.info({ port: env.PORT }, "app api listening");
});
