import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@applyvue/db/v1/database.types";
import { env } from "../env";

/**
 * Skips row-level security. Only for rows users must not write themselves (ai_runs), and only
 * from apps/web/lib/ai (a lint rule enforces that). Never send it to the browser.
 */
export function supabaseAdmin() {
  return createClient<Database>(env.supabaseUrl(), env.supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
