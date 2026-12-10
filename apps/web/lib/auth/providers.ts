import "server-only";
import { env } from "../env";

/**
 * Whether Google sign-in is switched on in the Supabase project (Authentication > Providers).
 * Read from the project's public auth settings and cached for five minutes. If they cannot be
 * read, the button is shown and Supabase gives the answer.
 */
export async function googleEnabled(): Promise<boolean> {
  try {
    const res = await fetch(new URL("/auth/v1/settings", env.supabaseUrl()), {
      headers: { apikey: env.supabasePublishableKey() },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return true;
    const settings = (await res.json()) as { external?: { google?: boolean } };
    return settings.external?.google !== false;
  } catch {
    return true;
  }
}
