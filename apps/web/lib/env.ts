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
  /** Signs proof page links and hashes visitors. Changing it breaks every link already sent. */
  shareSecret: () => required("SHARE_LINK_SECRET"),
  /**
   * Email to clients goes through Resend in production or with MAIL_MODE=live; everywhere else
   * it goes to the local Mailpit, so testing never reaches a real inbox.
   */
  mailLive: () =>
    process.env.MAIL_MODE === "live" ||
    (process.env.NODE_ENV === "production" && process.env.MAIL_MODE !== "local"),
  resendKey: () => required("RESEND_API_KEY"),
  /** The sending address on a domain verified in Resend; the user's name is shown with it. */
  mailFrom: () =>
    process.env.MAIL_FROM ??
    (process.env.NODE_ENV === "production" ? required("MAIL_FROM") : "proposals@applyvue.test"),
  /** The public demo at /demo (D88); the worker needs the same setting to rebuild it hourly. */
  demoEnabled: () => process.env.DEMO_MODE === "on",
  /** Who runs Applyvue and under which country's law (Terms). Unset until the owner has them. */
  legalName: (): string | null => process.env.LEGAL_NAME ?? null,
  legalCountry: (): string | null => process.env.LEGAL_COUNTRY ?? null,
  /**
   * Where people write about privacy and their data (privacy page): SUPPORT_EMAIL, else MAIL_FROM,
   * else null. Never throws, so a public page can't fail on a missing mail setting.
   */
  supportEmail: (): string | null => process.env.SUPPORT_EMAIL ?? process.env.MAIL_FROM ?? null,
  mailpitUrl: () => process.env.MAILPIT_URL ?? "http://127.0.0.1:54424",
  quickModel: () => process.env.MODEL_QUICK ?? "deepseek/deepseek-v4.1-flash",
  /** Paddle runs in its sandbox unless PADDLE_ENV=production (live billing, ADR 0008). */
  paddleLive: () => process.env.PADDLE_ENV === "production",
  paddleApiKey: () => required("PADDLE_API_KEY"),
  paddleClientToken: () => required("PADDLE_CLIENT_TOKEN"),
  paddleWebhookSecret: () => required("PADDLE_WEBHOOK_SECRET"),
  paddlePrice: (interval: "month" | "year") =>
    required(interval === "month" ? "PADDLE_PRICE_MONTHLY" : "PADDLE_PRICE_YEARLY"),
  /** Checkout shows only when every Paddle value is set. */
  billingReady: () =>
    [
      "PADDLE_API_KEY",
      "PADDLE_CLIENT_TOKEN",
      "PADDLE_WEBHOOK_SECRET",
      "PADDLE_PRICE_MONTHLY",
      "PADDLE_PRICE_YEARLY",
    ].every((name) => Boolean(process.env[name])),
};
