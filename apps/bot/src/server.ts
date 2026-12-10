import { assertDatabaseReady, buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { join } from "node:path";
import { createWebhookServer, WEBHOOK_PATH } from "./http/webhookServer.js";
import { createWeb } from "./http/web.js";
import { createLogger } from "./logger.js";
import { startFollowupScheduler } from "./scheduler/followups.js";
import { startV1Worker } from "./scheduler/v1Worker.js";
import { PACKAGE_ROOT } from "./paths.js";

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL });

if (!env.TELEGRAM_WEBHOOK_SECRET) {
  throw new Error("TELEGRAM_WEBHOOK_SECRET is required for webhook mode");
}

const { bot, intake, repo, appUrl, draftFollowUp, provider, oldRemindersPaused } = buildApp(
  env,
  logger,
);
await assertDatabaseReady(repo);
await bot.init();

const web = createWeb({
  botToken: env.TELEGRAM_BOT_TOKEN,
  botUsername: bot.botInfo.username ?? "",
  ownerId: env.OWNER_TELEGRAM_ID,
  repo,
  production: env.NODE_ENV === "production",
  appDir: join(PACKAGE_ROOT, "dist", "web"),
  draftFollowUp,
});

const { server, drain } = createWebhookServer({
  secret: env.TELEGRAM_WEBHOOK_SECRET,
  onUpdate: (update) => bot.handleUpdate(update),
  logger,
  web: web.handle,
});

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, bot: bot.botInfo.username }, "webhook server listening");
});

const publicUrl = env.PUBLIC_URL ?? env.RENDER_EXTERNAL_URL;
if (publicUrl) {
  await bot.api.setWebhook(new URL(WEBHOOK_PATH, publicUrl).toString(), {
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query"],
    max_connections: 5,
  });
  logger.info("telegram webhook registered");
}
if (appUrl) {
  await bot.api
    .setChatMenuButton({
      menu_button: { type: "web_app", text: "Open app", web_app: { url: appUrl } },
    })
    .catch((err: unknown) => {
      logger.warn({ err }, "could not set the app menu button");
    });
}

startFollowupScheduler(
  repo,
  (text, keyboard) => bot.api.sendMessage(env.OWNER_TELEGRAM_ID, text, { reply_markup: keyboard }),
  logger,
  oldRemindersPaused,
);

// A worker that cannot start (database down, bad URL) must not take the bot down with it.
const worker = await startV1Worker(env, bot.api, logger, provider).catch((err: unknown) => {
  logger.error({ err }, "worker did not start");
  return undefined;
});

const shutdown = (signal: string): void => {
  logger.info({ signal }, "shutting down");
  server.close();
  void drain()
    .then(() => intake.idle())
    .then(() => worker?.stop())
    .then(() => process.exit(0));
  setTimeout(() => process.exit(1), 25_000).unref();
};

process.once("SIGTERM", () => {
  shutdown("SIGTERM");
});
process.once("SIGINT", () => {
  shutdown("SIGINT");
});
