import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@applyvue/db/v1/database.types";
import { env } from "../env";

/**
 * Skips row-level security. Only for what users must not do themselves: write ai_runs
 * (apps/web/lib/ai) and open public proof pages by token (apps/web/lib/share/proof.ts). A lint
 * rule keeps it out of everything else. Never send it to the browser.
 */
export function supabaseAdmin() {
  return createClient<Database>(env.supabaseUrl(), env.supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
