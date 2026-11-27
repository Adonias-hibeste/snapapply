import { buildBot } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createLogger } from "./logger.js";

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, pretty: true });
const bot = buildBot(env, logger);

await bot.api.deleteWebhook();

process.once("SIGINT", () => void bot.stop());
process.once("SIGTERM", () => void bot.stop());

await bot.start({
  allowed_updates: ["message", "callback_query"],
  onStart: (info) => {
    logger.info({ bot: info.username }, "long polling started");
  },
});
