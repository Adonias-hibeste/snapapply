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
};
