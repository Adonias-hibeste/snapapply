import { assertDatabaseReady, buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createWebhookServer } from "./http/webhookServer.js";
import { createLogger } from "./logger.js";
import { startFollowupScheduler } from "./scheduler/followups.js";

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL });

if (!env.TELEGRAM_WEBHOOK_SECRET) {
  throw new Error("TELEGRAM_WEBHOOK_SECRET is required for webhook mode");
}

const { bot, intake, repo } = buildApp(env, logger);
await assertDatabaseReady(repo);
await bot.init();

const { server, drain } = createWebhookServer({
  secret: env.TELEGRAM_WEBHOOK_SECRET,
  onUpdate: (update) => bot.handleUpdate(update),
  logger,
});

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, bot: bot.botInfo.username }, "webhook server listening");
});

startFollowupScheduler(
  repo,
  (text, keyboard) => bot.api.sendMessage(env.OWNER_TELEGRAM_ID, text, { reply_markup: keyboard }),
  logger,
);

const shutdown = (signal: string): void => {
  logger.info({ signal }, "shutting down");
  server.close();
  void drain()
    .then(() => intake.idle())
    .then(() => process.exit(0));
  setTimeout(() => process.exit(1), 25_000).unref();
};

process.once("SIGTERM", () => {
  shutdown("SIGTERM");
});
process.once("SIGINT", () => {
  shutdown("SIGINT");
});
