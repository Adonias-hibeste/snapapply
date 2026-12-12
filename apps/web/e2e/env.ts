// Shared test settings: the test account and the local services.
export const E2E_EMAIL = "e2e@example.test";
export const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54424";

export function supabaseEnv(): { url: string; key: string } {
  const url = process.env.SUPABASE_V1_URL ?? "";
  const key = process.env.SUPABASE_V1_SECRET_KEY ?? "";
  // The setup writes data, so it only ever runs against a stack on this machine.
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url) || !key) {
    throw new Error("e2e needs the local Supabase stack (SUPABASE_V1_URL on 127.0.0.1).");
  }
  return { url, key };
}
