import { assertDatabaseReady, buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createLogger } from "./logger.js";
import { startFollowupScheduler } from "./scheduler/followups.js";
import { startV1Worker } from "./scheduler/v1Worker.js";
import { createServer } from "node:http";
import { join } from "node:path";
import { createWeb } from "./http/web.js";
import { PACKAGE_ROOT } from "./paths.js";

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, pretty: true });
const { bot, repo, draftFollowUp, provider, oldRemindersPaused } = buildApp(env, logger);

await assertDatabaseReady(repo);
const { url: liveWebhook } = await bot.api.getWebhookInfo();
if (liveWebhook && process.env.TAKE_OVER_LIVE_BOT !== "1") {
  logger.error(
    "The bot is live on a server. Running locally would disconnect it. To do it anyway: TAKE_OVER_LIVE_BOT=1 npm run dev, then restart the server afterwards.",
  );
  process.exit(1);
}
await bot.api.deleteWebhook();

// The companion app's API, for `pnpm dev:web` to talk to.
await bot.init();
const web = createWeb({
  botToken: env.TELEGRAM_BOT_TOKEN,
  botUsername: bot.botInfo.username ?? "",
  ownerId: env.OWNER_TELEGRAM_ID,
  repo,
  production: false,
  appDir: join(PACKAGE_ROOT, "dist", "web"),
  draftFollowUp,
});
createServer(web.handle).listen(env.PORT, () => {
  logger.info({ port: env.PORT }, "app api listening");
});

const worker = await startV1Worker(env, bot.api, logger, provider).catch((err: unknown) => {
  logger.error({ err }, "worker did not start");
  return undefined;
});
const stop = () => void Promise.all([bot.stop(), worker?.stop()]);
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

startFollowupScheduler(
  repo,
  (text, keyboard) => bot.api.sendMessage(env.OWNER_TELEGRAM_ID, text, { reply_markup: keyboard }),
  logger,
  oldRemindersPaused,
);

await bot.start({
  allowed_updates: ["message", "callback_query"],
  onStart: (info) => {
    logger.info({ bot: info.username }, "long polling started");
  },
});
