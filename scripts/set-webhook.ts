import { Api } from "grammy";
import { loadEnv } from "../src/config/env.js";
import { WEBHOOK_PATH } from "../src/http/webhookServer.js";

const env = loadEnv();

if (!env.PUBLIC_URL || !env.TELEGRAM_WEBHOOK_SECRET) {
  console.error("PUBLIC_URL and TELEGRAM_WEBHOOK_SECRET must be set.");
  process.exit(1);
}

const api = new Api(env.TELEGRAM_BOT_TOKEN);
const url = new URL(WEBHOOK_PATH, env.PUBLIC_URL).toString();

await api.setWebhook(url, {
  secret_token: env.TELEGRAM_WEBHOOK_SECRET,
  allowed_updates: ["message", "callback_query"],
  max_connections: 5,
});

const info = await api.getWebhookInfo();
console.log(`Webhook set to ${info.url} (pending updates: ${info.pending_update_count})`);
