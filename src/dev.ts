import { assertDatabaseReady, buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createLogger } from "./logger.js";
import { startFollowupScheduler } from "./scheduler/followups.js";

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, pretty: true });
const { bot, repo } = buildApp(env, logger);

await assertDatabaseReady(repo);
// Long polling removes the webhook, which would silently take the live bot offline.
const { url: liveWebhook } = await bot.api.getWebhookInfo();
if (liveWebhook && process.env.TAKE_OVER_LIVE_BOT !== "1") {
  logger.error(
    "The bot is live on a server. Running locally would disconnect it. To do it anyway: TAKE_OVER_LIVE_BOT=1 npm run dev, then restart the server afterwards.",
  );
  process.exit(1);
}
await bot.api.deleteWebhook();

process.once("SIGINT", () => void bot.stop());
process.once("SIGTERM", () => void bot.stop());

startFollowupScheduler(
  repo,
  (text, keyboard) => bot.api.sendMessage(env.OWNER_TELEGRAM_ID, text, { reply_markup: keyboard }),
  logger,
);

await bot.start({
  allowed_updates: ["message", "callback_query"],
  onStart: (info) => {
    logger.info({ bot: info.username }, "long polling started");
  },
});
