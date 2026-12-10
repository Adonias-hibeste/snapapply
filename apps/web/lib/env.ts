import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

// Read lazily so a build without secrets still works; a missing value fails the first request.
export const env = {
  supabaseUrl: () => required("SUPABASE_V1_URL"),
  supabasePublishableKey: () => required("SUPABASE_V1_PUBLISHABLE_KEY"),
  siteUrl: () => process.env.APP_URL ?? "http://localhost:3100",
  botUsername: () => process.env.TELEGRAM_BOT_USERNAME ?? null,
  supabaseSecretKey: () => required("SUPABASE_V1_SECRET_KEY"),
  /**
   * Real model calls cost money, so outside production they are off unless AI_MODE=live: the
   * root .env holds the real key and would otherwise be picked up by `pnpm dev:v1`.
   */
  aiLive: () =>
    process.env.AI_MODE === "live" ||
    (process.env.NODE_ENV === "production" && process.env.AI_MODE !== "stand-in"),
  openRouterKey: () => required("OPENROUTER_API_KEY"),
  quickModel: () => process.env.MODEL_QUICK ?? "deepseek/deepseek-v4.1-flash",
};
